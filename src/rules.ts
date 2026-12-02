// Pure rules (no database, no network) so they can be tested automatically.
import crypto from 'crypto'

export type Status = 'CONFIRMED' | 'PREPARING' | 'ASSIGNED' | 'ON_THE_WAY' | 'DELIVERED' | 'CANCELLED'
export const FLOW: Status[] = ['CONFIRMED', 'PREPARING', 'ASSIGNED', 'ON_THE_WAY', 'DELIVERED']
export const OPEN_STATUSES: Status[] = ['CONFIRMED', 'PREPARING', 'ASSIGNED', 'ON_THE_WAY']

/** Admin may move an order forward (skipping steps is allowed) or cancel it. Never backwards, never out of a finished order. */
export const adminCanMove = (from: Status, to: Status): boolean => {
  if (from === 'DELIVERED' || from === 'CANCELLED') return false
  if (to === from) return false
  if (to === 'CANCELLED') return true
  return FLOW.indexOf(to) > FLOW.indexOf(from)
}

export const haversineKm = (a: number, b: number, c: number, d: number) => {
  const r = (x: number) => (x * Math.PI) / 180
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

export const DURAME_ORDER_RADIUS_KM = 10
export const effectiveRadiusKm = (zoneMaxKm?: number | null) => Math.max(DURAME_ORDER_RADIUS_KM, zoneMaxKm ?? DURAME_ORDER_RADIUS_KM)
export const isInEthiopia = (lat: number, lon: number) => lat >= 3.3 && lat <= 15.0 && lon >= 32.9 && lon <= 48.1

export const MIN_STARTING_FEE = 25
export type Fees = { feeBase: number; feeBaseKm: number; feePerKm: number }
export const startingFeeOf = (feeBase: number, zoneBaseFee: number = 0) =>
  Math.max(MIN_STARTING_FEE, Math.round(feeBase || 0), Math.round(zoneBaseFee || 0))
export const feeFor = (km: number, f: Fees, zoneBaseFee: number = 0) =>
  startingFeeOf(f.feeBase, zoneBaseFee) + Math.ceil(Math.max(0, km - f.feeBaseKm)) * f.feePerKm
export const feeBreakdown = (km: number, f: Fees, zoneBaseFee: number = 0) => {
  const baseFee = startingFeeOf(f.feeBase, zoneBaseFee)
  const extraKm = Math.ceil(Math.max(0, km - f.feeBaseKm))
  const extraFee = extraKm * f.feePerKm
  return {
    baseFee,
    baseKm: f.feeBaseKm,
    perKm: f.feePerKm,
    extraKm,
    extraFee,
    fee: baseFee + extraFee,
    tier: km > 3.5 ? ('extended' as const) : ('standard' as const),
  }
}

/** A driver position is "fresh" when it was reported recently. Seed or old positions must not be used to dispatch. */
export const GPS_MAX_AGE_MIN = 5
export const gpsFresh = (lastSeen: Date | null | undefined, now: number = Date.now(), maxMin: number = GPS_MAX_AGE_MIN) =>
  !!lastSeen && now - new Date(lastSeen).getTime() <= maxMin * 60000

export type DriverLite = { id: number; zoneId: number; lat: number; lon: number; lastSeen: Date | null }
export const MAX_PICKUP_KM = 15
/** Best driver for a shop: fresh GPS only, within MAX_PICKUP_KM, same zone first, then nearest. */
export const pickDriver = (drivers: DriverLite[], shop: { lat: number; lon: number; zoneId: number }, now: number = Date.now()) => {
  const ok = drivers
    .filter((d) => gpsFresh(d.lastSeen, now))
    .map((d) => ({ d, km: haversineKm(d.lat, d.lon, shop.lat, shop.lon) }))
    .filter((x) => x.km <= MAX_PICKUP_KM)
  if (!ok.length) return null
  const same = ok.filter((x) => x.d.zoneId === shop.zoneId)
  const pool = same.length ? same : ok
  pool.sort((a, b) => a.km - b.km)
  return pool[0].d
}

/** 4-digit delivery PIN. Generated manually by an authorized admin after driver assignment and verified by the driver at handover. */
export const MAX_PIN_ATTEMPTS = 5
export type PinSmsStatus = 'PIN_GENERATED' | 'SMS_PENDING' | 'SMS_SENT' | 'CUSTOMER_CONFIRMED'
export const PIN_SMS_STATUSES: PinSmsStatus[] = ['PIN_GENERATED', 'SMS_PENDING', 'SMS_SENT', 'CUSTOMER_CONFIRMED']
export const PIN_SMS_LABEL: Record<PinSmsStatus, string> = {
  PIN_GENERATED: 'PIN Generated',
  SMS_PENDING: 'SMS Pending',
  SMS_SENT: 'SMS Sent',
  CUSTOMER_CONFIRMED: 'Customer Confirmed PIN Received',
}

export const buildCustomerPinSms = (orderId: number | string, pin: string) =>
  [
    `GO Delivery: Your driver has been assigned for order ${orderId}.`,
    `Your delivery verification PIN is ${pin}.`,
    `Please share this PIN with your driver only after receiving your order.`,
    `Thank you for choosing GO Delivery!`,
  ].join('\n')

export const maskPhone = (phoneNo: string | null | undefined) => {
  const s = String(phoneNo || '').trim()
  if (s.length <= 4) return s || '****'
  if (s.length <= 7) return s.slice(0, 2) + '*'.repeat(s.length - 4) + s.slice(-2)
  return s.slice(0, 4) + '*'.repeat(Math.max(3, s.length - 7)) + s.slice(-3)
}

export const makePin = (randomInt: (min: number, max: number) => number = crypto.randomInt) => String(randomInt(1000, 10000))
export const pinOk = (expected: string | null | undefined, given: string | undefined) => {
  if (!expected || !given || given.length !== expected.length) return false
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))
}

