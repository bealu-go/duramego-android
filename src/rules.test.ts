import test from 'node:test'
import assert from 'node:assert/strict'
import { adminCanMove, DURAME_ORDER_RADIUS_KM, effectiveRadiusKm, feeFor, feeBreakdown, gpsFresh, haversineKm, isInEthiopia, makePin, MIN_STARTING_FEE, pickDriver, pinOk, FailCounter, splitOrder, cutOf, avgStars } from './rules'

test('10 km minimum Durame ordering radius and Ethiopia observation bounds', () => {
  assert.equal(DURAME_ORDER_RADIUS_KM, 10)
  assert.equal(effectiveRadiusKm(6), 10)
  assert.equal(effectiveRadiusKm(10), 10)
  assert.equal(effectiveRadiusKm(14), 14)
  assert.equal(isInEthiopia(7.236, 37.902), true) // Durame
  assert.equal(isInEthiopia(9.03, 38.74), true) // Addis Ababa
  assert.equal(isInEthiopia(7.05, 38.47), true) // Hawassa
  assert.equal(isInEthiopia(13.5, 39.47), true) // Mekelle
  assert.equal(isInEthiopia(51.5, -0.12), false) // London
  assert.equal(isInEthiopia(1.29, 36.82), false) // Nairobi
})

test('admin can move forward or cancel, never backwards or out of a finished order', () => {
  assert.equal(adminCanMove('CONFIRMED', 'PREPARING'), true)
  assert.equal(adminCanMove('CONFIRMED', 'DELIVERED'), true)
  assert.equal(adminCanMove('PREPARING', 'CONFIRMED'), false)
  assert.equal(adminCanMove('ON_THE_WAY', 'ASSIGNED'), false)
  assert.equal(adminCanMove('ASSIGNED', 'CANCELLED'), true)
  assert.equal(adminCanMove('DELIVERED', 'CANCELLED'), false)
  assert.equal(adminCanMove('CANCELLED', 'PREPARING'), false)
  assert.equal(adminCanMove('PREPARING', 'PREPARING'), false)
})

test('delivery fee: base fee (minimum 30 ETB in Durame) plus each started extra km', () => {
  assert.equal(MIN_STARTING_FEE, 30)
  const f = { feeBase: 30, feeBaseKm: 1, feePerKm: 10 }
  assert.equal(feeFor(0.5, f), 30)
  assert.equal(feeFor(1, f), 30)
  assert.equal(feeFor(1.2, f), 40)
  assert.equal(feeFor(3, f), 50)
  assert.equal(feeFor(0.5, { feeBase: 10, feeBaseKm: 1, feePerKm: 10 }), 30)
  assert.equal(feeFor(0.5, { feeBase: 0, feeBaseKm: 1, feePerKm: 10 }), 30)
  assert.equal(feeFor(0.8, f, 35), 35)
  assert.equal(feeFor(2.1, f, 35), 55)
  const bd = feeBreakdown(2.2, f, 30)
  assert.deepEqual(bd, { baseFee: 30, baseKm: 1, perKm: 10, extraKm: 2, extraFee: 20, fee: 50, tier: 'standard' })
  assert.equal(feeBreakdown(4.5, f, 30).tier, 'extended')
})

test('distance helper is about right', () => {
  assert.ok(Math.abs(haversineKm(7.236, 37.902, 7.236, 37.912) - 1.1) < 0.1)
})

test('GPS freshness', () => {
  const now = Date.now()
  assert.equal(gpsFresh(null, now), false)
  assert.equal(gpsFresh(new Date(now - 60000), now), true)
  assert.equal(gpsFresh(new Date(now - 6 * 60000), now), false)
})

