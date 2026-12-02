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

    // 4. Role & assignment checks on admin PIN endpoints
    assert.equal((await reqJson(baseUrl, 'GET', `/admin/orders/${orderId}/pin`, custTok)).status, 403)
    assert.equal((await reqJson(baseUrl, 'POST', `/admin/orders/${orderId}/pin/generate`, drvAcct.json ? driverTok : custTok)).status, 403)
    assert.equal((await reqJson(baseUrl, 'GET', `/admin/orders/${orderId}/pin`, adminTok)).status, 409) // NO_DRIVER_ASSIGNED
    assert.equal((await reqJson(baseUrl, 'GET', `/admin/orders/999999/pin`, adminTok)).status, 404)

    // 5. Assign driver & start trip; driver cannot mark DELIVERED before admin generates PIN
    const assigned = await reqJson(baseUrl, 'POST', `/admin/orders/${orderId}/assign`, adminTok, { driverId })
    assert.equal(assigned.status, 200)

    const onTheWay = await reqJson(baseUrl, 'PATCH', `/driver/orders/${orderId}/status`, driverTok, { status: 'ON_THE_WAY' })
    assert.equal(onTheWay.status, 200)

    const prematureDeliver = await reqJson(baseUrl, 'PATCH', `/driver/orders/${orderId}/status`, driverTok, {
      status: 'DELIVERED',
      pin: '1234',
    })
    assert.equal(prematureDeliver.status, 409)
    assert.equal(prematureDeliver.json.error, 'PIN_NOT_GENERATED')

    // 6. Admin generates PIN & inspects prepared SMS
    const genRes = await reqJson(baseUrl, 'POST', `/admin/orders/${orderId}/pin/generate`, adminTok, { channel: 'ADMIN_WEB' })
    assert.equal(genRes.status, 201)
    const pin1 = genRes.json.pin
    assert.match(pin1, /^\d{4}$/)
    assert.equal(genRes.json.hasPin, true)
    assert.equal(genRes.json.smsStatus, 'PIN_GENERATED')
    assert.equal(genRes.json.customer.phone, '0911334455')
    assert.match(genRes.json.smsMessage, new RegExp(`Your delivery verification PIN is ${pin1}\\.`))

    // Silent overwrite blocked without explicit authorizeRegenerate
    const dupGen = await reqJson(baseUrl, 'POST', `/admin/orders/${orderId}/pin/generate`, adminTok, {})
    assert.equal(dupGen.status, 409)
    assert.equal(dupGen.json.error, 'PIN_ALREADY_EXISTS')

    // Verify customer, driver, admin list, and backup STILL never expose plaintext PIN
    const custMine = await reqJson(baseUrl, 'GET', '/orders/mine', custTok)
    const custTrack = await reqJson(baseUrl, 'GET', `/orders/${orderId}/track`, custTok)
    const drvOrders = await reqJson(baseUrl, 'GET', '/driver/orders', driverTok)
    const admList = await reqJson(baseUrl, 'GET', '/admin/orders', adminTok)
    const admBackup = await reqJson(baseUrl, 'GET', '/admin/backup', adminTok)
    for (const payload of [custMine.json, custTrack.json, drvOrders.json, admList.json, admBackup.json.orders]) {
      assert.equal(JSON.stringify(payload).includes(pin1), false)
    }

    // 7. Manual SMS status transitions & resend log
    const smsSent = await reqJson(baseUrl, 'PATCH', `/admin/orders/${orderId}/pin/sms-status`, adminTok, { status: 'SMS_SENT' })
    assert.equal(smsSent.status, 200)
    assert.equal(smsSent.json.smsStatus, 'SMS_SENT')

    const resendLog = await reqJson(baseUrl, 'POST', `/admin/orders/${orderId}/pin/resend-log`, adminTok, {})
    assert.equal(resendLog.status, 200)
    assert.equal(resendLog.json.pin, pin1)

    const custConf = await reqJson(baseUrl, 'PATCH', `/admin/orders/${orderId}/pin/sms-status`, adminTok, { status: 'CUSTOMER_CONFIRMED' })
    assert.equal(custConf.status, 200)
    assert.equal(custConf.json.smsStatus, 'CUSTOMER_CONFIRMED')

    // 8. Driver wrong-PIN attempts & lockout enforcement (MAX_PIN_ATTEMPTS = 5)
    const wrongPin = pin1 === '0000' ? '1111' : '0000'
    for (let i = 1; i <= 4; i++) {
      const bad = await reqJson(baseUrl, 'PATCH', `/driver/orders/${orderId}/status`, driverTok, {
        status: 'DELIVERED',
        pin: wrongPin,
      })
      assert.equal(bad.status, 400)
      assert.equal(bad.json.error, 'BAD_PIN')
      assert.equal(bad.json.remainingAttempts, 5 - i)
    }
    const fifthBad = await reqJson(baseUrl, 'PATCH', `/driver/orders/${orderId}/status`, driverTok, {
      status: 'DELIVERED',
      pin: wrongPin,
    })
    assert.equal(fifthBad.status, 429)
    assert.equal(fifthBad.json.error, 'TOO_MANY_PIN')

    // Even the previously valid PIN is blocked while locked
    const lockedGood = await reqJson(baseUrl, 'PATCH', `/driver/orders/${orderId}/status`, driverTok, {
      status: 'DELIVERED',
      pin: pin1,
    })
    assert.equal(lockedGood.status, 429)

    // 9. Admin explicitly authorizes PIN regeneration -> unlocks & sets new PIN
    const regen = await reqJson(baseUrl, 'POST', `/admin/orders/${orderId}/pin/generate`, adminTok, {
      regenerate: true,
      authorizeRegenerate: true,
    })
    assert.equal(regen.status, 200)
    const pin2 = regen.json.pin
    assert.match(pin2, /^\d{4}$/)
    assert.equal(regen.json.pinLocked, false)
    assert.equal(regen.json.pinAttempts, 0)

    // 10. Driver enters valid new PIN -> completes delivery and invalidates PIN
    const okDeliver = await reqJson(baseUrl, 'PATCH', `/driver/orders/${orderId}/status`, driverTok, {
      status: 'DELIVERED',
      pin: pin2,
    })
    assert.equal(okDeliver.status, 200)
    assert.equal(okDeliver.json.status, 'DELIVERED')
    assert.equal(okDeliver.json.deliveryPin, undefined)

    const doneDb = await db.order.findUnique({ where: { id: orderId } })
    assert.equal(doneDb?.status, 'DELIVERED')
    assert.equal(doneDb?.deliveryPin, null)
    assert.equal(doneDb?.pinAttempts, 0)

    // Cannot manage PIN after order is DELIVERED
    const postDeliverAdminPin = await reqJson(baseUrl, 'GET', `/admin/orders/${orderId}/pin`, adminTok)
    assert.equal(postDeliverAdminPin.status, 409)
    assert.equal(postDeliverAdminPin.json.error, 'ORDER_NOT_ACTIVE')

    // 11. Cancellation immediately invalidates active PIN on the phone order
    await reqJson(baseUrl, 'POST', `/admin/orders/${phoneOrder.json.id}/assign`, adminTok, { driverId })
    const genPhonePin = await reqJson(baseUrl, 'POST', `/admin/orders/${phoneOrder.json.id}/pin/generate`, adminTok, {})
    assert.equal(genPhonePin.status, 201)
    assert.match(genPhonePin.json.pin, /^\d{4}$/)

    const cancelPhone = await reqJson(baseUrl, 'PATCH', `/admin/orders/${phoneOrder.json.id}/status`, adminTok, {
      status: 'CANCELLED',
      reason: 'Customer requested cancel',
    })
    assert.equal(cancelPhone.status, 200)
    const cancelledDb = await db.order.findUnique({ where: { id: phoneOrder.json.id } })
    assert.equal(cancelledDb?.deliveryPin, null)
    const phoneHist = await db.orderPinHistory.findMany({ where: { orderId: phoneOrder.json.id } })
    assert.ok(phoneHist.some((h) => h.action === 'PIN_INVALIDATED'))
  } finally {
    server.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
