import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

process.env.GO_DELIVERY_NO_LISTEN = '1'
delete process.env.DATABASE_URL

async function reqJson(
  baseUrl: string,
  method: string,
  path: string,
  token?: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(extraHeaders || {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json }
}

test('Idempotency protection prevents duplicate orders, double GO Points deduction, and duplicate errands', async () => {
  const { app, db, ensureDurameDatabase } = await import('./server')
  await ensureDurameDatabase()

  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as { port: number }
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    const custSignup = await reqJson(baseUrl, 'POST', '/auth/signup', undefined, {
      name: 'Idem Customer',
      phone: '0911223344',
      password: 'custpass123',
    })
    assert.equal(custSignup.status, 201)
    const custTok = custSignup.json.token
    const custId = custSignup.json.user.id

    await db.user.update({ where: { id: custId }, data: { points: 100 } })

    const merchants = await reqJson(baseUrl, 'GET', '/merchants?cityId=1')
    assert.equal(merchants.status, 200)
    const shop = merchants.json.find((m: any) => Array.isArray(m.items) && m.items.length > 0 && m.zone)
    assert.ok(shop, 'Expected an active shop with items')
    const item = shop.items[0]

    const key1 = 'chk_test_order_key_1001'
    const orderBody = {
      merchantId: shop.id,
      items: [{ menuItemId: item.id, qty: 1 }],
      lat: 7.236,
      lon: 37.902,
      tip: 0,
      usePointsMode: 'FREE_DELIVERY',
      idempotencyKey: key1,
    }

    const r1 = await reqJson(baseUrl, 'POST', '/orders', custTok, orderBody)
    assert.equal(r1.status, 201)
    assert.ok(r1.json.id > 0)
    const ptsUsedFirst = Number(r1.json.pointsUsed || 0)
    assert.ok(ptsUsedFirst > 0, 'Expected GO Points to be applied on first order')

    // Duplicate submission with the same idempotencyKey returns cached 201 without creating a second order or deducting points again
    const r2 = await reqJson(baseUrl, 'POST', '/orders', custTok, orderBody)
    assert.equal(r2.status, 201)
    assert.equal(r2.json.id, r1.json.id)

    const uAfter = await db.user.findUniqueOrThrow({ where: { id: custId } })
    assert.equal(uAfter.points, 100 - ptsUsedFirst)

    // Different idempotencyKey creates a new distinct order
    const r3 = await reqJson(baseUrl, 'POST', '/orders', custTok, {
      ...orderBody,
      usePointsMode: 'NONE',
      idempotencyKey: 'chk_test_order_key_1002',
    })
    assert.equal(r3.status, 201)
    assert.notEqual(r3.json.id, r1.json.id)

    // Errand duplicate prevention via X-Idempotency-Key header
    const errandKey = 'err_test_key_2001'
    const errandBody = {
      errandTitle: 'House Keys',
      pickupAddress: 'Durame Center',
      pickupLat: 7.236,
      pickupLon: 37.902,
      dropLat: 7.238,
      dropLon: 37.901,
      receiverName: 'Abebe',
      receiverPhone: '0922334455',
    }
    const e1 = await reqJson(baseUrl, 'POST', '/errands', custTok, errandBody, {
      'X-Idempotency-Key': errandKey,
    })
    assert.equal(e1.status, 201)
    const e2 = await reqJson(baseUrl, 'POST', '/errands', custTok, errandBody, {
      'X-Idempotency-Key': errandKey,
    })
    assert.equal(e2.status, 201)
    assert.equal(e2.json.id, e1.json.id)

    const mineCount = await db.order.count({ where: { userId: custId } })
    assert.equal(mineCount, 3, 'Expected exactly 2 shop orders + 1 errand')
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