/** Counts failures per key inside a time window (login guesses, PIN guesses). */
export class FailCounter {
  private m = new Map<string, { n: number; first: number }>()
  constructor(private max: number, private windowMs: number) {}
  blocked(key: string, now: number = Date.now()) {
    const e = this.m.get(key)
    if (!e) return false
    if (now - e.first > this.windowMs) { this.m.delete(key); return false }
    return e.n >= this.max
  }
  fail(key: string, now: number = Date.now()) {
    if (this.m.size > 5000) this.m.clear()
    const e = this.m.get(key)
    if (!e || now - e.first > this.windowMs) this.m.set(key, { n: 1, first: now })
    else e.n++
  }
  reset(key: string) { this.m.delete(key) }
}

/* ---------- money split for one cash order (Phase 2) ----------
   The customer pays the driver the whole amount. The driver keeps the tip and the driver's part of the delivery fee,
   and hands in the rest. The owner's cut of the delivery fee is a fixed amount saved on the order (capped at the fee). */
export type MoneyOrder = { subtotal: number; deliveryFee: number; tip: number; platformCut?: number | null }
export const cutOf = (o: MoneyOrder) => Math.min(Math.max(0, o.platformCut ?? 0), o.deliveryFee)
export const commissionOf = (subtotal: number, pct: number) => Math.round((subtotal * pct) / 100)
export const splitOrder = (o: MoneyOrder, commissionPct: number) => {
  const cut = cutOf(o)
  const commission = commissionOf(o.subtotal, commissionPct)
  return {
    cut,
    commission,
    collected: o.subtotal + o.deliveryFee + o.tip, // cash the customer pays the driver
    driverKeeps: o.deliveryFee - cut + o.tip, // the tip is always 100% the driver's
    handIn: o.subtotal + cut, // what the driver gives to the owner
    shopOwed: o.subtotal - commission, // what the owner pays the restaurant
    ownerKeeps: commission + cut,
  }
}

/* ---------- ratings (Phase 3) ---------- */
/** Average stars shown to customers: one decimal, or null when nobody rated yet. */
export const avgStars = (avg: number | null | undefined) => (avg == null || !Number.isFinite(avg) ? null : Math.round(avg * 10) / 10)
