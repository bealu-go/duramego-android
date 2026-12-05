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

const PNG_PROOF =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

test('Phase 4 features end-to-end: Prepaid accounts & verify/reject, Surge, Send Anything Errands, 5-friend Referrals & GO Points, Scheduled Orders, Kitchen Pause & Add-ons, Family Addresses, Leaderboard & Profit Report', async () => {
  const { app, db, ensureDurameDatabase, buildDailyClosingReport } = await import('./server')
  await ensureDurameDatabase()

  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as { port: number }
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    // 1. Admin setup & verify exact default payment accounts
    const admSetup = await reqJson(baseUrl, 'POST', '/auth/admin-setup', undefined, { password: 'adminpass123' })
    const adminTok = admSetup.json.token

    const payCfgRes = await reqJson(baseUrl, 'GET', '/payment/config')
    assert.equal(payCfgRes.status, 200)
    assert.equal(payCfgRes.json.prepaidEnabled, true)
    assert.equal(payCfgRes.json.methods.TELEBIRR.accountName, 'Bealu Derese')
    assert.equal(payCfgRes.json.methods.TELEBIRR.accountNumber, '0974550540')
    assert.equal(payCfgRes.json.methods.CBE.accountName, 'Bealu Derese')
    assert.equal(payCfgRes.json.methods.CBE.accountNumber, '1000152205086')
    assert.equal(payCfgRes.json.methods.CBE_BIRR.accountName, 'Bealu Derese')
    assert.equal(payCfgRes.json.methods.CBE_BIRR.accountNumber, '0974550540')

    // Admin can toggle a method OFF & back ON
    const toggleOff = await reqJson(baseUrl, 'PATCH', '/admin/payment-config', adminTok, {
      methods: { CBE_BIRR: { enabled: false } },
    })
    assert.equal(toggleOff.status, 200)
    assert.equal(toggleOff.json.methods.CBE_BIRR.enabled, false)

    const mers = (await reqJson(baseUrl, 'GET', '/admin/merchants', adminTok)).json
    const shop = mers[0]
    const item = shop.items[0]

    await reqJson(baseUrl, 'POST', `/admin/merchants/${shop.id}/account`, adminTok, {
      phone: '0944887766',
      password: 'shoppass123',
    })
    const shopTok = (await reqJson(baseUrl, 'POST', '/auth/login', undefined, {
      phone: '0944887766',
      password: 'shoppass123',
    })).json.token

    // Driver setup with fresh GPS
    const drivers = (await reqJson(baseUrl, 'GET', '/admin/drivers', adminTok)).json
    const driver = drivers[0]
    await reqJson(baseUrl, 'POST', `/admin/drivers/${driver.id}/account`, adminTok, {
      phone: '0966887766',
      password: 'drvpass123',
    })
    const drvTok = (await reqJson(baseUrl, 'POST', '/auth/login', undefined, {
      phone: '0966887766',
      password: 'drvpass123',
    })).json.token
    await db.driver.update({
      where: { id: driver.id },
      data: { status: 'AVAILABLE', lat: shop.lat + 0.001, lon: shop.lon, lastSeen: new Date() },
    })

    // 2. Shop Add-ons + Kitchen Pause
    const optPatch = await reqJson(baseUrl, 'PATCH', `/merchant/items/${item.id}`, shopTok, {
      options: [{ name: 'Extra Spicy', priceEtb: 25 }],
    })
    assert.equal(optPatch.status, 200)

    const pauseRes = await reqJson(baseUrl, 'PATCH', '/merchant/me', shopTok, { pauseMinutes: 30 })
    assert.equal(pauseRes.status, 200)
    assert.equal(pauseRes.json.isPaused, true)

    // Referrer customer signs up + saves 'Family' address
    const refSignup = await reqJson(baseUrl, 'POST', '/auth/signup', undefined, {
      name: 'Ref Leader',
      phone: '0955000001',
      password: 'custpass123',
    })
    assert.equal(refSignup.status, 201)
    const refTok = refSignup.json.token
    const refCode = refSignup.json.user.referralCode
    assert.ok(refCode.startsWith('GO-'))

    const famAddr = await reqJson(baseUrl, 'POST', '/addresses', refTok, {
      label: 'Family',
      note: 'Aunt House near Stadium',
      lat: shop.lat + 0.003,
      lon: shop.lon,
    })
    assert.equal(famAddr.status, 201)
    assert.equal(famAddr.json.label, 'Family')

    // Ordering while paused fails 409 MERCHANT_PAUSED
    const pausedTry = await reqJson(baseUrl, 'POST', '/orders', refTok, {
      merchantId: shop.id,
      items: [{ menuItemId: item.id, qty: 1 }],
      lat: shop.lat + 0.003,
      lon: shop.lon,
    })
    assert.equal(pausedTry.status, 409)
    assert.equal(pausedTry.json.error, 'MERCHANT_PAUSED')

    // Resume kitchen + turn on Surge Boost
    await reqJson(baseUrl, 'PATCH', '/merchant/me', shopTok, { pauseMinutes: 0 })
    await reqJson(baseUrl, 'PATCH', '/admin/settings', adminTok, {
      autoAccept: 1,
      askDriverFirst: 1,
      platformCut: 10,
      surgeActive: 1,
      surgeFee: 15,
    })

    // Quote should include surge: 15
    const qRes = await reqJson(baseUrl, 'GET', `/quote?merchantId=${shop.id}&lat=${shop.lat + 0.003}&lon=${shop.lon}`, refTok)
    assert.equal(qRes.status, 200)
    assert.equal(qRes.json.surge, 15)

    // Disabled CBE_BIRR should be blocked
    const disPayTry = await reqJson(baseUrl, 'POST', '/orders', refTok, {
      merchantId: shop.id,
      items: [{ menuItemId: item.id, qty: 1 }],
      lat: shop.lat + 0.003,
      lon: shop.lon,
      paymentMethod: 'CBE_BIRR',
      paymentRef: 'TXN999',
    })
    assert.equal(disPayTry.status, 400)
    assert.equal(disPayTry.json.error, 'PAYMENT_METHOD_DISABLED')

    // Prepaid TELEBIRR order with Add-on option
    const preOrd = await reqJson(baseUrl, 'POST', '/orders', refTok, {
      merchantId: shop.id,
      items: [{ menuItemId: item.id, qty: 1, options: ['Extra Spicy'] }],
      lat: shop.lat + 0.003,
      lon: shop.lon,
      paymentMethod: 'TELEBIRR',
      paymentRef: 'TLB-5540',
      paymentProof: PNG_PROOF,
    })
    assert.equal(preOrd.status, 201)
    assert.equal(preOrd.json.subtotal, item.priceEtb + 25)
    assert.equal(preOrd.json.surgeFee, 15)
    assert.equal(preOrd.json.paymentStatus, 'PENDING_VERIFY')

    // Admin verifies prepaid proof
    const proofGet = await reqJson(baseUrl, 'GET', `/admin/orders/${preOrd.json.id}/payment-proof`, adminTok)
    assert.equal(proofGet.status, 200)
    assert.equal(proofGet.json.paymentProof, PNG_PROOF)

    const verifyPaid = await reqJson(baseUrl, 'PATCH', `/admin/orders/${preOrd.json.id}/payment`, adminTok, { status: 'PAID' })
    assert.equal(verifyPaid.status, 200)
    assert.equal(verifyPaid.json.paymentStatus, 'PAID')

    // Assign & deliver prepaid order -> driver sees collectCash = 0, negative handIn
    await reqJson(baseUrl, 'POST', `/admin/orders/${preOrd.json.id}/assign`, adminTok, { driverId: driver.id })
    const drvOrders = await reqJson(baseUrl, 'GET', '/driver/orders', drvTok)
    const activePre = drvOrders.json.find((x: any) => x.id === preOrd.json.id)
    assert.ok(activePre)
    assert.equal(activePre.prepaid, true)
    assert.equal(activePre.collectCash, 0)

    await reqJson(baseUrl, 'PATCH', `/driver/orders/${preOrd.json.id}/status`, drvTok, { status: 'ON_THE_WAY' })
    const mineRef = await reqJson(baseUrl, 'GET', '/orders/mine', refTok)
    const prePin = mineRef.json.find((x: any) => x.id === preOrd.json.id).myDeliveryPin
    await reqJson(baseUrl, 'PATCH', `/driver/orders/${preOrd.json.id}/status`, drvTok, { status: 'DELIVERED', pin: prePin })

    // 3. Batch-of-5 Referrals & GO Points
    const friends: Array<{ tok: string; id: number }> = []
    for (let i = 1; i <= 5; i++) {
      const s = await reqJson(baseUrl, 'POST', '/auth/signup', undefined, {
        name: `Friend ${i}`,
        phone: `095500001${i}`,
        password: 'custpass123',
        referralCode: refCode,
      })
      assert.equal(s.status, 201)
      friends.push({ tok: s.json.token, id: s.json.user.id })
    }
    for (let i = 0; i < 5; i++) {
      const ft = friends[i].tok
      const oRes = await reqJson(baseUrl, 'POST', '/orders', ft, {
        merchantId: shop.id,
        items: [{ menuItemId: item.id, qty: 1 }],
        lat: shop.lat + 0.002,
        lon: shop.lon,
        paymentMethod: 'CASH',
      })
      assert.equal(oRes.status, 201)
      await reqJson(baseUrl, 'POST', `/admin/orders/${oRes.json.id}/assign`, adminTok, { driverId: driver.id })
      await reqJson(baseUrl, 'PATCH', `/driver/orders/${oRes.json.id}/status`, drvTok, { status: 'ON_THE_WAY' })
      const mList = await reqJson(baseUrl, 'GET', '/orders/mine', ft)
      const fPin = mList.json.find((x: any) => x.id === oRes.json.id).myDeliveryPin
      const del = await reqJson(baseUrl, 'PATCH', `/driver/orders/${oRes.json.id}/status`, drvTok, { status: 'DELIVERED', pin: fPin })
      assert.equal(del.status, 200)
    }

    // Referrer should now have 2 (own order) + 100 (batch of 5) = 102 GO Points!
    const refCheck = await reqJson(baseUrl, 'GET', '/referrals/me', refTok)
    assert.equal(refCheck.status, 200)
    assert.equal(refCheck.json.points, 102)
    assert.equal(refCheck.json.completedBatches, 1)

    // Each of the 5 friends should have 2 (own order) + 50 (batch reward) = 52 GO Points!
    const friend1Ref = await reqJson(baseUrl, 'GET', '/referrals/me', friends[0].tok)
    assert.equal(friend1Ref.json.points, 52)

    // Friend 1 redeems points for FREE_DELIVERY on a Send Anything Errand!
    const eqRes = await reqJson(
      baseUrl,
      'GET',
      `/errand/quote?pickupLat=${shop.lat}&pickupLon=${shop.lon}&dropLat=${shop.lat + 0.004}&dropLon=${shop.lon}`,
      friends[0].tok
    )
    assert.equal(eqRes.status, 200)
    assert.equal(eqRes.json.surge, 15)

    const erRes = await reqJson(baseUrl, 'POST', '/errands', friends[0].tok, {
      errandTitle: 'House Keys',
      errandDetails: 'With blue keychain',
      pickupAddress: 'Circle Cafe Gate',
      pickupLat: shop.lat,
      pickupLon: shop.lon,
      dropLat: shop.lat + 0.004,
      dropLon: shop.lon,
      receiverName: 'Dawit',
      receiverPhone: '0977112233',
      usePointsMode: 'FREE_DELIVERY',
    })
    assert.equal(erRes.status, 201)
    assert.equal(erRes.json.orderType, 'ERRAND')
    assert.equal(erRes.json.pointsDiscount, eqRes.json.fee)
    assert.equal(erRes.json.total, 0)

    // Internal Errand merchant stays hidden from /merchants and /admin/merchants
    const pubMers = await reqJson(baseUrl, 'GET', '/merchants?cityId=1', friends[0].tok)
    assert.equal(pubMers.json.some((m: any) => m.vertical === 'Errand'), false)

    // 4. Scheduled Order stays out of active dispatch until due
    const futureIso = new Date(Date.now() + 3 * 3600 * 1000).toISOString()
    const schedOrd = await reqJson(baseUrl, 'POST', '/orders', refTok, {
      merchantId: shop.id,
      items: [{ menuItemId: item.id, qty: 1 }],
      lat: shop.lat + 0.002,
      lon: shop.lon,
      scheduledFor: futureIso,
    })
    assert.equal(schedOrd.status, 201)
    assert.equal(schedOrd.json.status, 'CONFIRMED')
    const dispRes = await reqJson(baseUrl, 'POST', '/admin/dispatch/auto', adminTok)
    assert.ok(dispRes.json.skipped.some((s: any) => s.orderId === schedOrd.json.id && s.reason === 'SCHEDULED_FOR_LATER'))

    // Cancel scheduled order -> check that if points were used, cancelled restores points
    const ptsOrd = await reqJson(baseUrl, 'POST', '/orders', refTok, {
      merchantId: shop.id,
      items: [{ menuItemId: item.id, qty: 1 }],
      lat: shop.lat + 0.002,
      lon: shop.lon,
      usePointsMode: 'FREE_DELIVERY',
    })
    assert.equal(ptsOrd.status, 201)
    assert.ok(ptsOrd.json.pointsUsed > 0)
    await reqJson(baseUrl, 'POST', `/orders/${ptsOrd.json.id}/cancel`, refTok)
    const refAfterCancel = await reqJson(baseUrl, 'GET', '/referrals/me', refTok)
    assert.equal(refAfterCancel.json.points, 102)

    // 5. Weekly Leaderboard, Analytics & Daily Closing Report
    const lbRes = await reqJson(baseUrl, 'GET', '/driver/leaderboard', drvTok)
    assert.equal(lbRes.status, 200)
    assert.equal(lbRes.json.leaders[0].isMe, true)
    assert.equal(lbRes.json.leaders[0].deliveries, 7)

    const statsRes = await reqJson(baseUrl, 'GET', '/admin/stats', adminTok)
    assert.equal(statsRes.status, 200)
    assert.equal(statsRes.json.analytics.hourly.length, 24)
    assert.ok(statsRes.json.analytics.topItems.length >= 1)
    assert.equal(typeof statsRes.json.analytics.profit.netProfit, 'number')

    const rep = await buildDailyClosingReport()
    assert.ok(rep.delivered >= 6)
    assert.ok(rep.text.includes('Daily Closing Report'))
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
