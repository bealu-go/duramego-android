import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

process.env.GO_DELIVERY_NO_LISTEN = '1'
delete process.env.DATABASE_URL

async function reqJson(baseUrl: string, method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json }
}

test('Competitive wave dispatch (5 -> next 5 -> all), prepMinutes, customer secrecy, merchant settlement, driver hand-in, 6m ranges & push diagnostics', async () => {
  const { app, db, ensureDurameDatabase } = await import('./server')
  await ensureDurameDatabase()

  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as { port: number }
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    // 1. Setup admin, merchant account, customer, and 12 drivers with fresh GPS at staggered distances
    const admSetup = await reqJson(baseUrl, 'POST', '/auth/admin-setup', undefined, { password: 'adminpass123' })
    assert.equal(admSetup.status, 200)
    const adminTok = admSetup.json.token

    const mers = (await reqJson(baseUrl, 'GET', '/admin/merchants', adminTok)).json
    const shop = mers[0]
    const item = shop.items[0]
    const zones = (await reqJson(baseUrl, 'GET', '/admin/zones', adminTok)).json
    const zoneId = shop.zoneId || zones[0].id

    await reqJson(baseUrl, 'POST', `/admin/merchants/${shop.id}/account`, adminTok, {
      phone: '0944112233',
      password: 'shoppass123',
    })
    const shopTok = (await reqJson(baseUrl, 'POST', '/auth/login', undefined, {
      phone: '0944112233',
      password: 'shoppass123',
    })).json.token

    const custTok = (await reqJson(baseUrl, 'POST', '/auth/signup', undefined, {
      name: 'Wave Customer',
      phone: '0955112233',
      password: 'custpass123',
    })).json.token

    // Set existing drivers to fresh GPS close to shop, plus create enough drivers for 12 total
    const existingDrivers = (await reqJson(baseUrl, 'GET', '/admin/drivers', adminTok)).json
    const allDrivers: Array<{ id: number; token: string }> = []
    for (let i = 0; i < existingDrivers.length; i++) {
      const d = existingDrivers[i]
      const phone = `0966000${String(10 + i)}`
      await reqJson(baseUrl, 'POST', `/admin/drivers/${d.id}/account`, adminTok, { phone, password: 'drvpass123' })
      const tok = (await reqJson(baseUrl, 'POST', '/auth/login', undefined, { phone, password: 'drvpass123' })).json.token
      await db.driver.update({
        where: { id: d.id },
        data: { status: 'AVAILABLE', lat: shop.lat + (i + 1) * 0.001, lon: shop.lon, lastSeen: new Date() },
      })
      allDrivers.push({ id: d.id, token: tok })
    }
    while (allDrivers.length < 12) {
      const idx = allDrivers.length
      const phone = `0966000${String(10 + idx)}`
      const created = await reqJson(baseUrl, 'POST', '/admin/drivers', adminTok, {
        name: `Rider ${idx + 1}`,
        vehicle: 'Motorbike',
        zoneId,
        phone,
        password: 'drvpass123',
      })
      assert.equal(created.status, 201)
      const tok = (await reqJson(baseUrl, 'POST', '/auth/login', undefined, { phone, password: 'drvpass123' })).json.token
      await db.driver.update({
        where: { id: created.json.id },
        data: { status: 'AVAILABLE', lat: shop.lat + (idx + 1) * 0.001, lon: shop.lon, lastSeen: new Date() },
      })
      allDrivers.push({ id: created.json.id, token: tok })
    }

    // Turn OFF autoAccept so we also verify Shop Accept & Reject stay intact
    await reqJson(baseUrl, 'PATCH', '/admin/settings', adminTok, { autoAccept: 0, askDriverFirst: 1 })

    // 2. Place a test order and verify Shop Reject works
    const rejOrd = await reqJson(baseUrl, 'POST', '/orders', custTok, {
      merchantId: shop.id,
      items: [{ menuItemId: item.id, qty: 1 }],
      lat: shop.lat + 0.005,
      lon: shop.lon,
      tip: 0,
    })
    assert.equal(rejOrd.status, 201)
    const rejRes = await reqJson(baseUrl, 'PATCH', `/merchant/orders/${rejOrd.json.id}/status`, shopTok, { status: 'CANCELLED' })
    assert.equal(rejRes.status, 200)
    assert.equal(rejRes.json.status, 'CANCELLED')

    // 3. Place main App order; Admin sets PREPARING with prepMinutes = 25 -> Wave 1 notifies 5 closest drivers
    const ordRes = await reqJson(baseUrl, 'POST', '/orders', custTok, {
      merchantId: shop.id,
      items: [{ menuItemId: item.id, qty: 2 }],
      lat: shop.lat + 0.005,
      lon: shop.lon,
      tip: 15,
    })
    assert.equal(ordRes.status, 201)
    const ordId = ordRes.json.id

    const prepRes = await reqJson(baseUrl, 'PATCH', `/admin/orders/${ordId}/status`, adminTok, {
      status: 'PREPARING',
      prepMinutes: 25,
    })
    assert.equal(prepRes.status, 200)
    assert.equal(prepRes.json.prepMinutes, 25)
    assert.ok(prepRes.json.prepReadyAt)

    // Customer NEVER sees prepMinutes or prepReadyAt on /orders/mine or /orders/:id/track
    const custMinePre = await reqJson(baseUrl, 'GET', '/orders/mine?days=180', custTok)
    const custOrdPre = custMinePre.json.find((x: any) => x.id === ordId)
    assert.equal(custOrdPre.prepMinutes, undefined)
    assert.equal(custOrdPre.prepReadyAt, undefined)

    // Wave 1 should notify ONLY the 5 closest riders
    const wave1Offers: Array<{ driverIndex: number; offerId: number; tok: string }> = []
    for (let i = 0; i < allDrivers.length; i++) {
      const offRes = await reqJson(baseUrl, 'GET', '/driver/offers', allDrivers[i].token)
      const found = (offRes.json || []).find((f: any) => f.order.id === ordId)
      if (found) {
        assert.equal(found.wave, 1)
        assert.equal(found.competingDrivers, 5)
        assert.equal(found.order.prepMinutes, 25)
        const ttlMs = new Date(found.expiresAt).getTime() - Date.now()
        assert.equal(ttlMs > 180_000 && ttlMs <= 245_000, true)
        wave1Offers.push({ driverIndex: i, offerId: found.id, tok: allDrivers[i].token })
      }
    }
    assert.equal(wave1Offers.length, 5)

    // All 5 Wave 1 drivers decline -> Wave 2 automatically notifies next 5 riders
    for (const w of wave1Offers) {
      const dec = await reqJson(baseUrl, 'POST', `/driver/offers/${w.offerId}/decline`, w.tok, {})
      assert.equal(dec.status, 200)
    }

    const wave2Offers: Array<{ driverIndex: number; offerId: number; tok: string }> = []
    for (let i = 0; i < allDrivers.length; i++) {
      const offRes = await reqJson(baseUrl, 'GET', '/driver/offers', allDrivers[i].token)
      const found = (offRes.json || []).find((f: any) => f.order.id === ordId)
      if (found) {
        assert.equal(found.wave, 2)
        assert.equal(found.competingDrivers, 5)
        wave2Offers.push({ driverIndex: i, offerId: found.id, tok: allDrivers[i].token })
      }
    }
    assert.equal(wave2Offers.length, 5)

    // First Wave 2 rider accepts -> wins the race, cancels competing offers, auto-generates App PIN for customer
    const winner = wave2Offers[0]
    const acc = await reqJson(baseUrl, 'POST', `/driver/offers/${winner.offerId}/accept`, winner.tok, {})
    assert.equal(acc.status, 200)

    const runnerUpOffers = (await reqJson(baseUrl, 'GET', '/driver/offers', wave2Offers[1].tok)).json
    assert.equal(runnerUpOffers.some((f: any) => f.order.id === ordId), false)

    const custMineAsg = await reqJson(baseUrl, 'GET', '/orders/mine', custTok)
    const appOrd = custMineAsg.json.find((x: any) => x.id === ordId)
    assert.match(appOrd.myDeliveryPin, /^\d{4}$/)

    // 4. Complete delivery, record driver hand-in and merchant payout, verify Driver & Merchant ledgers
    await reqJson(baseUrl, 'PATCH', `/driver/orders/${ordId}/status`, winner.tok, { status: 'ON_THE_WAY' })
    const deliv = await reqJson(baseUrl, 'PATCH', `/driver/orders/${ordId}/status`, winner.tok, {
      status: 'DELIVERED',
      pin: appOrd.myDeliveryPin,
    })
    assert.equal(deliv.status, 200)

    // Admin records a partial hand-in from the winning driver and payout to shop
    const moneyRes = await reqJson(baseUrl, 'GET', '/admin/money?days=180', adminTok)
    assert.equal(moneyRes.status, 200)
    const drvMoney = moneyRes.json.drivers.find((d: any) => d.id === allDrivers[winner.driverIndex].id)
    assert.ok(drvMoney && drvMoney.toHandIn > 0)

    await reqJson(baseUrl, 'POST', '/admin/payouts', adminTok, {
      kind: 'HANDIN',
      driverId: allDrivers[winner.driverIndex].id,
      amount: 50,
      note: 'Cash drop-off',
    })
    const shopMoney = moneyRes.json.shops.find((s: any) => s.id === shop.id)
    assert.ok(shopMoney && shopMoney.stillOwed > 0)
    await reqJson(baseUrl, 'POST', '/admin/payouts', adminTok, {
      kind: 'SHOP_PAYOUT',
      merchantId: shop.id,
      amount: 40,
      note: 'Telebirr settlement',
    })

    const drvEarn = await reqJson(baseUrl, 'GET', '/driver/earnings?days=180', winner.tok)
    assert.equal(drvEarn.status, 200)
    assert.ok(drvEarn.json.cash.collected > 0)
    assert.equal(drvEarn.json.cash.handedIn, 50)
    assert.equal(drvEarn.json.cash.toHandIn, drvEarn.json.cash.mustHandIn - 50)
    assert.equal(drvEarn.json.records.length >= 1, true)
    assert.equal(drvEarn.json.records[0].note, 'Cash drop-off')

    const mSettle = await reqJson(baseUrl, 'GET', '/merchant/settlement?days=180', shopTok)
    assert.equal(mSettle.status, 200)
    assert.ok(mSettle.json.totals.sales > 0)
    assert.equal(mSettle.json.totals.paidOut, 40)
    assert.equal(mSettle.json.totals.stillOwed, mSettle.json.totals.owed - 40)
    assert.equal(mSettle.json.records.length >= 1, true)
    assert.equal(mSettle.json.records[0].note, 'Telebirr settlement')

    // 5. Push test diagnostic JSON & 6-month visitor analytics check
    const pushDiag = await reqJson(baseUrl, 'POST', '/push/test', custTok, {})
    assert.equal(pushDiag.status, 200)
    assert.equal(pushDiag.json.lastError, 'NO_BROWSER_SUBSCRIPTION')

    const stats180 = await reqJson(baseUrl, 'GET', '/admin/stats?vdays=180&days=180', adminTok)
    assert.equal(stats180.status, 200)
    assert.ok(stats180.json.visitors)
    assert.ok(stats180.json.filtered)
  } finally {
    server.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
