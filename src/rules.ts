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

export const MIN_STARTING_FEE = 30
export type Fees = { feeBase: number; feeBaseKm: number; feePerKm: number; surgeActive?: number; surgeFee?: number }
export const surgeOf = (f?: Partial<Fees>) => (f?.surgeActive ? Math.max(0, Math.round(f.surgeFee || 0)) : 0)
export const startingFeeOf = (feeBase: number, zoneBaseFee: number = 0) =>
  Math.max(MIN_STARTING_FEE, Math.round(feeBase || 0), Math.round(zoneBaseFee || 0))
export const feeFor = (km: number, f: Fees, zoneBaseFee: number = 0) =>
  startingFeeOf(f.feeBase, zoneBaseFee) + Math.ceil(Math.max(0, km - f.feeBaseKm)) * f.feePerKm + surgeOf(f)
export const feeBreakdown = (km: number, f: Fees, zoneBaseFee: number = 0) => {
  const baseFee = startingFeeOf(f.feeBase, zoneBaseFee)
  const extraKm = Math.ceil(Math.max(0, km - f.feeBaseKm))
  const extraFee = extraKm * f.feePerKm
  const surge = surgeOf(f)
  return {
    baseFee,
    baseKm: f.feeBaseKm,
    perKm: f.feePerKm,
    extraKm,
    extraFee,
    ...(surge > 0 ? { surge } : {}),
    fee: baseFee + extraFee + surge,
    tier: km > 3.5 ? ('extended' as const) : ('standard' as const),
  }
}

/** A driver position is "fresh" when it was reported recently. Seed or old positions must not be used to dispatch. */
export const GPS_MAX_AGE_MIN = 5
export const gpsFresh = (lastSeen: Date | null | undefined, now: number = Date.now(), maxMin: number = GPS_MAX_AGE_MIN) =>
  !!lastSeen && now - new Date(lastSeen).getTime() <= maxMin * 60000

export type DriverLite = { id: number; zoneId: number; lat: number; lon: number; lastSeen: Date | null }
export const MAX_PICKUP_KM = 15
/** Rank fresh GPS drivers within MAX_PICKUP_KM from nearest to farthest. */
export const rankDrivers = <T extends DriverLite>(drivers: T[], shop: { lat: number; lon: number }, now: number = Date.now()) => {
  return drivers
    .filter((d) => gpsFresh(d.lastSeen, now))
    .map((d) => ({ d, km: haversineKm(d.lat, d.lon, shop.lat, shop.lon) }))
    .filter((x) => x.km <= MAX_PICKUP_KM)
    .sort((a, b) => a.km - b.km)
}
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

export type OrderChannel = 'APP' | 'TELEGRAM' | 'PHONE'
export const getOrderChannel = (deliveryNote?: string | null): OrderChannel => {
  const s = String(deliveryNote || '').trim()
  if (s.startsWith('[Phone Call]')) return 'PHONE'
  if (s.startsWith('[Telegram Bot]')) return 'TELEGRAM'
  return 'APP'
}

/** 4-digit delivery PIN. Auto-generated for App/Telegram on driver assign, or manually by admin for Phone Call orders. */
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

/* ---------- money split for cash & prepaid orders (Phase 2 & 4) ----------
   On COD orders, the customer pays the driver the whole amount; the driver keeps tip + (deliveryFee - cut)
   and hands in subtotal + cut. On prepaid orders (Telebirr / CBE / CBE Birr verified or pending verification),
   the owner already holds the customer's payment, so the driver collects 0 cash and handIn is -driverKeeps
   (reducing net cash the driver owes from cash trips). */
export type MoneyOrder = {
  subtotal: number
  deliveryFee: number
  tip: number
  platformCut?: number | null
  paymentMethod?: string | null
  paymentStatus?: string | null
  pointsDiscount?: number | null
}
export const isPrepaidOrder = (o: Pick<MoneyOrder, 'paymentMethod' | 'paymentStatus'>) =>
  !!o.paymentMethod && o.paymentMethod !== 'CASH' && o.paymentStatus !== 'REJECTED'

