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

function assertNoPinLeaked(node: unknown, secretPin: string, path = 'root') {
  if (node == null) return
  if (Array.isArray(node)) {
    node.forEach((v, i) => assertNoPinLeaked(v, secretPin, `${path}[${i}]`))
    return
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k === 'deliveryPin' || k === 'pin') assert.fail(`Unexpected PIN field at ${path}.${k}`)
      if (k === 'myDeliveryPin' && v != null) assert.fail(`Unexpected non-null myDeliveryPin at ${path}.${k}`)
      if (typeof v === 'string' && v === secretPin) {
        assert.fail(`Exact secret PIN string leaked at ${path}.${k}`)
      }
      assertNoPinLeaked(v, secretPin, `${path}.${k}`)
    }
  }
}

test('End-to-end manual admin delivery PIN, SMS status tracking, privacy, driver verification, lockout & invalidation', async () => {
  const { app, db, ensureDurameDatabase } = await import('./server')
  await ensureDurameDatabase()

  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as { port: number }
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    // 1. Setup admin, customer, and driver login
    const admSetup = await reqJson(baseUrl, 'POST', '/auth/admin-setup', undefined, { password: 'adminpass123' })
    assert.equal(admSetup.status, 200)
    const adminTok = admSetup.json.token
    assert.ok(adminTok)

    const custSignup = await reqJson(baseUrl, 'POST', '/auth/signup', undefined, {
      name: 'Abebech T.',
      phone: '0911334455',
      password: 'custpass123',
    })
    assert.equal(custSignup.status, 201)
    const custTok = custSignup.json.token
    assert.ok(custTok)

    const driversRes = await reqJson(baseUrl, 'GET', '/admin/drivers', adminTok)
    const driverId = driversRes.json[0].id
    const drvAcct = await reqJson(baseUrl, 'POST', `/admin/drivers/${driverId}/account`, adminTok, {
      phone: '0922334455',
      password: 'driverpass123',
    })
    assert.equal(drvAcct.status, 200)
    const drvLogin = await reqJson(baseUrl, 'POST', '/auth/login', undefined, {
      phone: '0922334455',
      password: 'driverpass123',
    })
    assert.equal(drvLogin.status, 200)
    const driverTok = drvLogin.json.token

    const mersRes = await reqJson(baseUrl, 'GET', '/admin/merchants', adminTok)
    const merchant = mersRes.json[0]
    const menuItem = merchant.items[0]

    // 2. Customer creates an order -> no PIN generated or exposed
    const placed = await reqJson(baseUrl, 'POST', '/orders', custTok, {
      merchantId: merchant.id,
      items: [{ menuItemId: menuItem.id, qty: 1 }],
      lat: 7.236,
      lon: 37.902,
      tip: 10,
    })
    assert.equal(placed.status, 201)
    const orderId = placed.json.id
    assert.equal(placed.json.deliveryPin, undefined)

    const mineBefore = await reqJson(baseUrl, 'GET', '/orders/mine', custTok)
    assert.equal(mineBefore.status, 200)
    assert.equal(mineBefore.json[0].deliveryPin, undefined)

    // 3. Phone Call order also starts with deliveryPin = null and exposes no PIN
    const phoneOrder = await reqJson(baseUrl, 'POST', '/admin/orders/phone', adminTok, {
      customerName: 'Phone Caller',
      customerPhone: '0933445566',
      merchantId: merchant.id,
      items: [{ menuItemId: menuItem.id, qty: 1 }],
      lat: 7.236,
      lon: 37.902,
      tip: 0,
    })
    assert.equal(phoneOrder.status, 201)
    assert.equal(phoneOrder.json.deliveryPin, undefined)
    const phoneOrderDb = await db.order.findUnique({ where: { id: phoneOrder.json.id } })
    assert.equal(phoneOrderDb?.deliveryPin, null)

    // 4. Role & assignment checks on admin PIN endpoints (using Phone Call order for manual PIN + SMS flow)
    const phoneOrderId = phoneOrder.json.id
    assert.equal((await reqJson(baseUrl, 'GET', `/admin/orders/${phoneOrderId}/pin`, custTok)).status, 403)
    assert.equal((await reqJson(baseUrl, 'POST', `/admin/orders/${phoneOrderId}/pin/generate`, drvAcct.json ? driverTok : custTok)).status, 403)
    assert.equal((await reqJson(baseUrl, 'GET', `/admin/orders/${phoneOrderId}/pin`, adminTok)).status, 409) // NO_DRIVER_ASSIGNED
    assert.equal((await reqJson(baseUrl, 'GET', `/admin/orders/999999/pin`, adminTok)).status, 404)

    // 5. Assign driver to Phone Call order & start trip; driver cannot mark DELIVERED before admin generates manual PIN
    const assignedPhone = await reqJson(baseUrl, 'POST', `/admin/orders/${phoneOrderId}/assign`, adminTok, { driverId })
    assert.equal(assignedPhone.status, 200)

    const onTheWayPhone = await reqJson(baseUrl, 'PATCH', `/driver/orders/${phoneOrderId}/status`, driverTok, { status: 'ON_THE_WAY' })
    assert.equal(onTheWayPhone.status, 200)

    const prematureDeliver = await reqJson(baseUrl, 'PATCH', `/driver/orders/${phoneOrderId}/status`, driverTok, {
      status: 'DELIVERED',
      pin: '1234',
    })
    assert.equal(prematureDeliver.status, 409)
    assert.equal(prematureDeliver.json.error, 'PIN_NOT_GENERATED')

    // 6. Admin generates PIN & inspects prepared SMS for Phone Call order
    const genRes = await reqJson(baseUrl, 'POST', `/admin/orders/${phoneOrderId}/pin/generate`, adminTok, { channel: 'ADMIN_WEB' })
    assert.equal(genRes.status, 201)
    const pin1 = genRes.json.pin
    assert.match(pin1, /^\d{4}$/)
    assert.equal(genRes.json.hasPin, true)
    assert.equal(genRes.json.smsStatus, 'PIN_GENERATED')
    assert.equal(genRes.json.customer.phone, '0933445566')
    assert.match(genRes.json.smsMessage, new RegExp(`Your delivery verification PIN is ${pin1}\\.`))

    // Silent overwrite blocked without explicit authorizeRegenerate
    const dupGen = await reqJson(baseUrl, 'POST', `/admin/orders/${phoneOrderId}/pin/generate`, adminTok, {})
    assert.equal(dupGen.status, 409)
    assert.equal(dupGen.json.error, 'PIN_ALREADY_EXISTS')

    // Verify customer, driver, admin list, and backup STILL never expose plaintext PIN for phone orders
    const custMinePhone = await reqJson(baseUrl, 'GET', '/orders/mine', custTok)
    const custTrackPhone = await reqJson(baseUrl, 'GET', `/orders/${phoneOrderId}/track`, custTok)
    const drvOrders = await reqJson(baseUrl, 'GET', '/driver/orders', driverTok)
    const admList = await reqJson(baseUrl, 'GET', '/admin/orders', adminTok)
    const admBackup = await reqJson(baseUrl, 'GET', '/admin/backup', adminTok)
    for (const payload of [custMinePhone.json, custTrackPhone.json, drvOrders.json, admList.json, admBackup.json.orders]) {
      assertNoPinLeaked(payload, pin1)
    }

    // 7. Manual SMS status transitions & resend log
    const smsSent = await reqJson(baseUrl, 'PATCH', `/admin/orders/${phoneOrderId}/pin/sms-status`, adminTok, { status: 'SMS_SENT' })
    assert.equal(smsSent.status, 200)
    assert.equal(smsSent.json.smsStatus, 'SMS_SENT')

    const resendLog = await reqJson(baseUrl, 'POST', `/admin/orders/${phoneOrderId}/pin/resend-log`, adminTok, {})
    assert.equal(resendLog.status, 200)
    assert.equal(resendLog.json.pin, pin1)

    const custConf = await reqJson(baseUrl, 'PATCH', `/admin/orders/${phoneOrderId}/pin/sms-status`, adminTok, { status: 'CUSTOMER_CONFIRMED' })
    assert.equal(custConf.status, 200)
    assert.equal(custConf.json.smsStatus, 'CUSTOMER_CONFIRMED')

    // 8. Driver wrong-PIN attempts & lockout enforcement (MAX_PIN_ATTEMPTS = 5)
    const wrongPin = pin1 === '0000' ? '1111' : '0000'
    for (let i = 1; i <= 4; i++) {
      const bad = await reqJson(baseUrl, 'PATCH', `/driver/orders/${phoneOrderId}/status`, driverTok, {
        status: 'DELIVERED',
        pin: wrongPin,
      })
      assert.equal(bad.status, 400)
      assert.equal(bad.json.error, 'BAD_PIN')
      assert.equal(bad.json.remainingAttempts, 5 - i)
    }
    const fifthBad = await reqJson(baseUrl, 'PATCH', `/driver/orders/${phoneOrderId}/status`, driverTok, {
      status: 'DELIVERED',
      pin: wrongPin,
    })
    assert.equal(fifthBad.status, 429)
    assert.equal(fifthBad.json.error, 'TOO_MANY_PIN')

    // Even the previously valid PIN is blocked while locked
    const lockedGood = await reqJson(baseUrl, 'PATCH', `/driver/orders/${phoneOrderId}/status`, driverTok, {
      status: 'DELIVERED',
      pin: pin1,
    })
    assert.equal(lockedGood.status, 429)

    // 9. Admin explicitly authorizes PIN regeneration -> unlocks & sets new PIN
    const regen = await reqJson(baseUrl, 'POST', `/admin/orders/${phoneOrderId}/pin/generate`, adminTok, {
      regenerate: true,
      authorizeRegenerate: true,
    })
    assert.equal(regen.status, 200)
    const pin2 = regen.json.pin
    assert.match(pin2, /^\d{4}$/)
    assert.equal(regen.json.pinLocked, false)
    assert.equal(regen.json.pinAttempts, 0)

    // 10. Driver enters valid new PIN -> completes delivery and invalidates PIN
    const okDeliver = await reqJson(baseUrl, 'PATCH', `/driver/orders/${phoneOrderId}/status`, driverTok, {
      status: 'DELIVERED',
      pin: pin2,
    })
    assert.equal(okDeliver.status, 200)
    assert.equal(okDeliver.json.status, 'DELIVERED')
    assert.equal(okDeliver.json.deliveryPin, undefined)

    const doneDb = await db.order.findUnique({ where: { id: phoneOrderId } })
    assert.equal(doneDb?.status, 'DELIVERED')
    assert.equal(doneDb?.deliveryPin, null)
    assert.equal(doneDb?.pinAttempts, 0)

    // Cannot manage PIN after order is DELIVERED
    const postDeliverAdminPin = await reqJson(baseUrl, 'GET', `/admin/orders/${phoneOrderId}/pin`, adminTok)
    assert.equal(postDeliverAdminPin.status, 409)
    assert.equal(postDeliverAdminPin.json.error, 'ORDER_NOT_ACTIVE')

    // 11. App order auto-generates 4-digit PIN immediately on driver assign & shows ONLY to owning customer on /orders/mine
    const assignedApp = await reqJson(baseUrl, 'POST', `/admin/orders/${orderId}/assign`, adminTok, { driverId })
    assert.equal(assignedApp.status, 200)
    const appMine = await reqJson(baseUrl, 'GET', '/orders/mine', custTok)
    const appOrdMine = appMine.json.find((x: any) => x.id === orderId)
    assert.equal(appOrdMine.orderChannel, 'APP')
    assert.match(appOrdMine.myDeliveryPin, /^\d{4}$/)

    // Never expose App order's PIN to Driver list, Admin list, Admin backup, or Track payload
    const drvOrders2 = await reqJson(baseUrl, 'GET', '/driver/orders', driverTok)
    const admList2 = await reqJson(baseUrl, 'GET', '/admin/orders', adminTok)
    const custTrackApp = await reqJson(baseUrl, 'GET', `/orders/${orderId}/track`, custTok)
    for (const payload of [drvOrders2.json, admList2.json, custTrackApp.json]) {
      assertNoPinLeaked(payload, appOrdMine.myDeliveryPin)
    }

    // Cancellation immediately invalidates active PIN on the App order
    const cancelApp = await reqJson(baseUrl, 'PATCH', `/admin/orders/${orderId}/status`, adminTok, {
      status: 'CANCELLED',
      reason: 'Customer requested cancel',
    })
    assert.equal(cancelApp.status, 200)
    const cancelledDb = await db.order.findUnique({ where: { id: orderId } })
    assert.equal(cancelledDb?.deliveryPin, null)
    const appMineAfter = await reqJson(baseUrl, 'GET', '/orders/mine', custTok)
    assert.equal(appMineAfter.json.find((x: any) => x.id === orderId).myDeliveryPin, null)
    const appHist = await db.orderPinHistory.findMany({ where: { orderId } })
    assert.ok(appHist.some((h) => h.action === 'PIN_INVALIDATED'))
  } finally {
    server.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