test('dispatch picks the nearest fresh driver and ignores stale or far ones', () => {
  const now = Date.now()
  const shop = { lat: 7.236, lon: 37.902, zoneId: 1 }
  const fresh = new Date(now - 30000), old = new Date(now - 3600000)
  const drivers = [
    { id: 1, zoneId: 1, lat: 7.236, lon: 37.903, lastSeen: old },
    { id: 2, zoneId: 1, lat: 7.240, lon: 37.906, lastSeen: fresh },
    { id: 3, zoneId: 1, lat: 7.237, lon: 37.903, lastSeen: fresh },
    { id: 4, zoneId: 2, lat: 7.2361, lon: 37.9021, lastSeen: fresh },
    { id: 5, zoneId: 1, lat: 9.0, lon: 38.7, lastSeen: fresh },
  ]
  assert.equal(pickDriver(drivers, shop, now)?.id, 3) // same zone and nearest fresh
  assert.equal(pickDriver([drivers[0], drivers[4]], shop, now), null) // stale and far
  assert.equal(pickDriver([drivers[3]], shop, now)?.id, 4) // other zone is allowed when nobody is in the zone
})

import { buildCustomerPinSms, maskPhone, MAX_PIN_ATTEMPTS, PIN_SMS_STATUSES } from './rules'

test('delivery PIN & manual SMS helpers', () => {
  assert.match(makePin(), /^\d{4}$/)
  assert.equal(makePin(() => 1234), '1234')
  assert.equal(pinOk('1234', '1234'), true)
  assert.equal(pinOk('1234', '1235'), false)
  assert.equal(pinOk('1234', undefined), false)
  assert.equal(pinOk('1234', '123'), false)
  assert.equal(pinOk(null, undefined), false)
  assert.equal(pinOk(undefined, '1234'), false)
  assert.equal(pinOk('', '1234'), false)

  assert.equal(MAX_PIN_ATTEMPTS, 5)
  assert.deepEqual(PIN_SMS_STATUSES, ['PIN_GENERATED', 'SMS_PENDING', 'SMS_SENT', 'CUSTOMER_CONFIRMED'])

  const sms = buildCustomerPinSms(42, '7391')
  assert.equal(
    sms,
    'GO Delivery: Your driver has been assigned for order 42.\nYour delivery verification PIN is 7391.\nPlease share this PIN with your driver only after receiving your order.\nThank you for choosing GO Delivery!'
  )

  assert.equal(maskPhone('0911223344'), '0911***344')
  assert.equal(maskPhone('0912'), '0912')
})

test('fail counter blocks after too many failures and resets', () => {
  const c = new FailCounter(3, 1000)
  const t = 1000
  assert.equal(c.blocked('a', t), false)
  c.fail('a', t); c.fail('a', t); c.fail('a', t)
  assert.equal(c.blocked('a', t + 10), true)
  assert.equal(c.blocked('a', t + 2000), false) // window passed
  c.fail('b', t); c.fail('b', t); c.fail('b', t)
  c.reset('b')
  assert.equal(c.blocked('b', t), false)
})

test('money split: the tip is the driver\'s, the rest adds up exactly', () => {
  const s = splitOrder({ subtotal: 400, deliveryFee: 35, tip: 20, platformCut: 10 }, 10)
  assert.equal(s.collected, 455)
  assert.equal(s.commission, 40)
  assert.equal(s.cut, 10)
  assert.equal(s.driverKeeps, 45) // 35 - 10 + 20
  assert.equal(s.handIn, 410) // 400 + 10
  assert.equal(s.shopOwed, 360) // 400 - 40
  assert.equal(s.ownerKeeps, 50) // 40 + 10
  assert.equal(s.driverKeeps + s.handIn, s.collected)
  assert.equal(s.shopOwed + s.ownerKeeps, s.handIn)
})