export const cutOf = (o: MoneyOrder) => Math.min(Math.max(0, o.platformCut ?? 0), o.deliveryFee)
export const commissionOf = (subtotal: number, pct: number) => Math.round((subtotal * pct) / 100)
export const splitOrder = (o: MoneyOrder, commissionPct: number) => {
  const cut = cutOf(o)
  const commission = commissionOf(o.subtotal, commissionPct)
  const prepaid = isPrepaidOrder(o)
  const pointsDiscount = Math.max(0, Math.round(o.pointsDiscount ?? 0))
  const cashDue = Math.max(0, o.subtotal + o.deliveryFee + o.tip - pointsDiscount)
  const driverKeeps = o.deliveryFee - cut + o.tip
  const collected = prepaid ? 0 : cashDue
  const handIn = collected - driverKeeps
  const shopOwed = o.subtotal - commission
  return {
    cut,
    commission,
    prepaid,
    collected, // cash the customer pays the driver at delivery (0 if prepaid or 100% covered by points)
    driverKeeps, // deliveryFee - cut + tip (the tip is always 100% the driver's)
    handIn, // net cash change in driver hand-in (subtotal + cut - pointsDiscount for COD, or -driverKeeps for prepaid)
    shopOwed, // what the owner pays the restaurant
    ownerKeeps: commission + cut - pointsDiscount,
  }
}

/* ---------- ratings (Phase 3) ---------- */
/** Average stars shown to customers: one decimal, or null when nobody rated yet. */
export const avgStars = (avg: number | null | undefined) => (avg == null || !Number.isFinite(avg) ? null : Math.round(avg * 10) / 10)

/* ---------- Phase 4 helpers: Prepaid config, Referrals & Points, Add-ons ---------- */
export type PaymentMethodCode = 'CASH' | 'TELEBIRR' | 'CBE' | 'CBE_BIRR'
export type PrepaidMethodConfig = {
  enabled: boolean
  label: string
  accountName: string
  accountNumber: string
  note?: string
}
export type PaymentConfig = {
  prepaidEnabled: boolean
  methods: {
    TELEBIRR: PrepaidMethodConfig
    CBE: PrepaidMethodConfig
    CBE_BIRR: PrepaidMethodConfig
  }
}

export const DEFAULT_PAYMENT_CONFIG: PaymentConfig = {
  prepaidEnabled: true,
  methods: {
    TELEBIRR: {
      enabled: true,
      label: 'Telebirr',
      accountName: 'Bealu Derese',
      accountNumber: '0974550540',
      note: 'Send to Telebirr and enter Ref ID or upload screenshot',
    },
    CBE: {
      enabled: true,
      label: 'CBE (Commercial Bank of Ethiopia)',
      accountName: 'Bealu Derese',
      accountNumber: '1000152205086',
      note: 'Transfer to CBE account and enter transaction reference',
    },
    CBE_BIRR: {
      enabled: true,
      label: 'CBE Birr',
      accountName: 'Bealu Derese',
      accountNumber: '0974550540',
      note: 'Send via CBE Birr wallet and enter Ref ID or screenshot',
    },
  },
}

export const REFERRAL_BATCH_SIZE = 5
export const REFERRER_BATCH_POINTS = 100
export const REFEREE_BATCH_POINTS = 50
export const ORDER_LOYALTY_POINTS = 2

export function makeReferralCode(name: string, id: number): string {
  const letters = String(name || 'GO')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4) || 'GO'
  return `GO-${letters}${id}`
}

export type MenuOption = { name: string; priceEtb: number; kind?: 'choice' | 'addon'; group?: string }
export function parseMenuOptions(raw?: string | null): MenuOption[] {
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    const out: MenuOption[] = []
    for (const o of arr.slice(0, 12)) {
      const n = String(o?.name || '').trim().slice(0, 50)
      const p = Math.round(Number(o?.priceEtb ?? o?.price ?? 0))
      if (n && Number.isFinite(p) && p >= 0 && p <= 10000) {
        const opt: MenuOption = { name: n, priceEtb: p }
        if (o?.kind === 'choice' || o?.kind === 'addon') opt.kind = o.kind
        const grp = typeof o?.group === 'string' ? o.group.trim().slice(0, 40) : ''
        if (grp) opt.group = grp
        out.push(opt)
      }
    }
    return out
  } catch {
    return []
  }
}

const IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]{16,450000}$/i
export function sanitizeImageDataUrl(raw?: string | null): string | null {
  if (!raw) return null
  const s = String(raw).trim()
  if (!s) return null
  return IMAGE_DATA_URL_RE.test(s) ? s : null
}