test('money split: the owner cut never goes above the delivery fee and old orders have no cut', () => {
  assert.equal(cutOf({ subtotal: 100, deliveryFee: 5, tip: 0, platformCut: 10 }), 5)
  assert.equal(cutOf({ subtotal: 100, deliveryFee: 25, tip: 0, platformCut: null }), 0)
  assert.equal(cutOf({ subtotal: 100, deliveryFee: 25, tip: 0 }), 0)
  assert.equal(cutOf({ subtotal: 100, deliveryFee: 25, tip: 0, platformCut: -4 }), 0)
  const s = splitOrder({ subtotal: 100, deliveryFee: 5, tip: 15, platformCut: 10 }, 5)
  assert.equal(s.driverKeeps, 15) // 5 - 5 + 15: the tip is untouched
  assert.equal(s.driverKeeps + s.handIn, s.collected)
})

test('average stars: one decimal, nothing when nobody rated', () => {
  assert.equal(avgStars(null), null)
  assert.equal(avgStars(undefined), null)
  assert.equal(avgStars(4.666), 4.7)
  assert.equal(avgStars(5), 5)
})

import { surgeOf, isPrepaidOrder, DEFAULT_PAYMENT_CONFIG, makeReferralCode, parseMenuOptions, sanitizeImageDataUrl } from './rules'

test('surge fee, prepaid payment splits, referral code & add-on helpers', () => {
  const sf = { feeBase: 30, feeBaseKm: 1, feePerKm: 10, surgeActive: 1, surgeFee: 15 }
  assert.equal(surgeOf(sf), 15)
  assert.equal(surgeOf({ surgeActive: 0, surgeFee: 15 }), 0)
  assert.equal(feeFor(1, sf), 45)
  assert.equal(feeBreakdown(2, sf).surge, 15)
  assert.equal(feeBreakdown(2, sf).fee, 55)

  // Prepaid order: driver collects 0, handIn = -driverKeeps
  const pre = splitOrder({
    subtotal: 300,
    deliveryFee: 35,
    tip: 15,
    platformCut: 10,
    paymentMethod: 'TELEBIRR',
    paymentStatus: 'PAID',
    pointsDiscount: 0,
  }, 10)
  assert.equal(pre.prepaid, true)
  assert.equal(pre.collected, 0)
  assert.equal(pre.driverKeeps, 40)
  assert.equal(pre.handIn, -40)
  assert.equal(pre.shopOwed, 270)
  assert.equal(pre.ownerKeeps, 40)

  // Rejected prepaid falls back to COD
  assert.equal(isPrepaidOrder({ paymentMethod: 'TELEBIRR', paymentStatus: 'REJECTED' }), false)
  const rej = splitOrder({
    subtotal: 300,
    deliveryFee: 35,
    tip: 15,
    platformCut: 10,
    paymentMethod: 'TELEBIRR',
    paymentStatus: 'REJECTED',
    pointsDiscount: 20,
  }, 10)
  assert.equal(rej.prepaid, false)
  assert.equal(rej.collected, 330)
  assert.equal(rej.handIn, 290)
  assert.equal(rej.ownerKeeps, 20)

  assert.equal(DEFAULT_PAYMENT_CONFIG.methods.TELEBIRR.accountName, 'Bealu Derese')
  assert.equal(DEFAULT_PAYMENT_CONFIG.methods.TELEBIRR.accountNumber, '0974550540')
  assert.equal(DEFAULT_PAYMENT_CONFIG.methods.CBE.accountNumber, '1000152205086')
  assert.equal(DEFAULT_PAYMENT_CONFIG.methods.CBE_BIRR.accountNumber, '0974550540')

  assert.equal(makeReferralCode('Abebe Kebede', 7), 'GO-ABEB7')
  assert.deepEqual(parseMenuOptions('[{"name":"Extra Cheese","priceEtb":30},{"name":"","priceEtb":10}]'), [
    { name: 'Extra Cheese', priceEtb: 30 },
  ])
  assert.deepEqual(parseMenuOptions('[{"name":"Mango","priceEtb":0,"kind":"choice","group":"Flavor"}]'), [
    { name: 'Mango', priceEtb: 0, kind: 'choice', group: 'Flavor' },
  ])
  assert.equal(sanitizeImageDataUrl('javascript:alert(1)'), null)
  assert.ok(sanitizeImageDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='))
})

