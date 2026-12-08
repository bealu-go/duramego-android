import express, { NextFunction, Request, Response } from 'express'
import cors from 'cors'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import crypto from 'crypto'
import webpush from 'web-push'
import path from 'path'
import fs from 'fs/promises'
import fsSync from 'fs'
import nodemailer from 'nodemailer'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { DriverStatus, OrderStatus, Role } from '@prisma/client'
import { fallbackToMockDatabase, initDatabase, isDbConnectivityError, isMockDatabase } from './mock-db'
import { adminCanMove, avgStars, buildCustomerPinSms, cutOf, DEFAULT_PAYMENT_CONFIG, DURAME_ORDER_RADIUS_KM, effectiveRadiusKm, FailCounter, feeBreakdown, feeFor, getOrderChannel, gpsFresh, haversineKm, isInEthiopia, isPrepaidOrder, makePin, makeReferralCode, MAX_PIN_ATTEMPTS, MenuOption, MIN_STARTING_FEE, ORDER_LOYALTY_POINTS, parseMenuOptions, PaymentConfig, PaymentMethodCode, pickDriver, PIN_SMS_STATUSES, pinOk, PinSmsStatus, rankDrivers, REFEREE_BATCH_POINTS, REFERRAL_BATCH_SIZE, REFERRER_BATCH_POINTS, sanitizeImageDataUrl, splitOrder, surgeOf, OPEN_STATUSES } from './rules'
import { DURAME_FOOD_CATALOG } from './durame-catalog'
import { BotDeps, BotReply, handleBotInput, isValidWebhookUrl, verifySecretHeader } from './telegram-bot'
import { buildPdfReport, buildXlsxWorkbook } from './exports'

try { process.loadEnvFile() } catch { /* no .env file: use real environment variables */ }

const cleanEnv = (v?: string) => {
  const s = String(v ?? '').trim().replace(/^['"]|['"]$/g, '').trim()
  return !s || s === 'undefined' || s === 'null' ? undefined : s
}
const cleanToken = (v?: string) => {
  const s = cleanEnv(v)
  return s ? s.replace(/^Bearer\s+/i, '').replace(/\s+/g, '') : undefined
}
const ADMIN_PHONE = '0974550540'
const db = initDatabase()
const app = express()
const JWT_SECRET = cleanEnv(process.env.JWT_SECRET) || crypto.randomBytes(32).toString('hex')
if (!cleanEnv(process.env.JWT_SECRET)) console.warn('[AI Studio] JWT_SECRET not set — generated ephemeral session key')

app.set('trust proxy', 1)
app.disable('x-powered-by')
const allowedOrigins = (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean)
app.use((req, res, next) => {
  const origin = req.headers.origin
  const host = req.headers['x-forwarded-host'] || req.headers.host
  const sameOrigin = !!origin && !!host && (origin === `https://${host}` || origin === `http://${host}`)
  const allowed = !origin || sameOrigin || allowedOrigins.includes(origin) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  return cors({ origin: allowed ? (origin || false) : false, credentials: true })(req, res, next)
})
const jsonSmall = express.json({ limit: '100kb' })
const jsonOrder = express.json({ limit: '600kb' })
app.use((req, res, next) => (
  (req.method === 'POST' && (req.path === '/orders' || req.path === '/errands')) ||
  (req.method === 'PATCH' && /^\/admin\/(merchants|items)\/\d+\/image$/.test(req.path))
    ? jsonOrder(req, res, next)
    : jsonSmall(req, res, next)
))
const log = (level: string, msg: string, extra: object = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), level, msg, ...extra }))
const isHttpsReq = (req: Request) => req.secure || req.headers['x-forwarded-proto'] === 'https'
const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https:",
  "connect-src 'self' https://api.telegram.org",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')
app.use((req, res, next) => {
  const id = crypto.randomBytes(4).toString('hex')
  const t0 = Date.now()
  res.setHeader('X-Request-Id', id)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), payment=(), usb=()')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups')
  res.setHeader('Content-Security-Policy', CSP_HEADER)
  if (isHttpsReq(req)) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  res.on('finish', () => {
    const ms = Date.now() - t0
    if (req.path !== '/events' && (res.statusCode >= 500 || ms > 3000)) log(res.statusCode >= 500 ? 'error' : 'warn', 'request', { id, method: req.method, path: req.path, status: res.statusCode, ms })
  })
  next()
})
// Light check for the free pinger: it does NOT touch the database, so Neon can sleep and keep its free compute hours.
app.get('/ping', (_req, res) => res.json({ ok: true }))

function reqOrigin(req: Request): string {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim() === 'http' ? 'http' : 'https'
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'godelivery.et').split(',')[0].trim()
  const safeHost = /^[a-z0-9.-]+(:\d{1,5})?$/i.test(rawHost) ? rawHost : 'godelivery.et'
  return `${proto}://${safeHost}`
}

app.get('/robots.txt', (req, res) => {
  const origin = reqOrigin(req)
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=3600')
  res.send(`User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: ${origin}/sitemap.xml\n`)
})

app.get('/sitemap.xml', (req, res) => {
  const origin = reqOrigin(req)
  const nowDate = new Date().toISOString().slice(0, 10)
  res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=3600')
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${origin}/</loc>
    <lastmod>${nowDate}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${origin}/llms.txt</loc>
    <lastmod>${nowDate}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.6</priority>
  </url>
</urlset>
`)
})

app.get('/llms.txt', (req, res) => {
  const origin = reqOrigin(req)
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=3600')
  res.send(`# GO DELIVERY (GoDelivery)

> Durame's on-demand delivery platform connecting customers, shops, and motorbike, bicycle, and foot couriers across Kembata Zone, Ethiopia.

## Overview
- **Service Area**: Live across Durame (10+ km delivery radius).
- **Daily Hours**: 7:30 AM – 10:00 PM (EAT).
- **Categories**: Food & Restaurants, Groceries & Staples, Retail & Gifts, and compact Construction Tools & Supplies.
- **Channels**: Web (${origin}), Android app (.apk download on website), and Telegram Bot (@GoDeliveryEtBot).
- **Pricing & Payment**: No subscription plans or membership fees. Customers pay per order via Cash on Delivery after reviewing the exact order total at checkout.
- **Order Limits**: Designed for prepared meals, groceries, retail items, and compact courier-ready hardware items that fit a motorbike, bicycle, or courier bag (up to 20 units per line item).
- **Cancellations & Support**: Orders can be cancelled right from the order tracking screen before a rider is assigned, or by contacting dispatch. Missing or wrong items are handled promptly by our dispatch team before handover is finalized.
- **Languages**: English and Amharic.

## Contact
- **Phones**: 0983058537 / 0986635784
- **Email**: godelivery251@gmail.com
- **Telegram**: @GoDeliveryEtBot / @Godeliveryet
`)
})
let dbReadyPromise: Promise<void> | null = null
let dbReadyDone = false
app.use(async (_req, _res, next) => {
  if (dbReadyPromise && !dbReadyDone) {
    await Promise.race([dbReadyPromise, new Promise((r) => setTimeout(r, 25000))]).catch(() => {})
  }
  next()
})
app.use('/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 150, skip: (req) => req.path === '/admin-status' || req.path === '/session' }))
app.use('/auth/admin-setup', rateLimit({ windowMs: 60 * 60 * 1000, max: 10 }))
app.use('/auth/otp', rateLimit({ windowMs: 60 * 60 * 1000, max: 40 })) // protects Telegram OTP rate while allowing shared mobile CGNAT IPs

/* ---------- helpers ---------- */
const httpErr = (status: number, code: string) => Object.assign(new Error(code), { status })
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req, res).catch(next)
const pid = (req: Request) => {
  const n = Number(req.params.id)
  if (!Number.isInteger(n) || n < 1) throw httpErr(400, 'INVALID_ID')
  return n
}
const normPhone = (s: string) => {
  const t = s.replace(/[\s-]/g, '')
  if (t.startsWith('+251')) return '0' + t.slice(4)
  if (/^251\d{9}$/.test(t)) return '0' + t.slice(3)
  return t
}
const phone = z.string().transform(normPhone).pipe(z.string().regex(/^\+?\d{9,15}$/, 'Enter a valid phone number'))

const APP_VERSION = '1.8.0'
const userRateKey = (req: Request) => {
  const a = authOf(req)
  return a ? `u:${a.id}` : (req.ip || 'anon')
}
let feesCache: { value: { feeBase: number; feeBaseKm: number; feePerKm: number; platformCut: number; autoAccept: number; askDriverFirst: number; surgeActive: number; surgeFee: number }; exp: number } | null = null
const invalidateFeesCache = () => { feesCache = null }
const getFees = async () => {
  const now = Date.now()
  if (feesCache && feesCache.exp > now) return feesCache.value
  const rows = await db.setting.findMany()
  const m: Record<string, number> = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  const value = {
    feeBase: Math.max(MIN_STARTING_FEE, m.feeBase ?? MIN_STARTING_FEE),
    feeBaseKm: m.feeBaseKm ?? 1,
    feePerKm: m.feePerKm ?? 10,
    platformCut: m.platformCut ?? 0,
    autoAccept: m.autoAccept ?? 1,
    askDriverFirst: m.askDriverFirst ?? 1,
    surgeActive: m.surgeActive ? 1 : 0,
    surgeFee: Math.max(0, m.surgeFee ?? 15),
  }
  feesCache = { value, exp: now + 30_000 }
  return value
}

const PAYMENT_CONFIG_KEY = 'payment_config'
let paymentConfigCache: { value: PaymentConfig; exp: number } | null = null
const invalidatePaymentConfigCache = () => { paymentConfigCache = null }
function mergePaymentConfig(raw?: any): PaymentConfig {
  const src = raw && typeof raw === 'object' ? raw : {}
  const srcMethods = src.methods && typeof src.methods === 'object' ? src.methods : {}
  const mergeOne = (k: 'TELEBIRR' | 'CBE' | 'CBE_BIRR') => {
    const def = DEFAULT_PAYMENT_CONFIG.methods[k]
    const cur = srcMethods[k] && typeof srcMethods[k] === 'object' ? srcMethods[k] : {}
    return {
      enabled: typeof cur.enabled === 'boolean' ? cur.enabled : def.enabled,
      label: typeof cur.label === 'string' && cur.label.trim() ? cur.label.trim().slice(0, 60) : def.label,
      accountName: typeof cur.accountName === 'string' && cur.accountName.trim() ? cur.accountName.trim().slice(0, 80) : def.accountName,
      accountNumber: typeof cur.accountNumber === 'string' && cur.accountNumber.trim() ? cur.accountNumber.trim().slice(0, 40) : def.accountNumber,
      note: typeof cur.note === 'string' ? cur.note.trim().slice(0, 140) : def.note,
    }
  }
  return {
    prepaidEnabled: typeof src.prepaidEnabled === 'boolean' ? src.prepaidEnabled : DEFAULT_PAYMENT_CONFIG.prepaidEnabled,
    methods: {
      TELEBIRR: mergeOne('TELEBIRR'),
      CBE: mergeOne('CBE'),
      CBE_BIRR: mergeOne('CBE_BIRR'),
    },
  }
}
async function getPaymentConfig(): Promise<PaymentConfig> {
  const now = Date.now()
  if (paymentConfigCache && paymentConfigCache.exp > now) return paymentConfigCache.value
  let parsed: any = null
  try {
    const row = await db.appConfig.findUnique({ where: { key: PAYMENT_CONFIG_KEY } })
    if (row?.value) parsed = JSON.parse(row.value)
  } catch { /* fallback to default */ }
  const cfg = mergePaymentConfig(parsed)
  paymentConfigCache = { value: cfg, exp: now + 30_000 }
  return cfg
}

const isMerchantPaused = (m: { pausedUntil?: Date | string | null }) =>
  !!m.pausedUntil && new Date(m.pausedUntil).getTime() > Date.now()

async function ensureErrandMerchant() {
  const existing = await db.merchant.findFirst({ where: { vertical: 'Errand' }, include: { zone: true, city: true } })
  if (existing) return existing
  const city = await db.city.findFirst({ where: { live: true }, orderBy: { id: 'asc' } })
    ?? await db.city.findFirst({ orderBy: { id: 'asc' } })
  if (!city) throw httpErr(500, 'CITY_MISSING')
  const zone = await db.zone.findFirst({ where: { cityId: city.id }, orderBy: { id: 'asc' } })
  if (!zone) throw httpErr(500, 'ZONE_MISSING')
  return db.merchant.create({
    data: {
      cityId: city.id,
      zoneId: zone.id,
      name: 'GO Errand · Send Anything',
      vertical: 'Errand',
      lat: city.lat,
      lon: city.lon,
      commissionPct: 0,
      active: false,
      approved: false,
      address: 'Point-to-Point Courier, Durame',
    },
    include: { zone: true, city: true },
  })
}

async function ensureUserReferralCode(userId: number, name: string): Promise<string> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, referralCode: true } })
  if (u?.referralCode) return u.referralCode
  const base = makeReferralCode(name || u?.name || 'GO', userId)
  for (let i = 0; i < 4; i++) {
    const candidate = i === 0 ? base : `${base}${crypto.randomInt(10, 99)}`
    try {
      const updated = await db.user.update({ where: { id: userId }, data: { referralCode: candidate }, select: { referralCode: true } })
      if (updated.referralCode) return updated.referralCode
    } catch { /* retry on rare collision */ }
  }
  return base
}

async function linkReferralCodeToUser(refereeId: number, rawCode: string) {
  const clean = String(rawCode || '').trim().toUpperCase()
  if (!clean) return { ok: false as const, error: 'INVALID_REFERRAL_CODE' }
  const referee = await db.user.findUnique({ where: { id: refereeId }, select: { id: true, referredById: true } })
  if (!referee) return { ok: false as const, error: 'NOT_FOUND' }
  if (referee.referredById) return { ok: false as const, error: 'REFERRAL_ALREADY_APPLIED' }
  const allUsers = await db.user.findMany({ where: { referralCode: { not: null } }, select: { id: true, referralCode: true } })
  const referrer = allUsers.find((u) => String(u.referralCode || '').toUpperCase() === clean)
  if (!referrer || referrer.id === refereeId) return { ok: false as const, error: 'INVALID_REFERRAL_CODE' }
  const deliveredBefore = await db.order.count({ where: { userId: refereeId, status: 'DELIVERED' } })
  if (deliveredBefore > 0) return { ok: false as const, error: 'REFERRAL_BEFORE_FIRST_ORDER_ONLY' }
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: refereeId }, data: { referredById: referrer.id } })
    const existingRef = await tx.referral.findUnique({ where: { refereeId } })
    if (!existingRef) {
      await tx.referral.create({ data: { referrerId: referrer.id, refereeId, status: 'SIGNED_UP' } })
    }
  })
  return { ok: true as const, referrerId: referrer.id }
}

async function refundOrderPointsIfNeeded(tx: any, order: { id: number; userId: number; pointsUsed?: number | null }, kindNote: string) {
  const used = Math.max(0, Math.round(order.pointsUsed ?? 0))
  if (!used) return 0
  const alreadyRefunded = await tx.pointTx.findFirst({ where: { orderId: order.id, kind: 'ORDER_REFUNDED' } })
  if (alreadyRefunded) return 0
  await tx.user.update({ where: { id: order.userId }, data: { points: { increment: used } } })
  await tx.pointTx.create({
    data: { userId: order.userId, delta: used, kind: 'ORDER_REFUNDED', orderId: order.id, note: kindNote },
  })
  return used
}

async function handleOrderDeliveredRewards(orderId: number, customerId: number) {
  const notices: Array<{ userId: number; en: string; am: string; orderId?: number }> = []
  await db.$transaction(async (tx) => {
    const ord = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, refunded: true } })
    if (!ord || ord.refunded) return
    const existingEarn = await tx.pointTx.findFirst({ where: { orderId, kind: 'ORDER_EARNED' } })
    if (!existingEarn) {
      await tx.user.update({ where: { id: customerId }, data: { points: { increment: ORDER_LOYALTY_POINTS } } })
      await tx.pointTx.create({
        data: { userId: customerId, delta: ORDER_LOYALTY_POINTS, kind: 'ORDER_EARNED', orderId, note: `Earned ${ORDER_LOYALTY_POINTS} GO Points for delivered order #${orderId}` },
      })
    }
    const myRef = await tx.referral.findUnique({ where: { refereeId: customerId } })
    if (myRef && myRef.status === 'SIGNED_UP') {
      await tx.referral.update({ where: { id: myRef.id }, data: { status: 'QUALIFIED', qualifiedAt: new Date() } })
    }
    const checkReferrerId = myRef?.referrerId
    if (!checkReferrerId) return
    const qualified = await tx.referral.findMany({
      where: { referrerId: checkReferrerId, status: 'QUALIFIED' },
      orderBy: [{ qualifiedAt: 'asc' }, { id: 'asc' }],
    })
    if (qualified.length < REFERRAL_BATCH_SIZE) return
    const rewardedCount = await tx.referral.count({ where: { referrerId: checkReferrerId, status: 'REWARDED' } })
    let nextBatchNo = Math.floor(rewardedCount / REFERRAL_BATCH_SIZE) + 1
    for (let i = 0; i + REFERRAL_BATCH_SIZE <= qualified.length; i += REFERRAL_BATCH_SIZE) {
      const group = qualified.slice(i, i + REFERRAL_BATCH_SIZE)
      const now = new Date()
      for (const g of group) {
        await tx.referral.update({ where: { id: g.id }, data: { status: 'REWARDED', batchNo: nextBatchNo, rewardedAt: now } })
        await tx.user.update({ where: { id: g.refereeId }, data: { points: { increment: REFEREE_BATCH_POINTS } } })
        await tx.pointTx.create({
          data: { userId: g.refereeId, delta: REFEREE_BATCH_POINTS, kind: 'REFERRAL_FRIEND_BONUS', orderId, note: `Group of ${REFERRAL_BATCH_SIZE} referral milestone completed (+${REFEREE_BATCH_POINTS} GO Points)` },
        })
        notices.push({
          userId: g.refereeId,
          en: `Referral group completed! You received +${REFEREE_BATCH_POINTS} GO Points 🎁`,
          am: `የ5 ጓደኞች ግብዣ ተጠናቋል! +${REFEREE_BATCH_POINTS} GO ነጥቦች አግኝተዋል 🎁`,
        })
      }
      await tx.user.update({ where: { id: checkReferrerId }, data: { points: { increment: REFERRER_BATCH_POINTS } } })
      await tx.pointTx.create({
        data: { userId: checkReferrerId, delta: REFERRER_BATCH_POINTS, kind: 'REFERRAL_HOST_BONUS', orderId, note: `Invited ${REFERRAL_BATCH_SIZE} friends who ordered (+${REFERRER_BATCH_POINTS} GO Points)` },
      })
      notices.push({
        userId: checkReferrerId,
        en: `${REFERRAL_BATCH_SIZE} invited friends ordered! You earned +${REFERRER_BATCH_POINTS} GO Points 🎉`,
        am: `የጋበዟቸው ${REFERRAL_BATCH_SIZE} ጓደኞች ስላዘዙ +${REFERRER_BATCH_POINTS} GO ነጥቦች አግኝተዋል 🎉`,
      })
      nextBatchNo++
    }
  })
  for (const n of notices) {
    pushUser(n.userId, { en: n.en, am: n.am }, n.orderId, { kind: 'referral' }).catch(() => {})
  }
}
let cityZonesCache: { cities: Awaited<ReturnType<typeof db.city.findMany>>; zones: Awaited<ReturnType<typeof db.zone.findMany>>; exp: number } | null = null
const invalidateCityZonesCache = () => { cityZonesCache = null }
const getCitiesAndZones = async () => {
  const now = Date.now()
  if (cityZonesCache && cityZonesCache.exp > now) return cityZonesCache
  const [cities, zones] = await Promise.all([db.city.findMany(), db.zone.findMany()])
  cityZonesCache = { cities, zones, exp: now + 60_000 }
  return cityZonesCache
}
const merchantsCache = new Map<string, { data: any; exp: number }>()
const invalidateMerchantsCache = () => { merchantsCache.clear() }
type LiveDriverPos = { lat: number; lon: number; at: number; persistedAt: number; persistedLat: number; persistedLon: number }
const liveDriverPos = new Map<number, LiveDriverPos>()
const driverIdByUserId = new Map<number, number>()
const activeDriverOrders = new Map<number, { orders: Array<{ id: number; userId: number }>; at: number }>()
const lastAdminLocEmit = new Map<number, number>()
const invalidateDriverOrdersCache = (driverId?: number | null) => {
  if (driverId) activeDriverOrders.delete(driverId)
  else activeDriverOrders.clear()
}
const overlayDriverPos = <T extends { id: number; lat: number; lon: number; lastSeen: Date | null }>(d: T): T => {
  const livePos = liveDriverPos.get(d.id)
  if (!livePos) return d
  const dbTime = d.lastSeen ? new Date(d.lastSeen).getTime() : 0
  if (livePos.at >= dbTime) return { ...d, lat: livePos.lat, lon: livePos.lon, lastSeen: new Date(livePos.at) }
  return d
}
const etaOf = (km: number) => { const a = Math.round(12 + km * 4); return { etaMin: a, etaMax: a + 10 } }
const todayStartEAT = () => { const off = 3 * 3600 * 1000; return Math.floor((Date.now() + off) / 86400000) * 86400000 - off }
const eatDateStr = (ts = Date.now()) => new Date(ts + 3 * 3600 * 1000).toISOString().slice(0, 10)

const MAX_HISTORY_DAYS = 185
function parseRangeQuery(q: any, defaultDays = 180) {
  const eatOffset = 3 * 3600 * 1000
  const todayStr = eatDateStr()
  const rawFrom = typeof q?.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(q.from.trim()) ? q.from.trim() : null
  const rawTo = typeof q?.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(q.to.trim()) ? q.to.trim() : null
  const reqDays = Number(q?.days)
  const days = Number.isFinite(reqDays) && reqDays >= 1 ? Math.min(MAX_HISTORY_DAYS, Math.round(reqDays)) : Math.min(MAX_HISTORY_DAYS, defaultDays)
  const minFromStr = eatDateStr(Date.now() - (MAX_HISTORY_DAYS - 1) * 86400000)
  let fromStr = rawFrom || eatDateStr(Date.now() - (days - 1) * 86400000)
  if (fromStr < minFromStr) fromStr = minFromStr
  let toStr = rawTo || todayStr
  if (toStr > todayStr) toStr = todayStr
  if (toStr < fromStr) toStr = fromStr
  const fromMs = new Date(`${fromStr}T00:00:00.000Z`).getTime() - eatOffset
  const toMs = new Date(`${toStr}T23:59:59.999Z`).getTime() - eatOffset
  const spanDays = Math.max(1, Math.min(MAX_HISTORY_DAYS, Math.round((toMs - fromMs) / 86400000) + 1))
  return { fromMs, toMs, fromStr, toStr, days: rawFrom || rawTo ? spanDays : days, isExplicit: !!(rawFrom || rawTo || q?.days) }
}

const VISITOR_KEY = 'visitor_stats'
const VISITOR_COOKIE = 'gd_vid'
type VisitorDay = { date: string; visits: number; unique: number }
type VisitorEvent = { at: string; mode: 'web' | 'app' }
type VisitorState = {
  totalVisits: number
  totalUnique: number
  webVisits: number
  appVisits: number
  lastVisitAt: string | null
  daily: VisitorDay[]
  recent: VisitorEvent[]
}
let visitorState: VisitorState | null = null
const visitorDailySeen = new Map<string, Set<string>>()
let visitorChain: Promise<any> = Promise.resolve()

async function ensureVisitorState(): Promise<VisitorState> {
  if (visitorState) return visitorState
  try {
    const row = await db.appConfig.findUnique({ where: { key: VISITOR_KEY } })
    if (row?.value) {
      const p = JSON.parse(row.value)
      visitorState = {
        totalVisits: Number(p.totalVisits) || 0,
        totalUnique: Number(p.totalUnique) || 0,
        webVisits: Number(p.webVisits) || 0,
        appVisits: Number(p.appVisits) || 0,
        lastVisitAt: typeof p.lastVisitAt === 'string' ? p.lastVisitAt : null,
        daily: Array.isArray(p.daily) ? p.daily.slice(-MAX_HISTORY_DAYS) : [],
        recent: Array.isArray(p.recent)
          ? p.recent
              .filter((e: any) => e && typeof e.at === 'string' && (e.mode === 'web' || e.mode === 'app'))
              .slice(0, 50)
          : [],
      }
      return visitorState
    }
  } catch { /* fallback to empty state */ }
  visitorState = { totalVisits: 0, totalUnique: 0, webVisits: 0, appVisits: 0, lastVisitAt: null, daily: [], recent: [] }
  return visitorState
}

async function getVisitorSummary(days = 14, fromStr?: string, toStr?: string) {
  const st = await ensureVisitorState()
  const today = eatDateStr()
  const td = st.daily.find((d) => d.date === today)
  const capDays = Math.min(MAX_HISTORY_DAYS, Math.max(1, Math.round(days || 14)))
  const daily = (fromStr && toStr)
    ? st.daily.filter((d) => d.date >= fromStr && d.date <= toStr)
    : st.daily.slice(-capDays)
  return {
    todayUnique: td?.unique ?? 0,
    todayVisits: td?.visits ?? 0,
    totalUnique: st.totalUnique,
    totalVisits: st.totalVisits,
    webVisits: st.webVisits,
    appVisits: st.appVisits,
    lastVisitAt: st.lastVisitAt ?? null,
    rangeUnique: daily.reduce((s, d) => s + (d.unique || 0), 0),
    rangeVisits: daily.reduce((s, d) => s + (d.visits || 0), 0),
    daily,
    recent: (st.recent || []).slice(0, 50),
  }
}

const SESSION_COOKIE = 'dm_sess'
const SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60
const tokenVersionCache = new Map<number, number>()
const getTokenVersion = (userId: number) => tokenVersionCache.get(userId) ?? 1
async function loadTokenVersions() {
  try {
    const rows = await db.appConfig.findMany()
    for (const r of rows) {
      if (r.key.startsWith('tv:')) {
        const id = Number(r.key.slice(3))
        const ver = Number(r.value)
        if (Number.isInteger(id) && id > 0 && Number.isInteger(ver) && ver >= 1) tokenVersionCache.set(id, ver)
      }
    }
  } catch { /* ignore on startup */ }
}
async function bumpTokenVersion(userId: number) {
  const next = getTokenVersion(userId) + 1
  tokenVersionCache.set(userId, next)
  await db.appConfig.upsert({
    where: { key: `tv:${userId}` },
    update: { value: String(next) },
    create: { key: `tv:${userId}`, value: String(next) },
  }).catch(() => {})
  return next
}
function parseCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    if (part.slice(0, idx).trim() === name) {
      try { return decodeURIComponent(part.slice(idx + 1).trim()) } catch { return part.slice(idx + 1).trim() }
    }
  }
  return undefined
}
function setSessionCookie(req: Request, res: Response, token: string) {
  const https = isHttpsReq(req)
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SEC}`,
    https ? 'SameSite=None' : 'SameSite=Lax',
    ...(https ? ['Secure', 'Partitioned'] : []),
  ]
  res.append('Set-Cookie', parts.join('; '))
}
function clearSessionCookie(req: Request, res: Response) {
  const https = isHttpsReq(req)
  const parts = [
    `${SESSION_COOKIE}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
    https ? 'SameSite=None' : 'SameSite=Lax',
    ...(https ? ['Secure', 'Partitioned'] : []),
  ]
  res.append('Set-Cookie', parts.join('; '))
}
function setVisitorCookie(req: Request, res: Response, vid: string) {
  const https = isHttpsReq(req)
  const parts = [
    `${VISITOR_COOKIE}=${encodeURIComponent(vid)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${365 * 86400}`,
    https ? 'SameSite=None' : 'SameSite=Lax',
    ...(https ? ['Secure', 'Partitioned'] : []),
  ]
  res.append('Set-Cookie', parts.join('; '))
}
app.post('/visit', rateLimit({ windowMs: 60 * 1000, max: 30 }), wrap(async (req, res) => {
  const mode = req.body?.mode === 'app' ? 'app' : 'web'
  const rawVid = parseCookie(req.headers.cookie, VISITOR_COOKIE)
  const hasValid = !!rawVid && /^[a-f0-9]{16,32}$/i.test(rawVid)
  const vid = hasValid ? rawVid! : crypto.randomBytes(12).toString('hex')
  if (!hasValid) setVisitorCookie(req, res, vid)
  const result = await (visitorChain = visitorChain.then(async () => {
    const st = await ensureVisitorState()
    const today = eatDateStr()
    for (const k of [...visitorDailySeen.keys()]) {
      if (k !== today) visitorDailySeen.delete(k)
    }
    let set = visitorDailySeen.get(today)
    if (!set) {
      set = new Set<string>()
      visitorDailySeen.set(today, set)
    }
    const isNewToday = !set.has(vid)
    if (isNewToday && set.size < 50_000) set.add(vid)
    const visitedAt = new Date().toISOString()
    st.totalVisits++
    if (!hasValid) st.totalUnique++
    const visitMode: 'app' | 'web' = mode === 'app' ? 'app' : 'web'
    if (visitMode === 'app') st.appVisits++
    else st.webVisits++
    st.lastVisitAt = visitedAt
    st.recent = [{ at: visitedAt, mode: visitMode }, ...(st.recent || [])].slice(0, 50)
    let day = st.daily.find((d) => d.date === today)
    if (!day) {
      day = { date: today, visits: 0, unique: 0 }
      st.daily.push(day)
      if (st.daily.length > MAX_HISTORY_DAYS) st.daily = st.daily.slice(-MAX_HISTORY_DAYS)
    }
    day.visits++
    if (isNewToday) day.unique++
    await db.appConfig.upsert({
      where: { key: VISITOR_KEY },
      update: { value: JSON.stringify(st) },
      create: { key: VISITOR_KEY, value: JSON.stringify(st) },
    }).catch(() => {})
    return { todayUnique: day.unique, todayVisits: day.visits, totalUnique: st.totalUnique, totalVisits: st.totalVisits, lastVisitAt: st.lastVisitAt }
  }))
  res.json({ ok: true, ...result })
}))

const extractToken = (req: Request): { token?: string; viaCookie: boolean } => {
  const h = req.headers.authorization
  if (h?.startsWith('Bearer ')) return { token: h.slice(7), viaCookie: false }
  const c = parseCookie(req.headers.cookie, SESSION_COOKIE)
  if (c) return { token: c, viaCookie: true }
  return { viaCookie: false }
}
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
app.use((req, res, next) => {
  if (!MUTATING_METHODS.has(req.method) || req.path === '/telegram/webhook') return next()
  const { viaCookie } = extractToken(req)
  if (!viaCookie) return next()
  const origin = req.headers.origin
  const host = req.headers['x-forwarded-host'] || req.headers.host
  const sameOrigin = !!origin && !!host && (origin === `https://${host}` || origin === `http://${host}`)
  const hasAjaxHdr = req.headers['x-requested-with'] === 'fetch'
  if (!sameOrigin && !hasAjaxHdr) return res.status(403).json({ error: 'CSRF_BLOCKED' })
  return next()
})

type Auth = { id: number; role: Role; tv?: number }
const sign = (u: { id: number; role: Role }) =>
  jwt.sign({ id: u.id, role: u.role, tv: getTokenVersion(u.id) }, JWT_SECRET, { expiresIn: '7d' })
const authOf = (req: Request): Auth | null => {
  const { token } = extractToken(req) // never read tokens from the web address (it ends up in logs)
  if (!token) return null
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as Auth
    if (!decoded || typeof decoded.id !== 'number') return null
    if (typeof decoded.tv !== 'number' || decoded.tv !== getTokenVersion(decoded.id)) return null
    return decoded
  } catch { return null }
}
const need = (role?: Role) => (req: Request, res: Response, next: NextFunction) => {
  const a = authOf(req)
  if (!a) return res.status(401).json({ error: 'LOGIN_REQUIRED' })
  if (role && a.role !== role) return res.status(403).json({ error: 'FORBIDDEN' })
  ;(req as any).auth = a
  next()
}
const me = (req: Request) => (req as any).auth as Auth

/* ---------- real-time (SSE) ---------- */
type Client = { res: Response; userId: number; role: Role }
const clients = new Set<Client>()
const cleanVapid = (v?: string) => cleanEnv(v)?.replace(/\s+/g, '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const envVapidPub = cleanVapid(process.env.VAPID_PUBLIC_KEY)
const envVapidPriv = cleanVapid(process.env.VAPID_PRIVATE_KEY)
const runtimeVapid = (!envVapidPub || !envVapidPriv) ? webpush.generateVAPIDKeys() : null
const VAPID_PUB = envVapidPub || runtimeVapid!.publicKey
const VAPID_PRIV = envVapidPriv || runtimeVapid!.privateKey
const rawVapidSub = cleanEnv(process.env.VAPID_SUBJECT) || 'mailto:adikafx1@gmail.com'
const VAPID_SUBJECT = /^(mailto:|https?:\/\/)/i.test(rawVapidSub) ? rawVapidSub : (rawVapidSub.includes('@') ? `mailto:${rawVapidSub}` : 'mailto:adikafx1@gmail.com')
let PUSH_ON = !!(VAPID_PUB && VAPID_PRIV)
let lastPushError: string | null = null
function verifyVapidPair(pub: string, priv: string): string | null {
  try {
    const pubBuf = Buffer.from(pub, 'base64url')
    const privBuf = Buffer.from(priv, 'base64url')
    if (pubBuf.length !== 65 || pubBuf[0] !== 4 || privBuf.length !== 32) return 'VAPID_KEY_FORMAT_INVALID'
    const ecdh = crypto.createECDH('prime256v1')
    ecdh.setPrivateKey(privBuf)
    if (ecdh.getPublicKey('base64url') !== pub) return 'VAPID_KEYPAIR_MISMATCH'
    return null
  } catch {
    return 'VAPID_KEY_FORMAT_INVALID'
  }
}
if (PUSH_ON) {
  const pairErr = verifyVapidPair(VAPID_PUB, VAPID_PRIV)
  if (pairErr) {
    PUSH_ON = false
    lastPushError = pairErr
    log('warn', 'vapid_invalid', { err: pairErr })
  } else {
    try {
      webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUB, VAPID_PRIV)
    } catch (e: any) {
      PUSH_ON = false
      lastPushError = String(e?.message || e)
      log('warn', 'vapid_invalid', { err: lastPushError })
    }
  }
}
const BOT_TOKEN = cleanToken(process.env.TELEGRAM_BOT_TOKEN)
let BOT_NAME = cleanEnv(process.env.TELEGRAM_BOT_USERNAME)?.replace(/^@/, '') || undefined
const OTP_DAILY_LIMIT = Number(process.env.OTP_DAILY_LIMIT || process.env.SMS_DAILY_LIMIT) || 200
const STATUS_MSG: Record<string, { en: string; am: string }> = {
  CONFIRMED: { en: 'Order confirmed ✅', am: 'ትዕዛዝ ተረጋግጧል ✅' },
  PREPARING: { en: 'The restaurant is preparing your order 👨‍🍳', am: 'ምግብ ቤቱ ትዕዛዝዎን እያዘጋጀ ነው 👨‍🍳' },
  ASSIGNED: { en: 'A rider is heading to the restaurant 🛵', am: 'ሹፌር ወደ ምግብ ቤቱ እየሄደ ነው 🛵' },
  ON_THE_WAY: { en: 'Your order is on its way 📍', am: 'ትዕዛዝዎ በመንገድ ላይ ነው 📍' },
  DELIVERED: { en: 'Delivered! Enjoy 🎉', am: 'ደርሷል! መልካም ምግብ 🎉' },
  CANCELLED: { en: 'Your order was cancelled', am: 'ትዕዛዝዎ ተሰርዟል' },
}
const pushUser = async (
  userId: number,
  msg: { en: string; am: string },
  orderId?: number,
  opts?: { sendTelegram?: boolean | 'ifBotOrder'; deliveryNote?: string | null; kind?: string; offerId?: number; url?: string; tag?: string }
) => {
  db.notice.create({ data: { userId, en: msg.en, am: msg.am, orderId: orderId ?? null } }).catch(() => {}) // the in-app notification centre
  if (TG_ON && opts?.sendTelegram) {
    ;(async () => {
      try {
        if (opts.sendTelegram === 'ifBotOrder') {
          let note = opts.deliveryNote
          if (note === undefined && orderId) {
            const ord = await db.order.findUnique({ where: { id: orderId }, select: { deliveryNote: true } })
            note = ord?.deliveryNote ?? null
          }
          if (!String(note || '').startsWith('[Telegram Bot]')) return
        }
        const u = await db.user.findUnique({ where: { id: userId }, select: { phone: true } })
        if (!u) return
        const link = await db.telegramLink.findUnique({ where: { phone: u.phone } })
        if (!link?.chatId || link.chatId.startsWith('web:')) return
        const tag = orderId ? ` (#${orderId})` : ''
        await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: link.chatId, text: `🛵 GO DELIVERY${tag}\n${msg.en}\n${msg.am}` }),
        })
      } catch { /* never fail caller on Telegram push error */ }
    })()
  }
  if (!PUSH_ON) return { sent: 0, failed: 0, lastError: lastPushError || 'VAPID_NOT_CONFIGURED' }
  const subs = await db.pushSub.findMany({ where: { userId } })
  let sent = 0
  let failed = 0
  let lastError: string | null = null
  const payload = {
    title: 'GO DELIVERY',
    body: '',
    orderId: orderId ?? null,
    offerId: opts?.offerId ?? null,
    kind: opts?.kind ?? 'order',
    url: opts?.url ?? './',
    tag: opts?.tag ?? (orderId ? `go-order-${orderId}` : 'go-order'),
  }
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ ...payload, body: s.lang === 'am' ? msg.am : msg.en })
      )
      sent++
    } catch (e: any) {
      failed++
      const sc = Number(e?.statusCode || 0)
      lastError = `${sc ? `HTTP ${sc}: ` : ''}${String(e?.message || e)}`
      lastPushError = lastError
      log('warn', 'webpush_failed', { userId, statusCode: sc, err: String(e?.message || e) })
      if ([400, 401, 403, 404, 410].includes(sc)) await db.pushSub.delete({ where: { id: s.id } }).catch(() => {})
    }
  }))
  return { sent, failed, lastError }
}
const notifyOrder = (type: string, order: { id: number; userId: number; deliveryNote?: string | null }, extra: object) => {
  const e = extra as { status?: string; reason?: string; by?: string }
  const tgOpt = { sendTelegram: 'ifBotOrder' as const, deliveryNote: order.deliveryNote, kind: type }
  if (type === 'order.created') {
    const msg = e.status === 'PREPARING'
      ? { en: 'Order confirmed & preparing 👨‍🍳', am: 'ትዕዛዝዎ ተቀብሎ እየተዘጋጀ ነው 👨‍🍳' }
      : STATUS_MSG.CONFIRMED
    pushUser(order.userId, msg, order.id, tgOpt).catch(() => {})
  } else if (type === 'order.status' && e.status === 'CANCELLED') {
    if (e.by === 'CUSTOMER') return // the customer did it themselves
    const why = e.reason ? `: ${e.reason}` : ''
    pushUser(order.userId, { en: STATUS_MSG.CANCELLED.en + why, am: STATUS_MSG.CANCELLED.am + why }, order.id, tgOpt).catch(() => {})
  } else if (type === 'order.status' && e.status && STATUS_MSG[e.status]) pushUser(order.userId, STATUS_MSG[e.status], order.id, tgOpt).catch(() => {})
}
const notifyUser = (userId: number, type: string, extra: any = {}) => {
  if (type === 'order.created') pushUser(userId, { en: 'New order received 🍽️', am: 'አዲስ ትዕዛዝ ደርሷል 🍽️' }, extra?.orderId, { kind: type }).catch(() => {})
  else if (type === 'order.assigned') pushUser(userId, { en: 'New delivery assigned 🛵', am: 'አዲስ ማድረስ ተመድቧል 🛵' }, extra?.orderId, { kind: type }).catch(() => {})
  else if (type === 'driver.offer') {
    const wTag = extra?.wave ? `Wave ${extra.wave}` : 'New'
    const prepTxt = extra?.prepMinutes ? ` · Est. prep ${extra.prepMinutes}m` : ''
    pushUser(
      userId,
      {
        en: `${wTag} delivery request (#${extra?.orderId || ''}${prepTxt}) — slide to accept 🛵`,
        am: `አዲስ የማድረስ ጥያቄ (#${extra?.orderId || ''}) — ለመቀበል ያንሸራትቱ 🛵`,
      },
      extra?.orderId,
      { kind: 'driver.offer', offerId: extra?.offerId, tag: extra?.orderId ? `go-offer-${extra.orderId}` : 'go-offer' }
    ).catch(() => {})
  } else if (type === 'order.cancelled') pushUser(userId, { en: 'An order was cancelled ❌', am: 'አንድ ትዕዛዝ ተሰርዟል ❌' }, extra?.orderId, { kind: type }).catch(() => {})
}
const emit = (type: string, order: { id: number; userId: number; deliveryNote?: string | null }, extra: object = {}) => {
  const data = `event: ${type}\ndata: ${JSON.stringify({ orderId: order.id, ...extra })}\n\n`
  clients.forEach((c) => { if (c.role === 'ADMIN' || c.userId === order.userId) c.res.write(data) })
  notifyOrder(type, order, extra)
}
const emitUser = (userId: number, type: string, extra: object = {}) => {
  const data = `event: ${type}\ndata: ${JSON.stringify(extra)}\n\n`
  clients.forEach((c) => { if (c.userId === userId) c.res.write(data) })
  notifyUser(userId, type, extra)
}
const sseUser = (userId: number, type: string, extra: object = {}) => {
  const data = `event: ${type}\ndata: ${JSON.stringify(extra)}\n\n`
  clients.forEach((c) => { if (c.userId === userId) c.res.write(data) })
}
const adminEmit = (type: string, extra: object = {}) => {
  const data = `event: ${type}\ndata: ${JSON.stringify(extra)}\n\n`
  clients.forEach((c) => { if (c.role === 'ADMIN') c.res.write(data) })
}
const driverNotify = async (driverId: number | null, type: string, extra: object = {}) => {
  if (!driverId) return
  const d = await db.driver.findUnique({ where: { id: driverId }, select: { userId: true } })
  if (d?.userId) emitUser(d.userId, type, extra)
}
const tickets = new Map<string, { id: number; role: Role; exp: number }>()
app.post('/events/ticket', need(), (req, res) => {
  const now = Date.now()
  if (tickets.size > 2000) for (const [k, v] of tickets) if (v.exp < now) tickets.delete(k)
  const ticket = crypto.randomBytes(24).toString('base64url')
  tickets.set(ticket, { id: me(req).id, role: me(req).role, exp: now + 60000 })
  res.json({ ticket })
})
app.get('/events', (req, res) => {
  const key = String(req.query.ticket || '')
  const tk = tickets.get(key)
  tickets.delete(key) // one use only
  if (!tk || tk.exp < Date.now()) return res.status(401).json({ error: 'LOGIN_REQUIRED' })
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
  res.flushHeaders()
  const sameUser = [...clients].filter((x) => x.userId === tk.id)
  while (sameUser.length >= 3) {
    const oldest = sameUser.shift()
    if (oldest) {
      clients.delete(oldest)
      try { oldest.res.end() } catch { /* ignore */ }
    }
  }
  const c: Client = { res, userId: tk.id, role: tk.role }
  clients.add(c)
  const ping = setInterval(() => res.write(': ping\n\n'), 25000)
  req.on('close', () => { clearInterval(ping); clients.delete(c) })
})

/* ---------- order helpers ---------- */
// Delivery PINs are generated and viewed ONLY by authorized admins and never exposed in bulk list, customer, driver, or merchant payloads.
const noPin = <T extends { deliveryPin?: string | null; platformCut?: number; paymentProof?: string | null }>(o: T) => {
  const { deliveryPin, platformCut, paymentProof, ...rest } = o
  return { ...rest, hasPaymentProof: !!paymentProof }
}
// Restaurants see customer name/phone and delivery GPS to coordinate prep & delivery, while PINs, payment refs/proofs, and internal cuts remain hidden.
const merchantSafeOrder = <T extends Record<string, any>>(o: T) => {
  const clean: Record<string, any> = { ...noPin(o) }
  delete clean.pickupLat
  delete clean.pickupLon
  delete clean.receiverPhone
  delete clean.paymentRef
  delete clean.pointsUsed
  delete clean.pointsDiscount
  delete clean.paymentVerifiedById
  delete clean.pinGeneratedById
  delete clean.pinGeneratedByName
  return clean
}
const loginFails = new FailCounter(8, 15 * 60 * 1000)
const accountFails = new FailCounter(30, 15 * 60 * 1000)
const pinFails = new FailCounter(MAX_PIN_ATTEMPTS, 30 * 60 * 1000)

const OFFER_TTL_MS = 4 * 60 * 1000
type CancelBy = 'CUSTOMER' | 'MERCHANT' | 'ADMIN'
async function closePendingOffersForOrder(orderId: number, excludeDriverId?: number) {
  const pending = await db.dispatchOffer.findMany({ where: { orderId, status: 'PENDING' }, include: { driver: { select: { userId: true } } } })
  if (!pending.length) return
  await db.dispatchOffer.updateMany({ where: { orderId, status: 'PENDING' }, data: { status: 'EXPIRED' } })
  for (const p of pending) {
    if (p.driverId !== excludeDriverId && p.driver?.userId) sseUser(p.driver.userId, 'driver.offer.closed', { orderId, offerId: p.id })
  }
}
async function cancelOrder(id: number, by: CancelBy, reason: string | null, from: OrderStatus[], extraWhere: object = {}) {
  const pending = await db.dispatchOffer.findMany({ where: { orderId: id, status: 'PENDING' }, include: { driver: { select: { userId: true } } } })
  const o = await db.$transaction(async (tx) => {
    const existing = await tx.order.findFirst({ where: { id, status: { in: from }, ...extraWhere }, select: { id: true, userId: true, pointsUsed: true, deliveryPin: true } })
    if (!existing) return null
    const hadPin = !!existing.deliveryPin
    const u = await tx.order.updateMany({
      where: { id, status: { in: from }, ...extraWhere },
      data: { status: 'CANCELLED', cancelledBy: by, cancelReason: reason, deliveryPin: null, pinAttempts: 0 },
    })
    if (u.count === 0) return null
    await refundOrderPointsIfNeeded(tx, existing, `Refunded points for cancelled order #${id}`)
    if (hadPin) {
      await tx.orderPinHistory.create({
        data: {
          orderId: id,
          action: 'PIN_INVALIDATED',
          actorRole: by,
          channel: 'ORDER_CANCEL',
          note: reason ? `Order cancelled: ${reason}` : `Order cancelled by ${by}`,
        },
      })
    }
    await tx.dispatchOffer.updateMany({ where: { orderId: id, status: 'PENDING' }, data: { status: 'EXPIRED' } })
    const full = await tx.order.findUniqueOrThrow({ where: { id }, include: { merchant: { select: { ownerId: true } } } })
    if (full.driverId) await tx.driver.updateMany({ where: { id: full.driverId, status: 'ON_DELIVERY' }, data: { status: 'AVAILABLE' } })
    return full
  })
  if (!o) return null
  pinFails.reset('order' + id)
  invalidateDriverOrdersCache(o.driverId)
  emit('order.status', o, { status: 'CANCELLED', reason: reason || undefined, by })
  if (o.merchant.ownerId && by !== 'MERCHANT') emitUser(o.merchant.ownerId, 'order.cancelled', { orderId: id })
  for (const p of pending) if (p.driver?.userId) sseUser(p.driver.userId, 'driver.offer.closed', { orderId: id, offerId: p.id })
  await driverNotify(o.driverId, 'order.cancelled', { orderId: id })
  log('info', 'order_cancelled', { order: id, by, reason })
  return o
}

/* ---------- automatic wave dispatch (Wave 1: 5 closest 4m -> Wave 2: next 5 closest 4m -> Wave 3: all close riders competition) ---------- */
let lastOfferExpireCheck = 0
async function expireOldOffers(force: boolean = false) {
  const nowMs = Date.now()
  if (!force && nowMs - lastOfferExpireCheck < 4000) return false
  lastOfferExpireCheck = nowMs
  const now = new Date(nowMs)
  const stale = await db.dispatchOffer.findMany({ where: { status: 'PENDING', expiresAt: { lte: now } }, include: { driver: { select: { userId: true } } } })
  if (!stale.length) return false
  await db.dispatchOffer.updateMany({ where: { status: 'PENDING', expiresAt: { lte: now } }, data: { status: 'EXPIRED' } })
  for (const s of stale) {
    if (s.driver?.userId) sseUser(s.driver.userId, 'driver.offer.closed', { orderId: s.orderId, offerId: s.id })
  }
  return true
}
async function autoDispatch(statuses: OrderStatus[]) {
  const expiredAny = await expireOldOffers(true)
  const cfg = await getFees()
  const queue = await db.order.findMany({
    where: { driverId: null, status: { in: statuses } }, orderBy: { createdAt: 'asc' }, include: { merchant: true },
  })
  const assigned: { orderId: number; driverId: number }[] = []
  const offered: { orderId: number; driverId: number; offerId: number; wave?: number }[] = []
  const skipped: { orderId: number; reason: string }[] = []
  const now = new Date()
  const activePending = cfg.askDriverFirst
    ? await db.dispatchOffer.findMany({ where: { status: 'PENDING', expiresAt: { gt: now } } })
    : []
  const pendingOrderIds = new Set(activePending.map((p) => p.orderId))
  const busyDirectIds = new Set<number>()

  for (const o of queue) {
    const schedAt = (o as any).scheduledFor ? new Date((o as any).scheduledFor).getTime() : 0
    if (schedAt && schedAt - now.getTime() > 35 * 60000) {
      skipped.push({ orderId: o.id, reason: 'SCHEDULED_FOR_LATER' })
      continue
    }
    if (cfg.askDriverFirst && pendingOrderIds.has(o.id)) {
      skipped.push({ orderId: o.id, reason: 'WAITING_DRIVER_RESPONSE' })
      continue
    }
    const freeAll = (await db.driver.findMany({ where: { status: 'AVAILABLE', cityId: o.merchant.cityId } })).map(overlayDriverPos)
    const free = freeAll.filter((d) => !busyDirectIds.has(d.id))
    if (!free.length) { skipped.push({ orderId: o.id, reason: 'NO_FREE_DRIVER' }); continue }

    const pickupLat = (o as any).pickupLat ?? o.merchant.lat
    const pickupLon = (o as any).pickupLon ?? o.merchant.lon

    if (!cfg.askDriverFirst) {
      const best = pickDriver(free, { lat: pickupLat, lon: pickupLon, zoneId: o.zoneId })
      if (!best) { skipped.push({ orderId: o.id, reason: free.some((d) => gpsFresh(d.lastSeen)) ? 'DRIVER_TOO_FAR' : 'GPS_OUT_OF_DATE' }); continue }
      try {
        const u = await assignDriver(o.id, best.id)
        emit('order.status', u, { status: u.status, driverId: u.driverId })
        await driverNotify(u.driverId, 'order.assigned', { orderId: u.id })
        assigned.push({ orderId: o.id, driverId: best.id })
        busyDirectIds.add(best.id)
      } catch { skipped.push({ orderId: o.id, reason: 'ASSIGN_FAILED' }) }
      continue
    }

    const prevOffers = await db.dispatchOffer.findMany({ where: { orderId: o.id } })
    const declinedIds = new Set(prevOffers.filter((p) => p.status === 'DECLINED').map((p) => p.driverId))
    const triedWave1Ids = new Set(prevOffers.filter((p) => Number((p as any).wave ?? 1) === 1).map((p) => p.driverId))
    const expiredRecentIds = new Set(
      prevOffers
        .filter((p) => p.status === 'EXPIRED' && now.getTime() - new Date(p.expiresAt).getTime() < 15000)
        .map((p) => p.driverId),
    )
    const maxWave = prevOffers.reduce((mx, p) => Math.max(mx, Number((p as any).wave ?? 1)), 0)
    const shopPos = { lat: pickupLat, lon: pickupLon }

    let wave = 1
    let candidates: { d: (typeof free)[number]; km: number }[] = []
    if (maxWave === 0) {
      const w1Pool = free.filter((d) => !declinedIds.has(d.id))
      candidates = rankDrivers(w1Pool, shopPos).slice(0, 5)
      wave = 1
    } else if (maxWave === 1) {
      const w2Pool = free.filter((d) => !declinedIds.has(d.id) && !triedWave1Ids.has(d.id))
      const w2Ranked = rankDrivers(w2Pool, shopPos).slice(0, 5)
      if (w2Ranked.length) {
        candidates = w2Ranked
        wave = 2
      } else {
        const w3Pool = free.filter((d) => !declinedIds.has(d.id) && !expiredRecentIds.has(d.id))
        candidates = rankDrivers(w3Pool, shopPos)
        wave = 3
      }
    } else {
      const w3Pool = free.filter((d) => !declinedIds.has(d.id) && !expiredRecentIds.has(d.id))
      candidates = rankDrivers(w3Pool, shopPos)
      wave = 3
    }

    if (!candidates.length) {
      const eligibleLeft = free.filter((d) => !declinedIds.has(d.id))
      if (!eligibleLeft.length) skipped.push({ orderId: o.id, reason: 'DRIVER_DECLINED' })
      else if (expiredRecentIds.size && eligibleLeft.every((d) => expiredRecentIds.has(d.id))) skipped.push({ orderId: o.id, reason: 'WAITING_WAVE_COOLDOWN' })
      else skipped.push({ orderId: o.id, reason: eligibleLeft.some((d) => gpsFresh(d.lastSeen)) ? 'DRIVER_TOO_FAR' : 'GPS_OUT_OF_DATE' })
      continue
    }

    const expiresAt = new Date(now.getTime() + OFFER_TTL_MS)
    let createdCount = 0
    for (const c of candidates) {
      try {
        const offer = await db.dispatchOffer.create({
          data: { orderId: o.id, driverId: c.d.id, status: 'PENDING', wave, expiresAt },
        })
        createdCount++
        offered.push({ orderId: o.id, driverId: c.d.id, offerId: offer.id, wave })
        await driverNotify(c.d.id, 'driver.offer', {
          offerId: offer.id,
          orderId: o.id,
          wave,
          expiresAt,
          prepMinutes: (o as any).prepMinutes ?? null,
        })
        log('info', 'driver_offer_sent', { order: o.id, driver: c.d.id, offer: offer.id, wave })
      } catch { /* skip single driver failure */ }
    }
    if (createdCount > 0) {
      pendingOrderIds.add(o.id)
      adminEmit('order.status', { orderId: o.id })
      sseUser(o.userId, 'order.status', { orderId: o.id })
      if (wave >= 3 && maxWave < 3) {
        tellAdmins({
          en: `All ${createdCount} riders notified for Order #${o.id} (Wave 3 competition)`,
          am: `ለትዕዛዝ #${o.id} ሁሉም ${createdCount} ሹፌሮች ተጋብዘዋል`,
        }, o.id)
      }
    } else {
      skipped.push({ orderId: o.id, reason: 'OFFER_FAILED' })
    }
  }
  if (expiredAny && !offered.length) adminEmit('order.status', {})
  return { assigned, offered, skipped, waiting: skipped.length }
}
let dispatchTimer: NodeJS.Timeout | null = null
let dispatchUntil = 0
let dispatching = false
const runDispatchTick = async () => {
  if (dispatching) return null
  dispatching = true
  try {
    const r = await autoDispatch(['PREPARING'])
    const activeOffers = await db.dispatchOffer.count({ where: { status: 'PENDING' } })
    if ((!r.waiting && !r.offered.length && !activeOffers) || Date.now() > dispatchUntil) {
      if (dispatchTimer) { clearInterval(dispatchTimer); dispatchTimer = null }
    }
    return r
  } catch (e) {
    log('error', 'auto_dispatch', { err: String(e) })
    return null
  } finally {
    dispatching = false
  }
}
// Called when an order needs a rider or a rider responds/becomes free: checks right away, then every 5 s for up to 20 minutes.
const scheduleDispatch = () => {
  dispatchUntil = Date.now() + 20 * 60000
  if (!dispatchTimer) {
    dispatchTimer = setInterval(() => { void runDispatchTick() }, 5000)
    dispatchTimer.unref?.()
  }
  const initialTick = setTimeout(() => { void runDispatchTick() }, 50)
  initialTick.unref?.()
}
const scheduleDispatchNow = async () => {
  dispatchUntil = Date.now() + 20 * 60000
  if (!dispatchTimer) {
    dispatchTimer = setInterval(() => { void runDispatchTick() }, 5000)
    dispatchTimer.unref?.()
  }
  if (dispatching) {
    const retry = setTimeout(() => { void runDispatchTick() }, 40)
    retry.unref?.()
    return null
  }
  return runDispatchTick()
}

/* ---------- auth ---------- */
app.get('/auth/admin-status', wrap(async (_req, res) => {
  const envPw = cleanEnv(process.env.ADMIN_INIT_PASSWORD)
  const adminUser = await db.user.findUnique({ where: { phone: ADMIN_PHONE }, select: { id: true, passwordHash: true, role: true } })
  const needsSetup = !envPw && !!adminUser && adminUser.role === 'ADMIN' && !adminUser.passwordHash
  res.json({ phone: ADMIN_PHONE, needsSetup, envManaged: !!envPw })
}))
app.get('/auth/session', wrap(async (req, res) => {
  const a = authOf(req)
  if (!a) return res.json({ authenticated: false })
  const u = await db.user.findUnique({ where: { id: a.id }, select: { id: true, name: true, role: true, points: true, referralCode: true } })
  if (!u) {
    clearSessionCookie(req, res)
    return res.json({ authenticated: false })
  }
  const refCode = u.referralCode || await ensureUserReferralCode(u.id, u.name)
  const city = await db.city.findFirst({ where: { name: 'Durame' }, select: { id: true, name: true, brand: true } })
  res.json({ authenticated: true, user: { id: u.id, name: u.name, role: u.role, points: u.points ?? 0, referralCode: refCode }, city: city || { id: 1, name: 'Durame', brand: 'GO DELIVERY' } })
}))
app.post('/auth/logout', wrap(async (req, res) => {
  const all = req.body && (req.body as any).all === true
  const a = all ? authOf(req) : null
  if (a) await bumpTokenVersion(a.id)
  clearSessionCookie(req, res)
  res.json({ ok: true })
}))
app.post('/auth/admin-setup', wrap(async (req, res) => {
  if (cleanEnv(process.env.ADMIN_INIT_PASSWORD)) return res.status(409).json({ error: 'ADMIN_ALREADY_CLAIMED' })
  const b = z.object({ password: z.string().min(6).max(100) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const hash = await bcrypt.hash(b.data.password, 10)
  const claimed = await db.user.updateMany({ where: { phone: ADMIN_PHONE, role: 'ADMIN', passwordHash: '' }, data: { passwordHash: hash } })
  if (claimed.count === 0) return res.status(409).json({ error: 'ADMIN_ALREADY_CLAIMED' })
  const u = await db.user.findUniqueOrThrow({ where: { phone: ADMIN_PHONE } })
  log('info', 'admin_password_claimed', { admin: u.id })
  const token = sign(u)
  setSessionCookie(req, res, token)
  res.json({ token, user: { id: u.id, name: u.name, role: u.role } })
}))
app.post('/auth/change-password', need(), wrap(async (req, res) => {
  const b = z.object({ currentPassword: z.string().min(1).max(100), newPassword: z.string().min(6).max(100) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const u = await db.user.findUnique({ where: { id: me(req).id } })
  if (!u || !u.passwordHash || !(await bcrypt.compare(b.data.currentPassword, u.passwordHash))) {
    return res.status(401).json({ error: 'BAD_CREDENTIALS' })
  }
  await db.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(b.data.newPassword, 10) } })
  await bumpTokenVersion(u.id)
  const token = sign(u)
  setSessionCookie(req, res, token)
  res.json({ ok: true })
}))
app.post('/auth/signup', wrap(async (req, res) => {
  const b = z.object({
    name: z.string().trim().min(2).max(60),
    phone,
    password: z.string().min(6).max(100),
    code: z.string().regex(/^\d{6}$/).optional(),
    requestId: z.number().int().optional(),
    referralCode: z.string().trim().max(30).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID', details: b.error.flatten() })
  if (await db.user.findUnique({ where: { phone: b.data.phone } })) return res.status(409).json({ error: 'PHONE_TAKEN' })
  if (isOtpOn() && !(await verifyOtp(b.data.phone, 'signup', b.data.requestId, b.data.code))) return res.status(400).json({ error: 'BAD_CODE' })
  const rawRef = (b.data.referralCode || '').trim().toUpperCase()
  let referrerId: number | null = null
  if (rawRef) {
    const allRefUsers = await db.user.findMany({ where: { referralCode: { not: null } }, select: { id: true, referralCode: true } })
    const foundRef = allRefUsers.find((r) => String(r.referralCode || '').toUpperCase() === rawRef)
    if (!foundRef) return res.status(400).json({ error: 'INVALID_REFERRAL_CODE' })
    referrerId = foundRef.id
  }
  const u = await db.user.create({
    data: {
      name: b.data.name,
      phone: b.data.phone,
      passwordHash: await bcrypt.hash(b.data.password, 10),
      referredById: referrerId,
    },
  })
  const ownRefCode = await ensureUserReferralCode(u.id, u.name)
  if (referrerId) {
    await db.referral.create({ data: { referrerId, refereeId: u.id, status: 'SIGNED_UP' } }).catch(() => {})
  }
  void notifyNewCustomerRegistration({ id: u.id, name: u.name, phone: u.phone, source: 'Website / App' }).catch(() => {})
  const token = sign(u)
  setSessionCookie(req, res, token)
  res.status(201).json({ token, user: { id: u.id, name: u.name, role: u.role, points: 0, referralCode: ownRefCode } })
}))
app.post('/auth/login', wrap(async (req, res) => {
  const b = z.object({ phone, password: z.string() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const ipKey = `${req.ip || 'anon'}:${b.data.phone}`
  if (loginFails.blocked(ipKey) || accountFails.blocked(b.data.phone)) return res.status(429).json({ error: 'TOO_MANY' })
  const u = await db.user.findUnique({ where: { phone: b.data.phone } })
  if (u && u.role === 'ADMIN' && !u.passwordHash) return res.status(409).json({ error: 'ADMIN_SETUP_REQUIRED' })
  if (!u || !u.passwordHash || !(await bcrypt.compare(b.data.password, u.passwordHash))) {
    loginFails.fail(ipKey)
    accountFails.fail(b.data.phone)
    if (b.data.phone === ADMIN_PHONE && loginFails.blocked(ipKey)) {
      log('warn', 'admin_login_bruteforce_blocked', { ip: req.ip })
      void notifyAdminTelegram(`⚠️ Multiple failed admin login attempts blocked from IP ${req.ip || 'unknown'}.`).catch(() => {})
    }
    return res.status(401).json({ error: 'BAD_CREDENTIALS' })
  }
  loginFails.reset(ipKey)
  const token = sign(u)
  setSessionCookie(req, res, token)
  res.json({ token, user: { id: u.id, name: u.name, role: u.role } })
}))

/* ---------- location: which city is the customer in? ---------- */
app.get('/cities/resolve', wrap(async (req, res) => {
  const q = z.object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) }).safeParse(req.query)
  if (!q.success) return res.status(400).json({ error: 'INVALID' })
  const { cities, zones } = await getCitiesAndZones()
  let best: (typeof cities)[number] | null = null
  let bd = Infinity
  for (const c of cities) {
    const d = haversineKm(q.data.lat, q.data.lon, c.lat, c.lon)
    if (d < bd) { bd = d; best = c }
  }
  const radiusFor = (cityId: number) => {
    const zs = zones.filter((z) => z.cityId === cityId)
    return Math.max(DURAME_ORDER_RADIUS_KM, ...zs.map((z) => z.maxRadiusKm))
  }
  if (best && bd <= radiusFor(best.id)) {
    const orderRadiusKm = radiusFor(best.id)
    return res.json({
      status: best.live ? 'LIVE' : 'COMING_SOON',
      canOrder: best.live,
      observeOnly: !best.live,
      distanceKm: bd,
      orderRadiusKm,
      city: { id: best.id, name: best.name, brand: best.brand },
    })
  }
  if (isInEthiopia(q.data.lat, q.data.lon)) {
    const liveCity = cities.find((c) => c.live) ?? best
    if (liveCity) {
      const orderRadiusKm = radiusFor(liveCity.id)
      const distanceKm = haversineKm(q.data.lat, q.data.lon, liveCity.lat, liveCity.lon)
      return res.json({
        status: 'OBSERVE',
        canOrder: false,
        observeOnly: true,
        distanceKm,
        orderRadiusKm,
        city: { id: liveCity.id, name: liveCity.name, brand: liveCity.brand },
      })
    }
  }
  res.json({ status: 'NOT_AVAILABLE', canOrder: false, observeOnly: false, orderRadiusKm: DURAME_ORDER_RADIUS_KM })
}))

/* ---------- payment methods & referral endpoints ---------- */
app.get('/payment/config', wrap(async (_req, res) => {
  const cfg = await getPaymentConfig()
  res.json({
    prepaidEnabled: cfg.prepaidEnabled,
    methods: {
      TELEBIRR: cfg.prepaidEnabled && cfg.methods.TELEBIRR.enabled ? cfg.methods.TELEBIRR : { enabled: false, label: cfg.methods.TELEBIRR.label },
      CBE: cfg.prepaidEnabled && cfg.methods.CBE.enabled ? cfg.methods.CBE : { enabled: false, label: cfg.methods.CBE.label },
      CBE_BIRR: cfg.prepaidEnabled && cfg.methods.CBE_BIRR.enabled ? cfg.methods.CBE_BIRR : { enabled: false, label: cfg.methods.CBE_BIRR.label },
    },
  })
}))

app.get('/referrals/me', need(), wrap(async (req, res) => {
  const u = await db.user.findUniqueOrThrow({ where: { id: me(req).id }, select: { id: true, name: true, points: true, referralCode: true, referredById: true } })
  const code = u.referralCode || await ensureUserReferralCode(u.id, u.name)
  const [referrals, txs, deliveredCount] = await Promise.all([
    db.referral.findMany({
      where: { referrerId: u.id },
      orderBy: { id: 'desc' },
      take: 100,
      include: { referee: { select: { name: true, createdAt: true } } },
    }),
    db.pointTx.findMany({ where: { userId: u.id }, orderBy: { id: 'desc' }, take: 30 }),
    db.order.count({ where: { userId: u.id, status: 'DELIVERED' } }),
  ])
  const qualifiedPending = referrals.filter((r) => r.status === 'QUALIFIED').length
  const rewardedTotal = referrals.filter((r) => r.status === 'REWARDED').length
  res.json({
    referralCode: code,
    points: u.points ?? 0,
    canApplyCode: !u.referredById && deliveredCount === 0,
    referredByApplied: !!u.referredById,
    batchProgress: qualifiedPending % REFERRAL_BATCH_SIZE,
    batchSize: REFERRAL_BATCH_SIZE,
    completedBatches: Math.floor(rewardedTotal / REFERRAL_BATCH_SIZE),
    rules: {
      batchSize: REFERRAL_BATCH_SIZE,
      referrerPoints: REFERRER_BATCH_POINTS,
      friendPoints: REFEREE_BATCH_POINTS,
      orderBonus: ORDER_LOYALTY_POINTS,
    },
    referrals: referrals.map((r) => ({
      id: r.id,
      name: r.referee?.name || 'Friend',
      status: r.status,
      batchNo: r.batchNo ?? null,
      at: r.rewardedAt ?? r.qualifiedAt ?? r.createdAt,
    })),
    transactions: txs.map((t) => ({ id: t.id, delta: t.delta, kind: t.kind, orderId: t.orderId, note: t.note, at: t.createdAt })),
  })
}))

app.post('/referrals/apply', need(), wrap(async (req, res) => {
  const b = z.object({ code: z.string().trim().min(3).max(30) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const out = await linkReferralCodeToUser(me(req).id, b.data.code)
  if (!out.ok) return res.status(400).json({ error: out.error })
  res.json({ ok: true })
}))

/* ---------- customer ---------- */
app.get('/merchants', wrap(async (req, res) => {
  const q = z.object({
    cityId: z.coerce.number().int().min(1).max(10000),
    vertical: z.enum(['Food', 'Grocery', 'Construction Material', 'Local Retail']).optional(),
  }).safeParse(req.query)
  if (!q.success) return res.status(400).json({ error: 'INVALID' })
  const isAuthed = !!authOf(req)
  const cacheKey = `${q.data.cityId}:${q.data.vertical || ''}:${isAuthed ? '1' : '0'}`
  const hit = merchantsCache.get(cacheKey)
  const nowMs = Date.now()
  if (hit && hit.exp > nowMs) {
    // Re-evaluate dynamic paused flag so expiry is exact without waiting for cache TTL
    return res.json(hit.data.map((m: any) => ({ ...m, isPaused: isMerchantPaused(m) })))
  }
  const ms = await db.merchant.findMany({
    where: { cityId: q.data.cityId, active: true, approved: true, ...(q.data.vertical ? { vertical: q.data.vertical } : { vertical: { not: 'Errand' } }) },
    include: { items: { where: { available: true, approved: true }, orderBy: { id: 'asc' } }, zone: true },
  })
  const rs = ms.length
    ? await db.review.groupBy({ by: ['merchantId'], where: { merchantId: { in: ms.map((m) => m.id) } }, _avg: { shopStars: true }, _count: { _all: true } })
    : []
  const rm = new Map(rs.map((r) => [r.merchantId, { avg: avgStars(r._avg.shopStars), count: r._count._all }]))
  const data = ms.map((m) => {
    const { commissionPct: _c, ownerId: _oid, zone, items, lat, lon, ...mRest } = m as any
    const safeZone = isAuthed || !zone ? zone : (({ baseFee: _bf, ...zRest }) => zRest)(zone)
    const parsedItems = (items || []).map((it: any) => {
      const options = parseMenuOptions(it.optionsJson)
      const { optionsJson: _oj, ...itClean } = it
      return isAuthed ? { ...itClean, options } : (({ priceEtb: _p, ...pubRest }) => ({ ...pubRest, options: options.map((o) => ({ name: o.name })) }))(itClean)
    })
    return {
      ...mRest,
      isPaused: isMerchantPaused(m),
      ...(isAuthed ? { lat, lon } : {}),
      zone: safeZone,
      items: parsedItems,
      rating: rm.get(m.id) ?? { avg: null, count: 0 },
    }
  })
  if (merchantsCache.size >= 100) merchantsCache.clear()
  merchantsCache.set(cacheKey, { data, exp: nowMs + 30_000 })
  res.json(data)
}))

function parseScheduleInput(raw?: string | null): Date | null {
  if (!raw) return null
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) throw httpErr(400, 'INVALID_SCHEDULE_TIME')
  const diffMs = d.getTime() - Date.now()
  if (diffMs < 40 * 60000 || diffMs > 7 * 86400 * 1000) throw httpErr(400, 'SCHEDULE_OUT_OF_RANGE')
  return d
}

async function resolveCheckoutPayment(
  method: PaymentMethodCode,
  paymentRef: string | undefined,
  paymentProof: string | undefined,
  totalAfterPoints: number
) {
  if (totalAfterPoints <= 0) {
    return { paymentMethod: method, paymentStatus: 'PAID', paymentRef: paymentRef?.trim() || 'GO_POINTS', paymentProof: null }
  }
  if (method === 'CASH') {
    return { paymentMethod: 'CASH', paymentStatus: 'UNPAID', paymentRef: null, paymentProof: null }
  }
  const pCfg = await getPaymentConfig()
  const mCfg = pCfg.methods[method]
  if (!pCfg.prepaidEnabled || !mCfg?.enabled) {
    throw httpErr(400, 'PAYMENT_METHOD_DISABLED')
  }
  const cleanRef = String(paymentRef || '').trim().slice(0, 80)
  const cleanProof = paymentProof ? sanitizeImageDataUrl(paymentProof) : null
  if (paymentProof && !cleanProof) {
    throw httpErr(400, 'INVALID_PAYMENT_PROOF')
  }
  if (cleanRef.length < 3 && !cleanProof) {
    throw httpErr(400, 'PAYMENT_PROOF_OR_REF_REQUIRED')
  }
  return {
    paymentMethod: method,
    paymentStatus: 'PENDING_VERIFY',
    paymentRef: cleanRef || null,
    paymentProof: cleanProof,
  }
}

const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000
const idempotencyStore = new Map<string, { exp: number; status: 'pending' | 'done'; statusCode?: number; body?: unknown }>()

function pruneIdempotencyStore(now = Date.now()) {
  if (idempotencyStore.size < 200) return
  for (const [k, v] of idempotencyStore) {
    if (v.exp <= now) idempotencyStore.delete(k)
  }
}

function getIdempotencyKey(req: Request, bodyKey?: string): string | null {
  const raw = (typeof bodyKey === 'string' && bodyKey.trim()) || (typeof req.headers['x-idempotency-key'] === 'string' && req.headers['x-idempotency-key'].trim()) || ''
  if (!raw) return null
  if (raw.length < 8 || raw.length > 80 || !/^[A-Za-z0-9_.:-]+$/.test(raw)) return null
  return raw
}

app.post('/orders', rateLimit({ windowMs: 60 * 60 * 1000, max: 20, keyGenerator: userRateKey, validate: false }), need(), wrap(async (req, res) => {
  const b = z.object({
    merchantId: z.number().int(),
    items: z.array(z.object({
      menuItemId: z.number().int(),
      qty: z.number().int().min(1).max(20),
      options: z.array(z.string().trim().min(1).max(50)).max(8).optional(),
    })).min(1).max(30),
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
    tip: z.number().int().min(0).max(500).default(0),
    deliveryNote: z.string().trim().max(200).optional(),
    scheduledFor: z.string().trim().max(40).optional().nullable(),
    paymentMethod: z.enum(['CASH', 'TELEBIRR', 'CBE', 'CBE_BIRR']).default('CASH'),
    paymentRef: z.string().trim().max(80).optional(),
    paymentProof: z.string().max(460000).optional(),
    usePointsMode: z.enum(['NONE', 'FREE_DELIVERY', 'FULL_DISCOUNT']).default('NONE'),
    idempotencyKey: z.string().trim().min(8).max(80).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID', details: b.error.flatten() })
  const uid = me(req).id
  const idemRawKey = getIdempotencyKey(req, b.data.idempotencyKey)
  const idemCacheKey = idemRawKey ? `${uid}:orders:${idemRawKey}` : null
  if (idemCacheKey) {
    pruneIdempotencyStore()
    const cur = idempotencyStore.get(idemCacheKey)
    if (cur && cur.exp > Date.now()) {
      if (cur.status === 'pending') return res.status(409).json({ error: 'DUPLICATE_REQUEST' })
      return res.status(cur.statusCode || 200).json(cur.body)
    }
    idempotencyStore.set(idemCacheKey, { exp: Date.now() + IDEMPOTENCY_TTL_MS, status: 'pending' })
  }
  const clearIdem = () => { if (idemCacheKey) idempotencyStore.delete(idemCacheKey) }
  try {
    const schedDate = parseScheduleInput(b.data.scheduledFor)
    const m = await db.merchant.findUnique({ where: { id: b.data.merchantId }, include: { zone: true, city: true, items: true } })
    if (!m || !m.active || !m.approved) { clearIdem(); return res.status(404).json({ error: 'MERCHANT_UNAVAILABLE' }) }
    if (isMerchantPaused(m)) { clearIdem(); return res.status(409).json({ error: 'MERCHANT_PAUSED', pausedUntil: m.pausedUntil }) }
    const maxKm = effectiveRadiusKm(m.zone.maxRadiusKm)
    const distanceKm = haversineKm(m.lat, m.lon, b.data.lat, b.data.lon)
    const cityKm = haversineKm(m.city.lat, m.city.lon, b.data.lat, b.data.lon)
    if (distanceKm > maxKm || cityKm > maxKm) { clearIdem(); return res.status(422).json({ error: 'OUT_OF_ZONE', distanceKm: Math.max(distanceKm, cityKm), maxKm }) }
    const byId = new Map(m.items.map((i) => [i.id, i]))
    const lines: { name: string; qty: number; price: number }[] = []
    for (const i of b.data.items) {
      const mi = byId.get(i.menuItemId)
      if (!mi) { clearIdem(); return res.status(400).json({ error: 'BAD_ITEM', menuItemId: i.menuItemId }) }
      if (!mi.available || !mi.approved) { clearIdem(); return res.status(400).json({ error: 'ITEM_UNAVAILABLE', menuItemId: i.menuItemId }) }
      const allowedOpts = parseMenuOptions((mi as any).optionsJson)
      const chosenOpts: MenuOption[] = []
      const chosenChoiceGroups = new Set<string>()
      if (i.options?.length && allowedOpts.length) {
        const seen = new Set<string>()
        for (const optName of i.options) {
          const hit = allowedOpts.find((o) => o.name.toLowerCase() === optName.toLowerCase())
          if (!hit || seen.has(hit.name)) continue
          if (hit.kind === 'choice') {
            const grp = hit.group || 'Choice'
            if (chosenChoiceGroups.has(grp)) continue
            chosenChoiceGroups.add(grp)
          }
          seen.add(hit.name)
          chosenOpts.push(hit)
        }
      }
      for (const opt of allowedOpts) {
        if (opt.kind === 'choice') {
          const grp = opt.group || 'Choice'
          if (!chosenChoiceGroups.has(grp)) {
            chosenChoiceGroups.add(grp)
            chosenOpts.unshift(opt)
          }
        }
      }
      const extraPrice = chosenOpts.reduce((sum, o) => sum + o.priceEtb, 0)
      const lineName = chosenOpts.length ? `${mi.name} (+${chosenOpts.map((o) => o.name).join(', ')})` : mi.name
      lines.push({ name: lineName, qty: i.qty, price: mi.priceEtb + extraPrice })
    }
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0)
    const fees = await getFees()
    const bd = feeBreakdown(distanceKm, fees, m.zone.baseFee)
    const deliveryFee = bd.fee
    const surgeFee = surgeOf(fees)
    const platformCut = Math.min(fees.platformCut, deliveryFee)
    if ((await db.order.count({ where: { userId: uid, status: { in: OPEN_STATUSES } } })) >= 3) { clearIdem(); return res.status(429).json({ error: 'TOO_MANY_OPEN_ORDERS' }) }

    const userRow = await db.user.findUniqueOrThrow({ where: { id: uid }, select: { points: true } })
    const availablePts = Math.max(0, userRow.points ?? 0)
    let plannedDiscount = 0
    if (b.data.usePointsMode === 'FREE_DELIVERY') plannedDiscount = Math.min(availablePts, deliveryFee)
    else if (b.data.usePointsMode === 'FULL_DISCOUNT') plannedDiscount = Math.min(availablePts, subtotal + deliveryFee)
    const totalAfterPoints = Math.max(0, subtotal + deliveryFee + b.data.tip - plannedDiscount)

    const payInfo = await resolveCheckoutPayment(b.data.paymentMethod, b.data.paymentRef, b.data.paymentProof, totalAfterPoints)
    const initialStatus: OrderStatus = (!schedDate && fees.autoAccept) ? 'PREPARING' : 'CONFIRMED'

    const order = await db.$transaction(async (tx) => {
      let usedPts = 0
      if (plannedDiscount > 0) {
        const freshU = await tx.user.findUniqueOrThrow({ where: { id: uid }, select: { points: true } })
        usedPts = Math.min(plannedDiscount, Math.max(0, freshU.points ?? 0))
        if (usedPts > 0) {
          await tx.user.update({ where: { id: uid }, data: { points: { decrement: usedPts } } })
        }
      }
      const finalTotal = Math.max(0, subtotal + deliveryFee + b.data.tip - usedPts)
      const created = await tx.order.create({
        data: {
          orderType: 'SHOP',
          deliveryPin: null,
          pinAttempts: 0,
          platformCut,
          surgeFee,
          pointsUsed: usedPts,
          pointsDiscount: usedPts,
          scheduledFor: schedDate,
          paymentMethod: payInfo.paymentMethod,
          paymentStatus: finalTotal === 0 ? 'PAID' : payInfo.paymentStatus,
          paymentRef: payInfo.paymentRef,
          paymentProof: payInfo.paymentProof,
          status: initialStatus,
          userId: uid,
          merchantId: m.id,
          zoneId: m.zoneId,
          subtotal,
          deliveryFee,
          tip: b.data.tip,
          total: finalTotal,
          custLat: b.data.lat,
          custLon: b.data.lon,
          deliveryNote: b.data.deliveryNote || null,
          items: { create: lines },
        },
      })
      if (usedPts > 0) {
        await tx.pointTx.create({
          data: { userId: uid, delta: -usedPts, kind: 'ORDER_REDEEMED', orderId: created.id, note: `Redeemed ${usedPts} GO Points on Order #${created.id}` },
        })
      }
      return created
    })

    const out = noPin(order)
    if (idemCacheKey) {
      idempotencyStore.set(idemCacheKey, { exp: Date.now() + IDEMPOTENCY_TTL_MS, status: 'done', statusCode: 201, body: out })
    }
    emit('order.created', order, { status: order.status })
    if (m.ownerId) emitUser(m.ownerId, 'order.created', { orderId: order.id })
    if (payInfo.paymentStatus === 'PENDING_VERIFY') {
      tellAdmins({ en: `💳 Prepaid order #${order.id} (${payInfo.paymentMethod}, ETB ${order.total}) awaits verification`, am: `💳 የቅድመ ክፍያ ትዕዛዝ #${order.id} (${payInfo.paymentMethod}) ማረጋገጫ ይፈልጋል` }, order.id)
    }
    if (initialStatus === 'PREPARING') scheduleDispatch()
    else tellAdmins({ en: `New ${schedDate ? 'scheduled ' : ''}order #${order.id} from ${m.name}`, am: `አዲስ ትዕዛዝ #${order.id} ከ${m.name}` }, order.id)
    res.status(201).json(out)
  } catch (err) {
    clearIdem()
    throw err
  }
}))

/* ---------- Send Anything Custom Errands ---------- */
app.get('/errand/quote', need(), wrap(async (req, res) => {
  const q = z.object({
    pickupLat: z.coerce.number().min(-90).max(90),
    pickupLon: z.coerce.number().min(-180).max(180),
    dropLat: z.coerce.number().min(-90).max(90),
    dropLon: z.coerce.number().min(-180).max(180),
  }).safeParse(req.query)
  if (!q.success) return res.status(400).json({ error: 'INVALID' })
  const em = await ensureErrandMerchant()
  const maxKm = effectiveRadiusKm(em.zone.maxRadiusKm)
  const pickupCityKm = haversineKm(em.city.lat, em.city.lon, q.data.pickupLat, q.data.pickupLon)
  const dropCityKm = haversineKm(em.city.lat, em.city.lon, q.data.dropLat, q.data.dropLon)
  const distanceKm = haversineKm(q.data.pickupLat, q.data.pickupLon, q.data.dropLat, q.data.dropLon)
  const bd = feeBreakdown(distanceKm, await getFees(), em.zone.baseFee)
  res.json({
    distanceKm,
    ...bd,
    inZone: pickupCityKm <= maxKm && dropCityKm <= maxKm && distanceKm <= maxKm * 2,
    maxKm,
    ...etaOf(distanceKm),
  })
}))

app.post('/errands', rateLimit({ windowMs: 60 * 60 * 1000, max: 20, keyGenerator: userRateKey, validate: false }), need(), wrap(async (req, res) => {
  const b = z.object({
    errandTitle: z.string().trim().min(2).max(80),
    errandDetails: z.string().trim().max(250).optional(),
    pickupAddress: z.string().trim().min(2).max(140),
    pickupLat: z.number().min(-90).max(90),
    pickupLon: z.number().min(-180).max(180),
    dropLat: z.number().min(-90).max(90),
    dropLon: z.number().min(-180).max(180),
    receiverName: z.string().trim().min(2).max(60),
    receiverPhone: phone,
    deliveryNote: z.string().trim().max(200).optional(),
    tip: z.number().int().min(0).max(500).default(0),
    scheduledFor: z.string().trim().max(40).optional().nullable(),
    paymentMethod: z.enum(['CASH', 'TELEBIRR', 'CBE', 'CBE_BIRR']).default('CASH'),
    paymentRef: z.string().trim().max(80).optional(),
    paymentProof: z.string().max(460000).optional(),
    usePointsMode: z.enum(['NONE', 'FREE_DELIVERY', 'FULL_DISCOUNT']).default('NONE'),
    idempotencyKey: z.string().trim().min(8).max(80).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID', details: b.error.flatten() })
  const uid = me(req).id
  const idemRawKey = getIdempotencyKey(req, b.data.idempotencyKey)
  const idemCacheKey = idemRawKey ? `${uid}:errands:${idemRawKey}` : null
  if (idemCacheKey) {
    pruneIdempotencyStore()
    const cur = idempotencyStore.get(idemCacheKey)
    if (cur && cur.exp > Date.now()) {
      if (cur.status === 'pending') return res.status(409).json({ error: 'DUPLICATE_REQUEST' })
      return res.status(cur.statusCode || 200).json(cur.body)
    }
    idempotencyStore.set(idemCacheKey, { exp: Date.now() + IDEMPOTENCY_TTL_MS, status: 'pending' })
  }
  const clearIdem = () => { if (idemCacheKey) idempotencyStore.delete(idemCacheKey) }
  try {
    const schedDate = parseScheduleInput(b.data.scheduledFor)
    const em = await ensureErrandMerchant()
    const maxKm = effectiveRadiusKm(em.zone.maxRadiusKm)
    const pickupCityKm = haversineKm(em.city.lat, em.city.lon, b.data.pickupLat, b.data.pickupLon)
    const dropCityKm = haversineKm(em.city.lat, em.city.lon, b.data.dropLat, b.data.dropLon)
    const distanceKm = haversineKm(b.data.pickupLat, b.data.pickupLon, b.data.dropLat, b.data.dropLon)
    if (pickupCityKm > maxKm || dropCityKm > maxKm) {
      clearIdem()
      return res.status(422).json({ error: 'OUT_OF_ZONE', distanceKm: Math.max(pickupCityKm, dropCityKm), maxKm })
    }
    if ((await db.order.count({ where: { userId: uid, status: { in: OPEN_STATUSES } } })) >= 3) { clearIdem(); return res.status(429).json({ error: 'TOO_MANY_OPEN_ORDERS' }) }

    const fees = await getFees()
    const bd = feeBreakdown(distanceKm, fees, em.zone.baseFee)
    const deliveryFee = bd.fee
    const surgeFee = surgeOf(fees)
    const platformCut = Math.min(fees.platformCut, deliveryFee)
    const userRow = await db.user.findUniqueOrThrow({ where: { id: uid }, select: { points: true } })
    const availablePts = Math.max(0, userRow.points ?? 0)
    const plannedDiscount = b.data.usePointsMode !== 'NONE' ? Math.min(availablePts, deliveryFee) : 0
    const totalAfterPoints = Math.max(0, deliveryFee + b.data.tip - plannedDiscount)
    const payInfo = await resolveCheckoutPayment(b.data.paymentMethod, b.data.paymentRef, b.data.paymentProof, totalAfterPoints)
    const initialStatus: OrderStatus = (!schedDate && fees.autoAccept) ? 'PREPARING' : 'CONFIRMED'

    const order = await db.$transaction(async (tx) => {
      let usedPts = 0
      if (plannedDiscount > 0) {
        const freshU = await tx.user.findUniqueOrThrow({ where: { id: uid }, select: { points: true } })
        usedPts = Math.min(plannedDiscount, Math.max(0, freshU.points ?? 0))
        if (usedPts > 0) await tx.user.update({ where: { id: uid }, data: { points: { decrement: usedPts } } })
      }
      const finalTotal = Math.max(0, deliveryFee + b.data.tip - usedPts)
      const created = await tx.order.create({
        data: {
          orderType: 'ERRAND',
          deliveryPin: null,
          pinAttempts: 0,
          platformCut,
          surgeFee,
          pointsUsed: usedPts,
          pointsDiscount: usedPts,
          scheduledFor: schedDate,
          paymentMethod: payInfo.paymentMethod,
          paymentStatus: finalTotal === 0 ? 'PAID' : payInfo.paymentStatus,
          paymentRef: payInfo.paymentRef,
          paymentProof: payInfo.paymentProof,
          pickupLat: b.data.pickupLat,
          pickupLon: b.data.pickupLon,
          pickupAddress: b.data.pickupAddress,
          errandTitle: b.data.errandTitle,
          errandDetails: b.data.errandDetails || null,
          receiverName: b.data.receiverName,
          receiverPhone: b.data.receiverPhone,
          status: initialStatus,
          userId: uid,
          merchantId: em.id,
          zoneId: em.zoneId,
          subtotal: 0,
          deliveryFee,
          tip: b.data.tip,
          total: finalTotal,
          custLat: b.data.dropLat,
          custLon: b.data.dropLon,
          deliveryNote: b.data.deliveryNote || `Send Anything: ${b.data.errandTitle}`,
          items: { create: [{ name: `📦 ${b.data.errandTitle}`, qty: 1, price: deliveryFee }] },
        },
      })
      if (usedPts > 0) {
        await tx.pointTx.create({
          data: { userId: uid, delta: -usedPts, kind: 'ORDER_REDEEMED', orderId: created.id, note: `Redeemed ${usedPts} GO Points on Errand #${created.id}` },
        })
      }
      return created
    })

    const out = noPin(order)
    if (idemCacheKey) {
      idempotencyStore.set(idemCacheKey, { exp: Date.now() + IDEMPOTENCY_TTL_MS, status: 'done', statusCode: 201, body: out })
    }
    emit('order.created', order, { status: order.status })
    if (payInfo.paymentStatus === 'PENDING_VERIFY') {
      tellAdmins({ en: `💳 Prepaid errand #${order.id} (${payInfo.paymentMethod}) awaits verification`, am: `💳 የቅድመ ክፍያ መላኪያ #${order.id} ማረጋገጫ ይፈልጋል` }, order.id)
    }
    if (initialStatus === 'PREPARING') scheduleDispatch()
    else tellAdmins({ en: `📦 New Send Anything errand #${order.id}: ${b.data.errandTitle}`, am: `📦 አዲስ መላኪያ #${order.id}: ${b.data.errandTitle}` }, order.id)
    res.status(201).json(out)
  } catch (err) {
    clearIdem()
    throw err
  }
}))

const tellAdmins = async (msg: { en: string; am: string }, orderId?: number) => {
  try {
    const a = await db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } })
    await Promise.all(a.map((u) => pushUser(u.id, msg, orderId, { sendTelegram: true })))
  } catch { /* never block an order because of a notification */ }
}
app.get('/orders/mine', need(), wrap(async (req, res) => {
  await expireOldOffers()
  const rng = parseRangeQuery(req.query, 180)
  const where: any = { userId: me(req).id }
  if (rng.isExplicit) where.createdAt = { gte: new Date(rng.fromMs), lte: new Date(rng.toMs) }
  else where.createdAt = { gte: new Date(Date.now() - MAX_HISTORY_DAYS * 86400000) }
  const orders = await db.order.findMany({
    where, orderBy: { createdAt: 'desc' }, take: 250,
    include: { items: true, driver: { select: { name: true, vehicle: true } }, merchant: { select: { name: true, vertical: true } }, review: { select: { shopStars: true, driverStars: true } } },
  })
  const openIds = orders.filter((o) => !o.driverId && o.status === 'PREPARING').map((o) => o.id)
  const pending = openIds.length
    ? await db.dispatchOffer.findMany({ where: { orderId: { in: openIds }, status: 'PENDING', expiresAt: { gt: new Date() } }, include: { driver: { select: { name: true } } } })
    : []
  const pMap = new Map<number, { name: string; expiresAt: Date; count: number }>()
  for (const p of pending) {
    const prev = pMap.get(p.orderId)
    pMap.set(p.orderId, { name: prev?.name || p.driver?.name || '', expiresAt: p.expiresAt, count: (prev?.count ?? 0) + 1 })
  }
  res.json(orders.map((o) => {
    const channel = getOrderChannel(o.deliveryNote)
    const showPin = channel === 'APP' && ['ASSIGNED', 'ON_THE_WAY'].includes(o.status) && !!o.deliveryPin
    const clean: any = { ...noPin(o) }
    delete clean.prepMinutes
    delete clean.prepReadyAt
    return {
      ...clean,
      orderChannel: channel,
      myDeliveryPin: showPin ? o.deliveryPin : null,
      pendingDriver: pMap.get(o.id) ?? null,
    }
  }))
}))

app.get('/orders/:id/payment-proof', need(), wrap(async (req, res) => {
  const o = await db.order.findFirst({
    where: { id: pid(req), userId: me(req).id },
    select: { id: true, paymentMethod: true, paymentStatus: true, paymentRef: true, paymentProof: true },
  })
  if (!o) return res.status(404).json({ error: 'NOT_FOUND' })
  res.json(o)
}))

// A customer can cancel before a rider is assigned (confirmed, or auto-accepted preparing without a driver).
app.post('/orders/:id/cancel', need(), wrap(async (req, res) => {
  const id = pid(req)
  const o = await cancelOrder(id, 'CUSTOMER', null, ['CONFIRMED', 'PREPARING'], { userId: me(req).id, driverId: null })
  if (!o) return res.status(409).json({ error: 'CANNOT_CANCEL' })
  res.json(noPin(o))
}))

// Live tracking: only the customer of the order across active statuses; rider info shown once assigned. Never returns the delivery PIN or customer prep countdown.
app.get('/orders/:id/track', need(), wrap(async (req, res) => {
  const o = await db.order.findFirst({
    where: { id: pid(req), userId: me(req).id },
    include: { driver: { select: { id: true, name: true, vehicle: true, lat: true, lon: true, lastSeen: true } }, merchant: { select: { name: true, address: true, lat: true, lon: true } } },
  })
  if (!o) return res.status(404).json({ error: 'NOT_FOUND' })
  const riderActive = o.status === 'ASSIGNED' || o.status === 'ON_THE_WAY'
  const drv = riderActive && o.driver ? overlayDriverPos(o.driver) : null
  const isErrand = (o as any).orderType === 'ERRAND'
  const originMerchant = isErrand
    ? {
      name: (o as any).errandTitle || 'Pickup Point',
      address: (o as any).pickupAddress || 'Durame Pickup',
      lat: (o as any).pickupLat ?? o.merchant.lat,
      lon: (o as any).pickupLon ?? o.merchant.lon,
    }
    : o.merchant
  res.json({
    id: o.id, orderType: (o as any).orderType || 'SHOP', status: o.status, createdAt: o.createdAt, scheduledFor: (o as any).scheduledFor ?? null,
    total: o.total, deliveryFee: o.deliveryFee, paymentMethod: (o as any).paymentMethod || 'CASH', paymentStatus: (o as any).paymentStatus || 'UNPAID',
    pinSmsStatus: o.pinSmsStatus ?? null, merchant: originMerchant, cust: { lat: o.custLat, lon: o.custLon },
    driver: drv ? { name: drv.name, vehicle: drv.vehicle, lat: drv.lat, lon: drv.lon, lastSeen: drv.lastSeen } : null,
  })
}))

// Receipt for a finished order (owner only). Never shows the owner's cut or the PIN.
app.get('/orders/:id/receipt', need(), wrap(async (req, res) => {
  const o = await db.order.findFirst({
    where: { id: pid(req), userId: me(req).id, status: 'DELIVERED' },
    include: { items: true, merchant: { select: { name: true, address: true } }, driver: { select: { name: true } } },
  })
  if (!o) return res.status(404).json({ error: 'NOT_FOUND' })
  const pm = (o as any).paymentMethod || 'CASH'
  res.json({
    orderId: o.id, orderType: (o as any).orderType || 'SHOP', receiptNo: 'GO-' + String(o.id).padStart(6, '0'), at: o.deliveredAt ?? o.createdAt,
    shop: (o as any).orderType === 'ERRAND' ? ((o as any).errandTitle || 'GO Errand') : o.merchant.name,
    shopAddress: (o as any).orderType === 'ERRAND' ? ((o as any).pickupAddress || o.merchant.address) : o.merchant.address,
    rider: o.driver?.name ?? null, items: o.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price })),
    subtotal: o.subtotal, deliveryFee: o.deliveryFee, surgeFee: (o as any).surgeFee ?? 0, tip: o.tip,
    pointsDiscount: (o as any).pointsDiscount ?? 0, total: o.total, payment: pm, paymentStatus: (o as any).paymentStatus ?? 'UNPAID',
    refunded: o.refunded, refundReason: o.refundReason,
  })
}))

// One rating per delivered order: stars for the restaurant, optional stars for the rider, optional comment.
app.post('/orders/:id/review', rateLimit({ windowMs: 60 * 60 * 1000, max: 30, keyGenerator: userRateKey, validate: false }), need(), wrap(async (req, res) => {
  const b = z.object({
    shopStars: z.number().int().min(1).max(5), driverStars: z.number().int().min(1).max(5).optional(), comment: z.string().trim().max(300).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const o = await db.order.findFirst({
    where: { id: pid(req), userId: me(req).id, status: 'DELIVERED' },
    select: {
      id: true,
      merchantId: true,
      driverId: true,
      merchant: { select: { name: true } },
      user: { select: { name: true, phone: true } },
    },
  })
  if (!o) return res.status(404).json({ error: 'NOT_FOUND' })
  try {
    await db.review.create({ data: { orderId: o.id, userId: me(req).id, merchantId: o.merchantId, driverId: o.driverId, shopStars: b.data.shopStars, driverStars: o.driverId ? b.data.driverStars ?? null : null, comment: b.data.comment || null } })
  } catch (e: any) {
    if (e?.code === 'P2002') return res.status(409).json({ error: 'ALREADY_REVIEWED' })
    throw e
  }
  invalidateMerchantsCache()
  log('info', 'review', { order: o.id, shop: b.data.shopStars, driver: b.data.driverStars })
  void notifyOrderReview({
    orderId: o.id,
    merchantName: o.merchant?.name || `Shop #${o.merchantId}`,
    customerName: o.user?.name || 'Customer',
    customerPhone: o.user?.phone || '',
    shopStars: b.data.shopStars,
    driverStars: o.driverId ? b.data.driverStars ?? null : null,
    comment: b.data.comment || null,
  }).catch(() => {})
  res.status(201).json({ ok: true })
}))

// The notification centre: the same messages that were sent as push, kept for 180 days (6 months).
let lastNoticePruneAt = 0
app.get('/notifications', need(), wrap(async (req, res) => {
  const uid = me(req).id
  const now = Date.now()
  if (now - lastNoticePruneAt > 6 * 3600_000) {
    lastNoticePruneAt = now
    db.notice.deleteMany({ where: { createdAt: { lt: new Date(now - 180 * 86400000) } } }).catch(() => {})
  }
  const [items, unread] = await Promise.all([
    db.notice.findMany({ where: { userId: uid }, orderBy: { id: 'desc' }, take: 100 }),
    db.notice.count({ where: { userId: uid, read: false } }),
  ])
  res.json({ unread, items: items.map((n) => ({ id: n.id, en: n.en, am: n.am, orderId: n.orderId, read: n.read, at: n.createdAt })) })
}))
app.post('/notifications/read', need(), wrap(async (req, res) => {
  await db.notice.updateMany({ where: { userId: me(req).id, read: false }, data: { read: true } })
  res.json({ ok: true })
}))

/* ---------- admin ---------- */
const admin = need('ADMIN')
const include = { items: true, user: { select: { name: true, phone: true } }, merchant: { select: { name: true, vertical: true } }, driver: { select: { name: true } }, zone: { select: { name: true } } }

app.get('/admin/orders', admin, wrap(async (req, res) => {
  await expireOldOffers()
  const s = z.nativeEnum(OrderStatus).optional().safeParse(req.query.status)
  if (!s.success) return res.status(400).json({ error: 'INVALID' })
  const rng = parseRangeQuery(req.query, 180)
  const where: any = s.data ? { status: s.data } : {}
  if (rng.isExplicit) where.createdAt = { gte: new Date(rng.fromMs), lte: new Date(rng.toMs) }
  else where.createdAt = { gte: new Date(Date.now() - MAX_HISTORY_DAYS * 86400000) }
  const orders = await db.order.findMany({ where, orderBy: { createdAt: 'desc' }, take: 500, include })
  const pending = await db.dispatchOffer.findMany({ where: { status: 'PENDING', expiresAt: { gt: new Date() } }, include: { driver: { select: { name: true } } } })
  const pMap = new Map<number, { driverId: number; driverName: string; expiresAt: Date; wave: number; count: number; drivers: string[] }>()
  for (const p of pending) {
    const prev = pMap.get(p.orderId)
    const dName = p.driver?.name ?? ''
    if (!prev) {
      pMap.set(p.orderId, { driverId: p.driverId, driverName: dName, expiresAt: p.expiresAt, wave: (p as any).wave ?? 1, count: 1, drivers: dName ? [dName] : [] })
    } else {
      prev.count++
      if (dName) prev.drivers.push(dName)
      prev.driverName = prev.drivers.length > 1 ? `${prev.drivers[0]} +${prev.drivers.length - 1}` : dName
    }
  }
  res.json(orders.map((o) => {
    const p = pMap.get(o.id)
    return {
      ...noPin(o),
      hasPin: !!o.deliveryPin,
      orderChannel: getOrderChannel(o.deliveryNote),
      pendingOffer: p ? { driverId: p.driverId, driverName: p.driverName, expiresAt: p.expiresAt, wave: p.wave, count: p.count } : null,
    }
  }))
}))

async function loadAdminPinPayload(id: number) {
  const ord = await db.order.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, phone: true } },
      merchant: { select: { id: true, name: true, vertical: true } },
      driver: { select: { id: true, name: true, vehicle: true } },
      zone: { select: { name: true } },
      items: true,
      pinHistory: { orderBy: { id: 'desc' }, take: 30 },
    },
  })
  if (!ord) throw httpErr(404, 'NOT_FOUND')
  if (!OPEN_STATUSES.includes(ord.status)) {
    const err = httpErr(409, 'ORDER_NOT_ACTIVE') as any
    err.statusText = ord.status
    throw err
  }
  if (!ord.driverId || !ord.driver) {
    throw httpErr(409, 'NO_DRIVER_ASSIGNED')
  }
  const smsStatus: PinSmsStatus | null = ord.pinSmsStatus && PIN_SMS_STATUSES.includes(ord.pinSmsStatus as PinSmsStatus)
    ? (ord.pinSmsStatus as PinSmsStatus)
    : (ord.deliveryPin ? 'PIN_GENERATED' : null)
  return {
    order: {
      id: ord.id,
      status: ord.status,
      total: ord.total,
      subtotal: ord.subtotal,
      deliveryFee: ord.deliveryFee,
      tip: ord.tip,
      createdAt: ord.createdAt,
      merchantName: ord.merchant.name,
      zoneName: ord.zone.name,
      driver: ord.driver,
      items: ord.items,
      deliveryNote: ord.deliveryNote,
    },
    customer: {
      id: ord.user.id,
      name: ord.user.name,
      phone: ord.user.phone,
    },
    hasPin: !!ord.deliveryPin,
    pin: ord.deliveryPin,
    smsMessage: ord.deliveryPin ? buildCustomerPinSms(ord.id, ord.deliveryPin) : null,
    smsStatus,
    pinGeneratedAt: ord.pinGeneratedAt ?? null,
    pinGeneratedById: ord.pinGeneratedById ?? null,
    pinGeneratedByName: ord.pinGeneratedByName ?? null,
    pinAttempts: ord.pinAttempts ?? 0,
    maxPinAttempts: MAX_PIN_ATTEMPTS,
    pinLocked: (ord.pinAttempts ?? 0) >= MAX_PIN_ATTEMPTS || pinFails.blocked('order' + ord.id),
    history: ord.pinHistory || [],
  }
}

app.get('/admin/orders/:id/pin', admin, wrap(async (req, res) => {
  res.json(await loadAdminPinPayload(pid(req)))
}))

app.post('/admin/orders/:id/pin/generate', admin, wrap(async (req, res) => {
  const b = z.object({
    regenerate: z.boolean().optional(),
    authorizeRegenerate: z.boolean().optional(),
    channel: z.enum(['ADMIN_WEB', 'TELEGRAM_BOT']).optional(),
  }).safeParse(req.body ?? {})
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const cur = await loadAdminPinPayload(id)
  const isRegen = cur.hasPin
  if (isRegen && !(b.data.regenerate === true && b.data.authorizeRegenerate === true)) {
    return res.status(409).json({
      error: 'PIN_ALREADY_EXISTS',
      smsStatus: cur.smsStatus,
      pinGeneratedAt: cur.pinGeneratedAt,
      pinGeneratedByName: cur.pinGeneratedByName,
    })
  }
  const adminUser = await db.user.findUnique({ where: { id: me(req).id }, select: { id: true, name: true } })
  const actorId = adminUser?.id ?? me(req).id
  const actorName = adminUser?.name ?? 'Admin'
  const newPin = makePin()
  const now = new Date()
  await db.$transaction(async (tx) => {
    await tx.order.update({
      where: { id },
      data: {
        deliveryPin: newPin,
        pinSmsStatus: 'PIN_GENERATED',
        pinGeneratedAt: now,
        pinGeneratedById: actorId,
        pinGeneratedByName: actorName,
        pinAttempts: 0,
      },
    })
    await tx.orderPinHistory.create({
      data: {
        orderId: id,
        action: isRegen ? 'PIN_REGENERATED' : 'PIN_GENERATED',
        actorId,
        actorRole: 'ADMIN',
        actorName,
        channel: b.data.channel || 'ADMIN_WEB',
        note: isRegen ? 'Admin explicitly authorized PIN regeneration' : 'Delivery PIN generated manually by admin',
      },
    })
  })
  pinFails.reset('order' + id)
  adminEmit('order.status', { orderId: id })
  log('info', isRegen ? 'admin_pin_regenerated' : 'admin_pin_generated', { admin: actorId, order: id })
  res.status(isRegen ? 200 : 201).json(await loadAdminPinPayload(id))
}))

app.patch('/admin/orders/:id/pin/sms-status', admin, wrap(async (req, res) => {
  const b = z.object({
    status: z.enum(['PIN_GENERATED', 'SMS_PENDING', 'SMS_SENT', 'CUSTOMER_CONFIRMED']),
    channel: z.enum(['ADMIN_WEB', 'TELEGRAM_BOT']).optional(),
    note: z.string().trim().max(120).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const cur = await loadAdminPinPayload(id)
  if (!cur.hasPin) return res.status(409).json({ error: 'PIN_NOT_GENERATED' })
  const adminUser = await db.user.findUnique({ where: { id: me(req).id }, select: { id: true, name: true } })
  const actorId = adminUser?.id ?? me(req).id
  const actorName = adminUser?.name ?? 'Admin'
  await db.$transaction(async (tx) => {
    await tx.order.update({ where: { id }, data: { pinSmsStatus: b.data.status } })
    await tx.orderPinHistory.create({
      data: {
        orderId: id,
        action: `SMS_${b.data.status}`,
        actorId,
        actorRole: 'ADMIN',
        actorName,
        channel: b.data.channel || 'ADMIN_WEB',
        note: b.data.note || `Manual SMS status marked ${b.data.status}`,
      },
    })
  })
  adminEmit('order.status', { orderId: id })
  log('info', 'admin_pin_sms_status', { admin: actorId, order: id, status: b.data.status })
  res.json(await loadAdminPinPayload(id))
}))

app.post('/admin/orders/:id/pin/resend-log', admin, wrap(async (req, res) => {
  const b = z.object({ channel: z.enum(['ADMIN_WEB', 'TELEGRAM_BOT']).optional() }).safeParse(req.body ?? {})
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const cur = await loadAdminPinPayload(id)
  if (!cur.hasPin) return res.status(409).json({ error: 'PIN_NOT_GENERATED' })
  const adminUser = await db.user.findUnique({ where: { id: me(req).id }, select: { id: true, name: true } })
  await db.orderPinHistory.create({
    data: {
      orderId: id,
      action: 'SMS_RESEND_PREPARED',
      actorId: adminUser?.id ?? me(req).id,
      actorRole: 'ADMIN',
      actorName: adminUser?.name ?? 'Admin',
      channel: b.data.channel || 'ADMIN_WEB',
      note: 'Admin prepared resend SMS with existing active PIN',
    },
  })
  res.json(await loadAdminPinPayload(id))
}))

app.patch('/admin/orders/:id/status', admin, wrap(async (req, res) => {
  const b = z.object({
    status: z.nativeEnum(OrderStatus),
    reason: z.string().trim().max(120).optional(),
    prepMinutes: z.number().int().min(1).max(180).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const cur = await db.order.findUnique({ where: { id } })
  if (!cur) return res.status(404).json({ error: 'NOT_FOUND' })
  if (b.data.status === 'DELIVERED') return res.status(403).json({ error: 'DRIVER_ONLY' }) // only the rider can finish a delivery, with the customer's PIN
  if (!adminCanMove(cur.status, b.data.status)) return res.status(409).json({ error: 'INVALID_TRANSITION' })
  log('info', 'admin_status', { admin: me(req).id, order: id, from: cur.status, to: b.data.status, prepMinutes: b.data.prepMinutes })
  if (b.data.status === 'CANCELLED') {
    const c = await cancelOrder(id, 'ADMIN', b.data.reason || null, [cur.status])
    if (!c) return res.status(409).json({ error: 'WRONG_STATE' })
    return res.json(noPin(c))
  }
  const needsDriver: OrderStatus[] = ['ASSIGNED', 'ON_THE_WAY', 'DELIVERED']
  if (needsDriver.includes(b.data.status) && !cur.driverId) return res.status(409).json({ error: 'ASSIGN_DRIVER_FIRST' })
  const prepData = b.data.status === 'PREPARING' && b.data.prepMinutes
    ? { prepMinutes: b.data.prepMinutes, prepReadyAt: new Date(Date.now() + b.data.prepMinutes * 60000) }
    : {}
  const o = await db.$transaction(async (tx) => {
    const r = await tx.order.updateMany({ where: { id, status: cur.status }, data: { status: b.data.status, ...prepData, ...(b.data.status === 'DELIVERED' ? { deliveredAt: new Date() } : {}) } })
    if (r.count === 0) return null
    const u = await tx.order.findUniqueOrThrow({ where: { id } })
    if (u.driverId) {
      if (b.data.status === 'DELIVERED') await tx.driver.updateMany({ where: { id: u.driverId, status: 'ON_DELIVERY' }, data: { status: 'AVAILABLE' } })
      else await tx.driver.update({ where: { id: u.driverId }, data: { status: 'ON_DELIVERY' } })
    }
    return u
  })
  if (!o) return res.status(409).json({ error: 'WRONG_STATE' })
  invalidateDriverOrdersCache(o.driverId)
  emit('order.status', o, { status: o.status })
  if (o.status === 'PREPARING' || o.status === 'DELIVERED') await scheduleDispatchNow()
  res.json(noPin(o))
}))

app.get('/admin/payment-config', admin, wrap(async (_req, res) => {
  res.json(await getPaymentConfig())
}))

app.patch('/admin/payment-config', admin, wrap(async (req, res) => {
  const methodPatch = z.object({
    enabled: z.boolean().optional(),
    label: z.string().trim().min(2).max(40).optional(),
    accountName: z.string().trim().min(2).max(80).optional(),
    accountNumber: z.string().trim().min(3).max(40).optional(),
  })
  const b = z.object({
    prepaidEnabled: z.boolean().optional(),
    methods: z.object({
      TELEBIRR: methodPatch.optional(),
      CBE: methodPatch.optional(),
      CBE_BIRR: methodPatch.optional(),
    }).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const cur = await getPaymentConfig()
  const next = mergePaymentConfig({
    prepaidEnabled: b.data.prepaidEnabled ?? cur.prepaidEnabled,
    methods: {
      TELEBIRR: { ...cur.methods.TELEBIRR, ...(b.data.methods?.TELEBIRR || {}) },
      CBE: { ...cur.methods.CBE, ...(b.data.methods?.CBE || {}) },
      CBE_BIRR: { ...cur.methods.CBE_BIRR, ...(b.data.methods?.CBE_BIRR || {}) },
    },
  })
  await db.appConfig.upsert({
    where: { key: PAYMENT_CONFIG_KEY },
    update: { value: JSON.stringify(next) },
    create: { key: PAYMENT_CONFIG_KEY, value: JSON.stringify(next) },
  })
  paymentConfigCache = { value: next, exp: Date.now() + 30_000 }
  log('info', 'admin_payment_config', { admin: me(req).id, prepaidEnabled: next.prepaidEnabled })
  res.json(next)
}))

app.get('/admin/orders/:id/payment-proof', admin, wrap(async (req, res) => {
  const o = await db.order.findUnique({
    where: { id: pid(req) },
    select: {
      id: true,
      orderType: true,
      total: true,
      paymentMethod: true,
      paymentStatus: true,
      paymentRef: true,
      paymentProof: true,
      user: { select: { name: true, phone: true } },
    },
  })
  if (!o) return res.status(404).json({ error: 'NOT_FOUND' })
  res.json(o)
}))

app.patch('/admin/orders/:id/payment', admin, wrap(async (req, res) => {
  const b = z.object({ status: z.enum(['PAID', 'REJECTED', 'PENDING_VERIFY']) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const ord = await db.order.findUnique({ where: { id }, select: { id: true, userId: true, driverId: true, total: true, paymentMethod: true, deliveryNote: true } })
  if (!ord) return res.status(404).json({ error: 'NOT_FOUND' })
  const updated = await db.order.update({
    where: { id },
    data: {
      paymentStatus: b.data.status,
      paymentVerifiedAt: b.data.status === 'PENDING_VERIFY' ? null : new Date(),
      paymentVerifiedById: b.data.status === 'PENDING_VERIFY' ? null : me(req).id,
    },
  })
  invalidateDriverOrdersCache(ord.driverId)
  adminEmit('order.status', { orderId: id })
  sseUser(ord.userId, 'order.status', { orderId: id })
  if (b.data.status === 'PAID') {
    pushUser(ord.userId, {
      en: `Payment verified for Order #${id} (${ord.paymentMethod}) ✅`,
      am: `የትዕዛዝ #${id} ቅድመ ክፍያ ተረጋግጧል ✅`,
    }, id, { sendTelegram: 'ifBotOrder', deliveryNote: ord.deliveryNote }).catch(() => {})
  } else if (b.data.status === 'REJECTED') {
    pushUser(ord.userId, {
      en: `Prepaid screenshot for Order #${id} could not be confirmed. Pay cash ETB ${ord.total} on delivery.`,
      am: `የትዕዛዝ #${id} ቅድመ ክፍያ ስላልተረጋገጠ ETB ${ord.total} በጥሬ ገንዘብ ይክፈሉ።`,
    }, id, { sendTelegram: 'ifBotOrder', deliveryNote: ord.deliveryNote }).catch(() => {})
    if (ord.driverId) {
      await driverNotify(ord.driverId, 'order.assigned', { orderId: id })
    }
  }
  log('info', 'admin_payment_verify', { admin: me(req).id, order: id, paymentStatus: b.data.status })
  res.json(noPin(updated))
}))

async function applyAutoPinOnAssign(orderId: number) {
  const ord = await db.order.findUnique({
    where: { id: orderId },
    select: { id: true, userId: true, deliveryNote: true, deliveryPin: true, user: { select: { phone: true } } },
  })
  if (!ord) return null
  const channel = getOrderChannel(ord.deliveryNote)
  if (channel === 'PHONE' || ord.deliveryPin) return ord.deliveryPin
  const newPin = makePin()
  const now = new Date()
  let pinStatus: PinSmsStatus = 'PIN_GENERATED'
  let telegramSent = false
  if (channel === 'TELEGRAM' && TG_ON && ord.user?.phone) {
    const link = await db.telegramLink.findUnique({ where: { phone: ord.user.phone } })
    if (link?.chatId && !link.chatId.startsWith('web:')) {
      try {
        const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: link.chatId,
            text: `🔐 GO DELIVERY — Handover PIN\n\n${buildCustomerPinSms(ord.id, newPin)}`,
          }),
        })
        if (res.ok) {
          pinStatus = 'SMS_SENT'
          telegramSent = true
        }
      } catch { /* fallback cleanly to PIN_GENERATED */ }
    }
  }
  await db.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: ord.id },
      data: {
        deliveryPin: newPin,
        pinSmsStatus: pinStatus,
        pinGeneratedAt: now,
        pinGeneratedById: null,
        pinGeneratedByName: 'System Auto',
        pinAttempts: 0,
      },
    })
    await tx.orderPinHistory.create({
      data: {
        orderId: ord.id,
        action: channel === 'TELEGRAM' ? 'PIN_AUTO_TELEGRAM' : 'PIN_AUTO_APP',
        actorRole: 'SYSTEM',
        actorName: 'System Auto',
        channel: channel === 'TELEGRAM' ? 'TELEGRAM_BOT' : 'CUSTOMER_APP',
        note: channel === 'TELEGRAM'
          ? (telegramSent ? 'Auto-generated PIN on driver assignment and sent via Telegram Bot' : 'Auto-generated PIN on driver assignment for Telegram order')
          : 'Auto-generated PIN on driver assignment for Customer Orders view',
      },
    })
  })
  pinFails.reset('order' + ord.id)
  if (channel === 'APP') sseUser(ord.userId, 'order.pin', { orderId: ord.id })
  adminEmit('order.status', { orderId: ord.id })
  return newPin
}

async function assignDriver(orderId: number, driverId: number) {
  const o = await db.$transaction(async (tx) => {
    const ord = await tx.order.updateMany({
      where: { id: orderId, driverId: null, status: { in: ['CONFIRMED', 'PREPARING'] } },
      data: { driverId, status: 'ASSIGNED' },
    })
    if (ord.count === 0) throw httpErr(409, 'ORDER_NOT_ASSIGNABLE')
    const d = await tx.driver.updateMany({ where: { id: driverId, status: 'AVAILABLE' }, data: { status: 'ON_DELIVERY' } })
    if (d.count === 0) throw httpErr(409, 'DRIVER_UNAVAILABLE')
    return tx.order.findUniqueOrThrow({ where: { id: orderId } })
  })
  invalidateDriverOrdersCache(driverId)
  await closePendingOffersForOrder(orderId, driverId)
  await applyAutoPinOnAssign(orderId).catch(() => {})
  return o
}
app.post('/admin/orders/:id/assign', admin, wrap(async (req, res) => {
  const b = z.object({ driverId: z.number().int() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const o = await assignDriver(pid(req), b.data.driverId)
  emit('order.status', o, { status: o.status, driverId: o.driverId })
  await driverNotify(o.driverId, 'order.assigned', { orderId: o.id })
  log('info', 'admin_assign', { admin: me(req).id, order: o.id, driver: o.driverId })
  res.json(noPin(o))
}))

app.post('/admin/dispatch/auto', admin, wrap(async (_req, res) => {
  const r = await autoDispatch(['CONFIRMED', 'PREPARING'])
  if (r.waiting) scheduleDispatch()
  res.json(r)
}))

app.post('/admin/orders/phone', admin, wrap(async (req, res) => {
  const b = z.object({
    customerName: z.string().trim().min(2).max(60),
    customerPhone: phone,
    merchantId: z.number().int().positive(),
    items: z.array(z.object({ menuItemId: z.number().int().positive(), qty: z.number().int().min(1).max(20) })).min(1).max(30),
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
    addressText: z.string().trim().max(120).optional(),
    deliveryNote: z.string().trim().max(150).optional(),
    tip: z.number().int().min(0).max(500).default(0),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID', details: b.error.flatten() })

  const m = await db.merchant.findUnique({ where: { id: b.data.merchantId }, include: { zone: true, city: true, items: true } })
  if (!m || !m.active || !m.approved) return res.status(404).json({ error: 'MERCHANT_UNAVAILABLE' })

  const maxKm = effectiveRadiusKm(m.zone.maxRadiusKm)
  const distanceKm = haversineKm(m.lat, m.lon, b.data.lat, b.data.lon)
  const cityKm = haversineKm(m.city.lat, m.city.lon, b.data.lat, b.data.lon)
  if (distanceKm > maxKm || cityKm > maxKm) {
    return res.status(422).json({ error: 'OUT_OF_ZONE', distanceKm: Math.max(distanceKm, cityKm), maxKm })
  }

  const byId = new Map(m.items.map((i) => [i.id, i]))
  const lines: { name: string; qty: number; price: number }[] = []
  for (const i of b.data.items) {
    const mi = byId.get(i.menuItemId)
    if (!mi) return res.status(400).json({ error: 'BAD_ITEM', menuItemId: i.menuItemId })
    if (!mi.available || !mi.approved) return res.status(400).json({ error: 'ITEM_UNAVAILABLE', menuItemId: i.menuItemId })
    lines.push({ name: mi.name, qty: i.qty, price: mi.priceEtb })
  }

  let customer = await db.user.findUnique({ where: { phone: b.data.customerPhone } })
  if (!customer) {
    customer = await db.user.create({
      data: {
        name: b.data.customerName,
        phone: b.data.customerPhone,
        passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10),
        role: 'CUSTOMER',
      },
    })
    void notifyNewCustomerRegistration({ id: customer.id, name: customer.name, phone: customer.phone, source: 'Phone Order' }).catch(() => {})
  }

  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0)
  const fees = await getFees()
  const deliveryFee = feeFor(distanceKm, fees, m.zone.baseFee)
  const platformCut = Math.min(fees.platformCut, deliveryFee)
  const initialStatus: OrderStatus = fees.autoAccept ? 'PREPARING' : 'CONFIRMED'
  const noteParts = ['[Phone Call]', b.data.addressText, b.data.deliveryNote].filter(Boolean)

  const order = await db.order.create({
    data: {
      deliveryPin: null,
      pinAttempts: 0,
      platformCut,
      status: initialStatus,
      userId: customer.id,
      merchantId: m.id,
      zoneId: m.zoneId,
      subtotal,
      deliveryFee,
      tip: b.data.tip,
      total: subtotal + deliveryFee + b.data.tip,
      custLat: b.data.lat,
      custLon: b.data.lon,
      deliveryNote: noteParts.join(' · ').slice(0, 200),
      items: { create: lines },
    },
  })

  emit('order.created', order, { status: order.status })
  if (m.ownerId) emitUser(m.ownerId, 'order.created', { orderId: order.id })
  if (fees.autoAccept) scheduleDispatch()
  else tellAdmins({ en: `New phone order #${order.id} from ${m.name}`, am: `አዲስ የስልክ ትዕዛዝ #${order.id} ከ${m.name}` }, order.id)
  log('info', 'admin_phone_order', { admin: me(req).id, order: order.id, merchant: m.id })
  res.status(201).json(noPin(order))
}))

app.post('/admin/orders/:id/refund', admin, wrap(async (req, res) => {
  const b = z.object({ reason: z.string().trim().max(120).optional() }).safeParse(req.body ?? {})
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const o = await db.$transaction(async (tx) => {
    const cur = await tx.order.findUnique({ where: { id }, select: { id: true, userId: true, pointsUsed: true, refunded: true } })
    if (!cur || cur.refunded) return null
    const r = await tx.order.updateMany({ where: { id, refunded: false }, data: { refunded: true, refundedAt: new Date(), refundReason: b.data.reason || null } })
    if (r.count === 0) return null
    await refundOrderPointsIfNeeded(tx, cur, `Refunded points for refunded order #${id}`)
    return tx.order.findUniqueOrThrow({ where: { id } })
  })
  if (!o) return res.status(409).json({ error: 'ALREADY_REFUNDED_OR_MISSING' })
  emit('order.refunded', o)
  pushUser(o.userId, { en: `Order #${o.id} was refunded`, am: `ትዕዛዝ #${o.id} ተመላሽ ተደርጓል` }, o.id, { sendTelegram: 'ifBotOrder', deliveryNote: o.deliveryNote }).catch(() => {})
  log('info', 'admin_refund', { admin: me(req).id, order: id, reason: b.data.reason })
  res.json(noPin(o))
}))

app.get('/admin/drivers', admin, wrap(async (_req, res) => {
  const rows = await db.driver.findMany({ include: { zone: true, user: { select: { phone: true } } }, orderBy: { id: 'asc' } })
  res.json(rows.map(overlayDriverPos))
}))
app.post('/admin/drivers', admin, wrap(async (req, res) => {
  const b = z.object({
    name: z.string().trim().min(2).max(60),
    vehicle: z.string().trim().min(2).max(40),
    zoneId: z.number().int().positive(),
    phone: phone.optional(),
    password: z.string().min(6).max(100).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  if ((b.data.phone && !b.data.password) || (!b.data.phone && b.data.password)) return res.status(400).json({ error: 'INVALID' })
  const zone = await db.zone.findUnique({ where: { id: b.data.zoneId } })
  if (!zone) return res.status(404).json({ error: 'NOT_FOUND' })
  const city = await db.city.findUnique({ where: { id: zone.cityId } })
  if (!city) return res.status(404).json({ error: 'NOT_FOUND' })
  if (b.data.phone && (await db.user.findUnique({ where: { phone: b.data.phone } }))) return res.status(409).json({ error: 'PHONE_TAKEN' })
  const created = await db.$transaction(async (tx) => {
    let userId: number | null = null
    if (b.data.phone && b.data.password) {
      const u = await tx.user.create({ data: { name: b.data.name, phone: b.data.phone, passwordHash: await bcrypt.hash(b.data.password, 10), role: 'DRIVER' } })
      userId = u.id
    }
    return tx.driver.create({
      data: { cityId: city.id, zoneId: zone.id, name: b.data.name, vehicle: b.data.vehicle, status: 'OFFLINE', lat: city.lat, lon: city.lon, userId },
      include: { zone: true, user: { select: { phone: true } } },
    })
  })
  res.status(201).json(created)
}))
app.patch('/admin/drivers/:id', admin, wrap(async (req, res) => {
  const b = z.object({ status: z.nativeEnum(DriverStatus) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  res.json(await db.driver.update({ where: { id: pid(req) }, data: { status: b.data.status } }))
}))
app.patch('/admin/merchants/:id', admin, wrap(async (req, res) => {
  const b = z.object({ active: z.boolean().optional(), commissionPct: z.number().int().min(5).max(10).optional(), zoneId: z.number().int().positive().optional() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const r = await db.merchant.update({ where: { id: pid(req) }, data: b.data })
  invalidateMerchantsCache()
  res.json(r)
}))
app.patch('/admin/zones/:id', admin, wrap(async (req, res) => {
  const b = z.object({ maxRadiusKm: z.number().min(DURAME_ORDER_RADIUS_KM).max(25).optional(), baseFee: z.number().int().min(MIN_STARTING_FEE).max(500).optional() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const r = await db.zone.update({ where: { id: pid(req) }, data: b.data })
  invalidateCityZonesCache()
  invalidateMerchantsCache()
  res.json(r)
}))

app.get('/admin/finance', admin, wrap(async (_req, res) => {
  const orders = await db.order.findMany({
    where: { refunded: false, status: 'DELIVERED' },
    select: {
      orderType: true, subtotal: true, deliveryFee: true, tip: true, platformCut: true,
      paymentMethod: true, paymentStatus: true, pointsDiscount: true,
      merchant: { select: { commissionPct: true } },
    },
  })
  const parts = orders.map((o) => splitOrder(o, (o as any).orderType === 'ERRAND' ? 0 : o.merchant.commissionPct))
  const sum = (f: (x: ReturnType<typeof splitOrder>) => number) => parts.reduce((a, x) => a + f(x), 0)
  res.json({
    orders: orders.length, gmv: sum((x) => x.collected), commission: sum((x) => x.commission), platformCut: sum((x) => x.cut),
    ownerKeeps: sum((x) => x.ownerKeeps), driverEarnings: sum((x) => x.driverKeeps), merchantPayouts: sum((x) => x.shopOwed),
  })
}))

/* ---------- driver app ---------- */
app.use('/driver/location', rateLimit({ windowMs: 60 * 1000, max: 20, keyGenerator: userRateKey, validate: false }))
const driverOnly = need('DRIVER')
const myDriver = async (req: Request) => {
  const uid = me(req).id
  const d = await db.driver.findUnique({ where: { userId: uid }, include: { zone: { select: { name: true } } } })
  if (!d) throw httpErr(403, 'NO_DRIVER_PROFILE')
  driverIdByUserId.set(uid, d.id)
  return overlayDriverPos(d)
}
app.get('/driver/me', driverOnly, wrap(async (req, res) => res.json(await myDriver(req))))
app.get('/driver/orders', driverOnly, wrap(async (req, res) => {
  const d = await myDriver(req)
  if (d.status === 'AVAILABLE') {
    await expireOldOffers()
    const mine = await db.dispatchOffer.count({ where: { driverId: d.id, status: 'PENDING', expiresAt: { gt: new Date() } } })
    if (!mine) await autoDispatch(['PREPARING']).catch(() => {})
  }
  const rows = await db.order.findMany({
    where: { driverId: d.id, status: { in: ['ASSIGNED', 'ON_THE_WAY'] } }, orderBy: { createdAt: 'asc' },
    include: { items: true, merchant: { select: { name: true, lat: true, lon: true } }, user: { select: { name: true, phone: true } } },
  })
  res.json(rows.map((o: any) => {
    const prepaid = isPrepaidOrder(o)
    const collectCash = prepaid ? 0 : Math.max(0, o.subtotal + o.deliveryFee + o.tip - (o.pointsDiscount ?? 0))
    return {
      ...noPin(o),
      prepaid,
      collectCash,
      youKeep: o.deliveryFee - cutOf(o) + o.tip, // what the driver keeps from this order (never the owner's cut itself)
    }
  }))
}))
app.get('/driver/offers', driverOnly, wrap(async (req, res) => {
  const d = await myDriver(req)
  await expireOldOffers()
  if (d.status !== 'AVAILABLE') return res.json([])
  const offers = await db.dispatchOffer.findMany({
    where: { driverId: d.id, status: 'PENDING', expiresAt: { gt: new Date() } },
    orderBy: { id: 'desc' },
    include: {
      order: { include: { items: true, merchant: { select: { name: true, address: true, lat: true, lon: true } }, user: { select: { name: true } } } },
    },
  })
  const orderIds = offers.map((x) => x.orderId)
  const peerCounts = new Map<number, number>()
  if (orderIds.length) {
    const allPending = await db.dispatchOffer.findMany({ where: { orderId: { in: orderIds }, status: 'PENDING', expiresAt: { gt: new Date() } }, select: { orderId: true } })
    for (const p of allPending) peerCounts.set(p.orderId, (peerCounts.get(p.orderId) ?? 0) + 1)
  }
  res.json(offers.filter((x) => x.order && !x.order.driverId && ['CONFIRMED', 'PREPARING'].includes(x.order.status)).map((x) => {
    const o = x.order as any
    const prepaid = isPrepaidOrder(o)
    const collectCash = prepaid ? 0 : Math.max(0, o.subtotal + o.deliveryFee + o.tip - (o.pointsDiscount ?? 0))
    const pLat = o.pickupLat ?? o.merchant.lat
    const pLon = o.pickupLon ?? o.merchant.lon
    return {
      id: x.id,
      orderId: x.orderId,
      wave: (x as any).wave ?? 1,
      competingDrivers: peerCounts.get(x.orderId) ?? 1,
      expiresAt: x.expiresAt,
      prepMinutes: o.prepMinutes ?? null,
      prepReadyAt: o.prepReadyAt ?? null,
      youKeep: o.deliveryFee - cutOf(o) + o.tip,
      prepaid,
      collectCash,
      distanceKm: haversineKm(pLat, pLon, o.custLat, o.custLon),
      order: {
        id: o.id, orderType: o.orderType || 'SHOP', subtotal: o.subtotal, deliveryFee: o.deliveryFee, tip: o.tip, total: o.total,
        paymentMethod: o.paymentMethod || 'CASH', paymentStatus: o.paymentStatus || 'UNPAID', prepaid, collectCash,
        pickupLat: o.pickupLat ?? null, pickupLon: o.pickupLon ?? null, pickupAddress: o.pickupAddress ?? null,
        errandTitle: o.errandTitle ?? null, errandDetails: o.errandDetails ?? null,
        receiverName: o.receiverName ?? null,
        deliveryNote: o.deliveryNote, custLat: o.custLat, custLon: o.custLon,
        prepMinutes: o.prepMinutes ?? null, prepReadyAt: o.prepReadyAt ?? null,
        items: o.items, merchant: o.merchant, user: o.user,
      },
    }
  }))
}))
app.post('/driver/offers/:id/accept', driverOnly, wrap(async (req, res) => {
  const d = await myDriver(req)
  if (d.status !== 'AVAILABLE') return res.status(409).json({ error: 'DRIVER_UNAVAILABLE' })
  const offerId = pid(req)
  const offer = await db.dispatchOffer.findFirst({ where: { id: offerId, driverId: d.id } })
  if (!offer) return res.status(404).json({ error: 'NOT_FOUND' })
  if (offer.status !== 'PENDING' || new Date(offer.expiresAt) <= new Date()) {
    if (offer.status === 'PENDING') await db.dispatchOffer.update({ where: { id: offer.id }, data: { status: 'EXPIRED' } }).catch(() => {})
    return res.status(409).json({ error: 'ORDER_NOT_ASSIGNABLE' })
  }
  const o = await db.$transaction(async (tx) => {
    const accepted = await tx.dispatchOffer.updateMany({ where: { id: offer.id, status: 'PENDING' }, data: { status: 'ACCEPTED' } })
    if (accepted.count === 0) throw httpErr(409, 'ORDER_NOT_ASSIGNABLE')
    const ord = await tx.order.updateMany({
      where: { id: offer.orderId, driverId: null, status: { in: ['CONFIRMED', 'PREPARING'] } },
      data: { driverId: d.id, status: 'ASSIGNED' },
    })
    if (ord.count === 0) throw httpErr(409, 'ORDER_NOT_ASSIGNABLE')
    const dr = await tx.driver.updateMany({ where: { id: d.id, status: 'AVAILABLE' }, data: { status: 'ON_DELIVERY' } })
    if (dr.count === 0) throw httpErr(409, 'DRIVER_UNAVAILABLE')
    return tx.order.findUniqueOrThrow({ where: { id: offer.orderId } })
  })
  invalidateDriverOrdersCache(d.id)
  await closePendingOffersForOrder(offer.orderId, d.id)
  await applyAutoPinOnAssign(o.id).catch(() => {})
  emit('order.status', o, { status: o.status, driverId: o.driverId })
  log('info', 'driver_offer_accepted', { driver: d.id, order: o.id, offer: offer.id })
  res.json(noPin(o))
}))
app.post('/driver/offers/:id/decline', driverOnly, wrap(async (req, res) => {
  const d = await myDriver(req)
  const offerId = pid(req)
  const offer = await db.dispatchOffer.findFirst({ where: { id: offerId, driverId: d.id } })
  if (!offer) return res.status(404).json({ error: 'NOT_FOUND' })
  if (offer.status === 'PENDING') {
    await db.dispatchOffer.update({ where: { id: offer.id }, data: { status: 'DECLINED' } })
    adminEmit('order.status', { orderId: offer.orderId })
    log('info', 'driver_offer_declined', { driver: d.id, order: offer.orderId, offer: offer.id })
    await scheduleDispatchNow()
  }
  res.json({ ok: true })
}))
app.post('/driver/status', driverOnly, wrap(async (req, res) => {
  const b = z.object({ status: z.enum(['AVAILABLE', 'OFFLINE']) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const d = await myDriver(req)
  if (d.status === 'ON_DELIVERY') return res.status(409).json({ error: 'FINISH_DELIVERY_FIRST' })
  const upd = await db.driver.update({ where: { id: d.id }, data: { status: b.data.status } })
  if (b.data.status === 'OFFLINE') {
    await db.dispatchOffer.updateMany({ where: { driverId: d.id, status: 'PENDING' }, data: { status: 'DECLINED' } })
    scheduleDispatch()
  } else if (b.data.status === 'AVAILABLE') {
    await db.dispatchOffer.deleteMany({ where: { driverId: d.id, status: 'EXPIRED' } })
    scheduleDispatch()
  }
  res.json(overlayDriverPos(upd))
}))
app.post('/driver/location', driverOnly, wrap(async (req, res) => {
  const b = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const uid = me(req).id
  let driverId = driverIdByUserId.get(uid)
  if (!driverId) {
    const d = await db.driver.findUnique({ where: { userId: uid }, select: { id: true } })
    if (!d) throw httpErr(403, 'NO_DRIVER_PROFILE')
    driverId = d.id
    driverIdByUserId.set(uid, driverId)
  }
  const now = Date.now()
  const prev = liveDriverPos.get(driverId)
  const movedKm = prev ? haversineKm(prev.persistedLat, prev.persistedLon, b.data.lat, b.data.lon) : Infinity
  const shouldPersist = !prev || now - prev.persistedAt >= 90_000 || (now - prev.persistedAt >= 30_000 && movedKm >= 0.15)
  const nextPos: LiveDriverPos = {
    lat: b.data.lat,
    lon: b.data.lon,
    at: now,
    persistedAt: shouldPersist ? now : prev.persistedAt,
    persistedLat: shouldPersist ? b.data.lat : prev.persistedLat,
    persistedLon: shouldPersist ? b.data.lon : prev.persistedLon,
  }
  liveDriverPos.set(driverId, nextPos)
  if (shouldPersist) {
    await db.driver.update({ where: { id: driverId }, data: { lat: b.data.lat, lon: b.data.lon, lastSeen: new Date(now) } })
  }
  const lastAdm = lastAdminLocEmit.get(driverId) || 0
  if (now - lastAdm >= 30_000) {
    lastAdminLocEmit.set(driverId, now)
    adminEmit('driver.location', { driverId })
  }
  let cachedOrders = activeDriverOrders.get(driverId)
  if (!cachedOrders || now - cachedOrders.at >= 15_000) {
    const rows = await db.order.findMany({ where: { driverId, status: { in: ['ASSIGNED', 'ON_THE_WAY'] } }, select: { id: true, userId: true } })
    cachedOrders = { orders: rows, at: now }
    activeDriverOrders.set(driverId, cachedOrders)
  }
  for (const o of cachedOrders.orders) sseUser(o.userId, 'driver.track', { orderId: o.id, lat: b.data.lat, lon: b.data.lon, at: now })
  res.json({ ok: true })
}))
app.patch('/driver/orders/:id/status', driverOnly, wrap(async (req, res) => {
  const b = z.object({ status: z.enum(['ON_THE_WAY', 'DELIVERED']), pin: z.string().regex(/^\d{4}$/).optional() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const d = await myDriver(req)
  const id = pid(req)
  if (b.data.status === 'DELIVERED') {
    const ord = await db.order.findFirst({ where: { id, driverId: d.id, status: 'ON_THE_WAY' }, select: { id: true, deliveryPin: true, pinAttempts: true } })
    if (!ord) return res.status(409).json({ error: 'WRONG_STATE' })
    if (!ord.deliveryPin) return res.status(409).json({ error: 'PIN_NOT_GENERATED' })
    if (!b.data.pin) return res.status(400).json({ error: 'PIN_REQUIRED' })
    const key = 'order' + id
    const curAttempts = ord.pinAttempts ?? 0
    if (curAttempts >= MAX_PIN_ATTEMPTS || pinFails.blocked(key)) {
      return res.status(429).json({ error: 'TOO_MANY_PIN', remainingAttempts: 0 })
    }
    if (!pinOk(ord.deliveryPin, b.data.pin)) {
      pinFails.fail(key)
      const nextAttempts = curAttempts + 1
      await db.order.update({ where: { id }, data: { pinAttempts: nextAttempts } })
      const lockedNow = nextAttempts >= MAX_PIN_ATTEMPTS || pinFails.blocked(key)
      await db.orderPinHistory.create({
        data: {
          orderId: id,
          action: lockedNow ? 'PIN_LOCKED' : 'VERIFY_FAILED',
          actorId: d.userId ?? me(req).id,
          actorRole: 'DRIVER',
          actorName: d.name,
          channel: 'DRIVER_APP',
          note: lockedNow
            ? `PIN verification locked after ${nextAttempts} failed attempts`
            : `Incorrect PIN attempt (${nextAttempts}/${MAX_PIN_ATTEMPTS})`,
        },
      })
      const remainingAttempts = Math.max(0, MAX_PIN_ATTEMPTS - nextAttempts)
      if (lockedNow) return res.status(429).json({ error: 'TOO_MANY_PIN', remainingAttempts: 0 })
      return res.status(400).json({ error: 'BAD_PIN', remainingAttempts })
    }
    const completed = await db.$transaction(async (tx) => {
      const u = await tx.order.updateMany({
        where: { id, driverId: d.id, status: 'ON_THE_WAY', deliveryPin: ord.deliveryPin },
        data: { status: 'DELIVERED', deliveredAt: new Date(), deliveryPin: null, pinAttempts: 0 },
      })
      if (u.count === 0) return null
      await tx.driver.update({ where: { id: d.id }, data: { status: 'AVAILABLE' } })
      await tx.orderPinHistory.create({
        data: {
          orderId: id,
          action: 'VERIFY_SUCCESS',
          actorId: d.userId ?? me(req).id,
          actorRole: 'DRIVER',
          actorName: d.name,
          channel: 'DRIVER_APP',
          note: 'Delivery PIN verified by driver; order marked DELIVERED and PIN invalidated',
        },
      })
      return tx.order.findUniqueOrThrow({ where: { id } })
    })
    if (!completed) return res.status(409).json({ error: 'WRONG_STATE' })
    pinFails.reset(key)
    invalidateDriverOrdersCache(d.id)
    emit('order.status', completed, { status: completed.status })
    void handleOrderDeliveredRewards(completed.id, completed.userId).catch(() => {})
    scheduleDispatch()
    return res.json(noPin(completed))
  }
  const r = await db.$transaction(async (tx) => {
    const u = await tx.order.updateMany({ where: { id, driverId: d.id, status: 'ASSIGNED' }, data: { status: 'ON_THE_WAY' } })
    if (u.count === 0) return null
    return tx.order.findUniqueOrThrow({ where: { id } })
  })
  if (!r) return res.status(409).json({ error: 'WRONG_STATE' })
  invalidateDriverOrdersCache(d.id)
  emit('order.status', r, { status: r.status })
  res.json(noPin(r))
}))
app.post('/admin/drivers/:id/account', admin, wrap(async (req, res) => {
  const b = z.object({ phone, password: z.string().min(6).max(100) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const d = await db.driver.findUniqueOrThrow({ where: { id } })
  const taken = await db.user.findUnique({ where: { phone: b.data.phone } })
  if (taken && taken.id !== d.userId) return res.status(409).json({ error: 'PHONE_TAKEN' })
  const passwordHash = await bcrypt.hash(b.data.password, 10)
  if (d.userId) {
    await db.user.update({ where: { id: d.userId }, data: { phone: b.data.phone, passwordHash } })
    await bumpTokenVersion(d.userId)
  }
  else {
    const u = await db.user.create({ data: { name: d.name, phone: b.data.phone, passwordHash, role: 'DRIVER' } })
    await db.driver.update({ where: { id }, data: { userId: u.id } })
  }
  res.json({ ok: true })
}))

/* ---------- restaurant app ---------- */
app.use('/merchant/register', rateLimit({ windowMs: 60 * 60 * 1000, max: 10 }))
app.post('/merchant/register', wrap(async (req, res) => {
  const b = z.object({
    cityId: z.number().int(), ownerName: z.string().trim().min(2).max(60), phone, password: z.string().min(6).max(100),
    shopName: z.string().trim().min(2).max(80), vertical: z.enum(['Food', 'Grocery', 'Construction Material', 'Local Retail']),
    address: z.string().trim().min(3).max(200), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID', details: b.error.flatten() })
  const city = await db.city.findUnique({ where: { id: b.data.cityId } })
  if (!city || !city.live) return res.status(409).json({ error: 'CITY_NOT_LIVE' })
  if (await db.user.findUnique({ where: { phone: b.data.phone } })) return res.status(409).json({ error: 'PHONE_TAKEN' })
  const zone = await db.zone.findFirst({ where: { cityId: city.id }, orderBy: { id: 'asc' } })
  if (!zone) return res.status(409).json({ error: 'NO_ZONE' })
  const passwordHash = await bcrypt.hash(b.data.password, 10)
  const created = await db.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { name: b.data.ownerName, phone: b.data.phone, passwordHash, role: 'MERCHANT' } })
    const merchant = await tx.merchant.create({
      data: { cityId: city.id, zoneId: zone.id, name: b.data.shopName, vertical: b.data.vertical, lat: b.data.lat, lon: b.data.lon,
        address: b.data.address, approved: false, ownerId: user.id },
    })
    return { user, merchant }
  })
  const u = created.user
  const m = created.merchant
  adminEmit('merchant.registered', { merchantId: m.id })
  const partnerMsg = `New partner shop application: "${b.data.shopName}" (${b.data.vertical}) at ${b.data.address} · GPS ${b.data.lat.toFixed(4)}, ${b.data.lon.toFixed(4)}`
  void (async () => {
    try {
      const inq = await db.inquiry.create({
        data: { kind: 'Merchant Partnership', name: b.data.ownerName, phone: b.data.phone, message: partnerMsg },
      })
      await notifyInquiryChannels(inq, m.id)
    } catch { /* non-blocking */ }
  })()
  const token = sign(u)
  setSessionCookie(req, res, token)
  res.status(201).json({ token, user: { id: u.id, name: u.name, role: u.role } })
}))

const merchantOnly = need('MERCHANT')
const myShop = async (req: Request) => {
  const m = await db.merchant.findUnique({
    where: { ownerId: me(req).id },
    include: { items: { orderBy: { id: 'asc' } }, zone: { select: { name: true } } },
  })
  if (!m) throw httpErr(403, 'NO_SHOP_PROFILE')
  return {
    ...m,
    isPaused: isMerchantPaused(m),
    items: (m.items || []).map((it: any) => ({ ...it, options: parseMenuOptions(it.optionsJson) })),
  }
}
app.get('/merchant/me', merchantOnly, wrap(async (req, res) => res.json(await myShop(req))))
app.patch('/merchant/me', merchantOnly, wrap(async (req, res) => {
  const b = z.object({
    active: z.boolean().optional(),
    address: z.string().trim().min(3).max(200).optional(),
    pauseMinutes: z.number().int().min(0).max(240).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const m = await myShop(req)
  const data: any = {}
  if (b.data.active !== undefined) data.active = b.data.active
  if (b.data.address !== undefined) data.address = b.data.address
  if (b.data.pauseMinutes !== undefined) {
    data.pausedUntil = b.data.pauseMinutes === 0 ? null : new Date(Date.now() + b.data.pauseMinutes * 60000)
  }
  const r = await db.merchant.update({ where: { id: m.id }, data })
  invalidateMerchantsCache()
  res.json({ ...r, isPaused: isMerchantPaused(r) })
}))
app.post('/merchant/items', merchantOnly, wrap(async (req, res) => {
  const optSchema = z.object({ name: z.string().trim().min(1).max(50), priceEtb: z.number().int().min(0).max(500000) })
  const b = z.object({
    name: z.string().trim().min(1).max(80),
    priceEtb: z.number().int().min(1).max(1000000),
    options: z.array(optSchema).max(12).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const m = await myShop(req)
  if (m.items.length >= 100) return res.status(409).json({ error: 'TOO_MANY_ITEMS' })
  const cleanOpts = (b.data.options || []).map((o) => ({ name: o.name.trim(), priceEtb: o.priceEtb }))
  const it = await db.menuItem.create({
    data: {
      merchantId: m.id,
      name: b.data.name,
      priceEtb: b.data.priceEtb,
      optionsJson: cleanOpts.length ? JSON.stringify(cleanOpts) : null,
      approved: false,
    },
  })
  adminEmit('menu.pending', {})
  res.status(201).json({ ...it, options: cleanOpts })
}))
app.patch('/merchant/items/:id', merchantOnly, wrap(async (req, res) => {
  const optSchema = z.object({
    name: z.string().trim().min(1).max(50),
    priceEtb: z.number().int().min(0).max(500000),
    kind: z.enum(['choice', 'addon']).optional(),
    group: z.string().trim().max(40).optional(),
  })
  const b = z.object({
    name: z.string().trim().min(1).max(80).optional(),
    priceEtb: z.number().int().min(1).max(1000000).optional(),
    available: z.boolean().optional(),
    options: z.array(optSchema).max(12).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const m = await myShop(req)
  const it = await db.menuItem.findFirst({ where: { id: pid(req), merchantId: m.id } })
  if (!it) return res.status(404).json({ error: 'NOT_FOUND' })
  const { available, name, priceEtb, options } = b.data
  const data: any = {}
  if (available !== undefined) data.available = available
  if (options !== undefined) {
    const cleanOpts = options.map((o) => ({
      name: o.name.trim(),
      priceEtb: o.priceEtb,
      ...(o.kind ? { kind: o.kind } : {}),
      ...(o.group ? { group: o.group } : {}),
    }))
    data.optionsJson = cleanOpts.length ? JSON.stringify(cleanOpts) : null
  }
  let pending = false
  if (!it.approved) {
    if (name !== undefined) data.name = name
    if (priceEtb !== undefined) data.priceEtb = priceEtb
  } else {
    if (name !== undefined && name !== it.name) { data.pendingName = name; pending = true }
    if (priceEtb !== undefined && priceEtb !== it.priceEtb) { data.pendingPrice = priceEtb; pending = true }
  }
  await db.menuItem.update({ where: { id: it.id }, data })
  if (available !== undefined || options !== undefined) invalidateMerchantsCache()
  if (pending || !it.approved) adminEmit('menu.pending', {})
  res.json({ ok: true, pending })
}))
app.delete('/merchant/items/:id', merchantOnly, wrap(async (req, res) => {
  const m = await myShop(req)
  const r = await db.menuItem.deleteMany({ where: { id: pid(req), merchantId: m.id } })
  if (r.count === 0) return res.status(404).json({ error: 'NOT_FOUND' })
  invalidateMerchantsCache()
  res.json({ ok: true })
}))
app.get('/merchant/reviews', merchantOnly, wrap(async (req, res) => {
  const m = await myShop(req)
  const [agg, rows] = await Promise.all([
    db.review.aggregate({ where: { merchantId: m.id }, _avg: { shopStars: true }, _count: { _all: true } }),
    db.review.findMany({ where: { merchantId: m.id, comment: { not: null } }, orderBy: { id: 'desc' }, take: 20, select: { shopStars: true, comment: true, createdAt: true } }),
  ])
  res.json({ avg: avgStars(agg._avg.shopStars), count: agg._count._all, recent: rows }) // no customer names are shown to shops
}))
app.get('/merchant/orders', merchantOnly, wrap(async (req, res) => {
  const m = await myShop(req)
  res.json((await db.order.findMany({
    where: { merchantId: m.id, status: { in: ['CONFIRMED', 'PREPARING', 'ASSIGNED', 'ON_THE_WAY'] } }, orderBy: { createdAt: 'asc' },
    include: { items: true, user: { select: { name: true, phone: true } }, driver: { select: { name: true } } },
  })).map(merchantSafeOrder))
}))
app.get('/merchant/orders/history', merchantOnly, wrap(async (req, res) => {
  const m = await myShop(req)
  const rng = parseRangeQuery(req.query, 180)
  const rows = (await db.order.findMany({
    where: { merchantId: m.id, status: { in: ['DELIVERED', 'CANCELLED'] }, createdAt: { gte: new Date(rng.fromMs), lte: new Date(rng.toMs) } },
    orderBy: { id: 'desc' }, take: 300,
    include: { items: true, user: { select: { name: true, phone: true } }, driver: { select: { name: true } } },
  })).map(merchantSafeOrder)
  const t0 = todayStartEAT()
  const doneToday = rows.filter((o: any) => o.status === 'DELIVERED' && !o.refunded && new Date(o.deliveredAt ?? o.createdAt).getTime() >= t0)
  res.json({
    range: { from: rng.fromStr, to: rng.toStr, days: rng.days },
    todayCount: doneToday.length,
    todaySales: doneToday.reduce((s: number, o: any) => s + o.subtotal, 0),
    orders: rows,
  })
}))
app.get('/merchant/settlement', merchantOnly, wrap(async (req, res) => {
  const m = await myShop(req)
  const rng = parseRangeQuery(req.query, 180)
  const [allDone, payouts] = await Promise.all([
    db.order.findMany({
      where: { merchantId: m.id, status: 'DELIVERED', refunded: false },
      orderBy: { id: 'desc' },
      take: 1500,
      select: { id: true, subtotal: true, total: true, createdAt: true, deliveredAt: true },
    }),
    db.payout.findMany({
      where: { kind: 'SHOP_PAYOUT', merchantId: m.id },
      orderBy: { id: 'desc' },
      take: 500,
    }),
  ])
  const calc = (list: typeof allDone) => {
    let sales = 0, commission = 0, owed = 0
    for (const o of list) {
      const sp = splitOrder({ subtotal: o.subtotal, deliveryFee: 0, tip: 0, platformCut: 0 }, m.commissionPct)
      sales += o.subtotal; commission += sp.commission; owed += sp.shopOwed
    }
    return { ordersCount: list.length, sales, commission, owed }
  }
  const life = calc(allDone)
  const paidOut = payouts.reduce((s, p) => s + p.amount, 0)
  const stillOwed = life.owed - paidOut
  const inRangeOrders = allDone.filter((o) => {
    const t = new Date(o.deliveredAt ?? o.createdAt).getTime()
    return t >= rng.fromMs && t <= rng.toMs
  })
  const rangeCalc = calc(inRangeOrders)
  const inRangePayouts = payouts.filter((p) => {
    const t = new Date(p.createdAt).getTime()
    return t >= rng.fromMs && t <= rng.toMs
  })
  res.json({
    shop: { id: m.id, name: m.name, commissionPct: m.commissionPct },
    range: { from: rng.fromStr, to: rng.toStr, days: rng.days },
    totals: {
      ordersCount: life.ordersCount,
      sales: life.sales,
      commission: life.commission,
      owed: life.owed,
      paidOut,
      stillOwed,
    },
    filtered: {
      ordersCount: rangeCalc.ordersCount,
      sales: rangeCalc.sales,
      commission: rangeCalc.commission,
      owed: rangeCalc.owed,
      paidOut: inRangePayouts.reduce((s, p) => s + p.amount, 0),
    },
    records: inRangePayouts.slice(0, 100).map((p) => ({ id: p.id, amount: p.amount, note: p.note, at: p.createdAt })),
    orders: inRangeOrders.slice(0, 150).map((o) => {
      const sp = splitOrder({ subtotal: o.subtotal, deliveryFee: 0, tip: 0, platformCut: 0 }, m.commissionPct)
      return { id: o.id, subtotal: o.subtotal, commission: sp.commission, shopOwed: sp.shopOwed, at: o.deliveredAt ?? o.createdAt }
    }),
  })
}))
app.patch('/merchant/orders/:id/status', merchantOnly, wrap(async (req, res) => {
  const b = z.object({ status: z.enum(['PREPARING', 'CANCELLED']), prepMinutes: z.number().int().min(1).max(180).optional() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const m = await myShop(req)
  const id = pid(req)
  if (b.data.status === 'CANCELLED') {
    const c = await cancelOrder(id, 'MERCHANT', 'Rejected by the restaurant', ['CONFIRMED'], { merchantId: m.id })
    if (!c) return res.status(409).json({ error: 'WRONG_STATE' })
    return res.json(merchantSafeOrder(c))
  }
  const prepData = b.data.prepMinutes
    ? { prepMinutes: b.data.prepMinutes, prepReadyAt: new Date(Date.now() + b.data.prepMinutes * 60000) }
    : {}
  const r = await db.order.updateMany({ where: { id, merchantId: m.id, status: 'CONFIRMED' }, data: { status: b.data.status, ...prepData } })
  if (r.count === 0) return res.status(409).json({ error: 'WRONG_STATE' })
  const o = await db.order.findUniqueOrThrow({ where: { id } })
  emit('order.status', o, { status: o.status })
  await scheduleDispatchNow() // the restaurant accepted: look for a rider now
  res.json(merchantSafeOrder(o))
}))

app.get('/admin/zones', admin, wrap(async (_req, res) => res.json(await db.zone.findMany({ orderBy: { id: 'asc' } }))))
app.get('/admin/merchants', admin, wrap(async (_req, res) => {
  const rows = await db.merchant.findMany({
    where: { vertical: { not: 'Errand' } },
    include: { owner: { select: { phone: true } }, zone: { select: { name: true } }, items: { orderBy: { id: 'asc' } } },
    orderBy: [{ approved: 'asc' }, { id: 'desc' }],
  })
  res.json(rows.map((m: any) => ({ ...m, isPaused: isMerchantPaused(m), items: (m.items || []).map((it: any) => ({ ...it, options: parseMenuOptions(it.optionsJson) })) })))
}))
app.post('/admin/merchants/:id/approve', admin, wrap(async (req, res) => {
  const b = z.object({ approved: z.boolean(), zoneId: z.number().int().optional() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const r = await db.merchant.update({ where: { id: pid(req) }, data: { approved: b.data.approved, ...(b.data.zoneId ? { zoneId: b.data.zoneId } : {}) } })
  invalidateMerchantsCache()
  res.json(r)
}))
app.post('/admin/merchants/:id/account', admin, wrap(async (req, res) => {
  const b = z.object({ phone, password: z.string().min(6).max(100) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const m = await db.merchant.findUniqueOrThrow({ where: { id } })
  const taken = await db.user.findUnique({ where: { phone: b.data.phone } })
  if (taken && taken.id !== m.ownerId) return res.status(409).json({ error: 'PHONE_TAKEN' })
  const passwordHash = await bcrypt.hash(b.data.password, 10)
  if (m.ownerId) {
    await db.user.update({ where: { id: m.ownerId }, data: { phone: b.data.phone, passwordHash } })
    await bumpTokenVersion(m.ownerId)
  }
  else {
    const u = await db.user.create({ data: { name: m.name, phone: b.data.phone, passwordHash, role: 'MERCHANT' } })
    await db.merchant.update({ where: { id }, data: { ownerId: u.id } })
  }
  res.json({ ok: true })
}))

app.patch('/admin/merchants/:id/image', admin, wrap(async (req, res) => {
  const b = z.object({ imageUrl: z.string().max(450000).nullable() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  await db.merchant.findUniqueOrThrow({ where: { id }, select: { id: true } })
  let clean: string | null = null
  if (b.data.imageUrl !== null && b.data.imageUrl.trim() !== '') {
    clean = sanitizeImageDataUrl(b.data.imageUrl)
    if (!clean) return res.status(400).json({ error: 'INVALID_IMAGE' })
  }
  const r = await db.merchant.update({ where: { id }, data: { imageUrl: clean } })
  invalidateMerchantsCache()
  res.json({ id: r.id, imageUrl: r.imageUrl })
}))

app.patch('/admin/items/:id/image', admin, wrap(async (req, res) => {
  const b = z.object({ imageUrl: z.string().max(450000).nullable() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  await db.menuItem.findUniqueOrThrow({ where: { id }, select: { id: true } })
  let clean: string | null = null
  if (b.data.imageUrl !== null && b.data.imageUrl.trim() !== '') {
    clean = sanitizeImageDataUrl(b.data.imageUrl)
    if (!clean) return res.status(400).json({ error: 'INVALID_IMAGE' })
  }
  const r = await db.menuItem.update({ where: { id }, data: { imageUrl: clean } })
  invalidateMerchantsCache()
  res.json({ id: r.id, imageUrl: r.imageUrl })
}))

/* ---------- phase 1: money, history, fees ---------- */
app.get('/version', (_req, res) => res.json({ server: APP_VERSION }))

app.get('/quote', need(), wrap(async (req, res) => {
  const q = z.object({ merchantId: z.coerce.number().int(), lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) }).safeParse(req.query)
  if (!q.success) return res.status(400).json({ error: 'INVALID' })
  const m = await db.merchant.findUnique({ where: { id: q.data.merchantId }, include: { zone: true, city: true } })
  if (!m) return res.status(404).json({ error: 'MERCHANT_UNAVAILABLE' })
  const maxKm = effectiveRadiusKm(m.zone.maxRadiusKm)
  const distanceKm = haversineKm(m.lat, m.lon, q.data.lat, q.data.lon)
  const cityKm = haversineKm(m.city.lat, m.city.lon, q.data.lat, q.data.lon)
  const bd = feeBreakdown(distanceKm, await getFees(), m.zone.baseFee)
  res.json({ distanceKm, ...bd, inZone: distanceKm <= maxKm && cityKm <= maxKm, maxKm, ...etaOf(distanceKm) })
}))

app.get('/quotes', need(), wrap(async (req, res) => {
  const q = z.object({ cityId: z.coerce.number().int(), lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) }).safeParse(req.query)
  if (!q.success) return res.status(400).json({ error: 'INVALID' })
  const [ms, fees] = await Promise.all([db.merchant.findMany({ where: { cityId: q.data.cityId, active: true, approved: true }, include: { zone: true, city: true } }), getFees()])
  res.json(ms.map((m) => {
    const maxKm = effectiveRadiusKm(m.zone.maxRadiusKm)
    const d = haversineKm(m.lat, m.lon, q.data.lat, q.data.lon)
    const cityKm = haversineKm(m.city.lat, m.city.lon, q.data.lat, q.data.lon)
    const bd = feeBreakdown(d, fees, m.zone.baseFee)
    return { merchantId: m.id, distanceKm: d, ...bd, inZone: d <= maxKm && cityKm <= maxKm, maxKm, ...etaOf(d) }
  }))
}))

app.get('/orders/summary', need(), wrap(async (req, res) => {
  const a = await db.order.aggregate({ where: { userId: me(req).id, status: 'DELIVERED', refunded: false }, _sum: { total: true }, _count: true })
  res.json({ spent: a._sum.total ?? 0, count: a._count })
}))

app.get('/driver/earnings', driverOnly, wrap(async (req, res) => {
  const d = await myDriver(req)
  const rng = parseRangeQuery(req.query, 180)
  const [rows, payouts] = await Promise.all([
    db.order.findMany({
      where: { driverId: d.id, status: 'DELIVERED', refunded: false }, orderBy: { id: 'desc' }, take: 1500,
      select: {
        id: true, orderType: true, subtotal: true, deliveryFee: true, tip: true, platformCut: true, total: true,
        paymentMethod: true, paymentStatus: true, pointsDiscount: true,
        createdAt: true, deliveredAt: true, merchant: { select: { name: true } },
      },
    }),
    db.payout.findMany({
      where: { kind: 'HANDIN', driverId: d.id },
      orderBy: { id: 'desc' },
      take: 500,
    }),
  ])
  const t0 = todayStartEAT(), w0 = t0 - 6 * 86400000
  const at = (o: any) => new Date(o.deliveredAt ?? o.createdAt).getTime()
  const partsOf = (o: any) => splitOrder(o, 0)
  const sum = (list: any[]) => ({ count: list.length, amount: list.reduce((s, o) => s + partsOf(o).driverKeeps, 0) })
  const allParts = rows.map((o) => ({ o, sp: partsOf(o) }))
  const collected = allParts.reduce((a, x) => a + x.sp.collected, 0)
  const driverKeeps = allParts.reduce((a, x) => a + x.sp.driverKeeps, 0)
  const mustHandIn = allParts.reduce((a, x) => a + x.sp.handIn, 0)
  const prepaidCount = allParts.filter((x) => x.sp.prepaid).length
  const prepaidEarned = allParts.filter((x) => x.sp.prepaid).reduce((a, x) => a + x.sp.driverKeeps, 0)
  const handedIn = payouts.reduce((a, p) => a + p.amount, 0)
  const inRangeRows = rows.filter((o) => {
    const t = at(o)
    return t >= rng.fromMs && t <= rng.toMs
  })
  const inRangePayouts = payouts.filter((p) => {
    const t = new Date(p.createdAt).getTime()
    return t >= rng.fromMs && t <= rng.toMs
  })
  res.json({
    range: { from: rng.fromStr, to: rng.toStr, days: rng.days },
    cash: { collected, driverKeeps, mustHandIn, handedIn, toHandIn: mustHandIn - handedIn, prepaidCount, prepaidEarned },
    tips: rows.reduce((a, o) => a + o.tip, 0),
    today: sum(rows.filter((o) => at(o) >= t0)),
    week: sum(rows.filter((o) => at(o) >= w0)),
    filtered: sum(inRangeRows),
    all: sum(rows),
    records: inRangePayouts.slice(0, 100).map((p) => ({ id: p.id, amount: p.amount, note: p.note, at: p.createdAt })),
    recent: inRangeRows.slice(0, 200).map((o: any) => {
      const sp = partsOf(o)
      return {
        id: o.id,
        shop: o.orderType === 'ERRAND' ? (o.errandTitle || 'GO Errand') : o.merchant.name,
        orderType: o.orderType || 'SHOP',
        prepaid: sp.prepaid,
        paymentMethod: o.paymentMethod || 'CASH',
        amount: sp.driverKeeps,
        collected: sp.collected,
        handIn: sp.handIn,
        tip: o.tip,
        at: o.deliveredAt ?? o.createdAt,
      }
    }),
  })
}))

app.get('/driver/leaderboard', need(), wrap(async (req, res) => {
  const role = me(req).role
  if (role !== 'DRIVER' && role !== 'ADMIN') return res.status(403).json({ error: 'FORBIDDEN' })
  let myDriverId: number | null = null
  if (role === 'DRIVER') {
    const d = await myDriver(req)
    myDriverId = d.id
  }
  const w0 = todayStartEAT() - 6 * 86400000
  const [drivers, weekOrders, reviews] = await Promise.all([
    db.driver.findMany({ select: { id: true, name: true, vehicle: true, status: true } }),
    db.order.findMany({
      where: { status: 'DELIVERED', refunded: false, driverId: { not: null } },
      select: { driverId: true, createdAt: true, deliveredAt: true },
    }),
    db.review.findMany({
      where: { driverId: { not: null }, driverStars: { not: null } },
      select: { driverId: true, driverStars: true },
    }),
  ])
  const countMap = new Map<number, number>()
  for (const o of weekOrders) {
    if (!o.driverId) continue
    const t = new Date(o.deliveredAt ?? o.createdAt).getTime()
    if (t >= w0) countMap.set(o.driverId, (countMap.get(o.driverId) ?? 0) + 1)
  }
  const starAgg = new Map<number, { sum: number; cnt: number }>()
  for (const r of reviews) {
    if (!r.driverId || r.driverStars == null) continue
    const prev = starAgg.get(r.driverId) ?? { sum: 0, cnt: 0 }
    prev.sum += r.driverStars
    prev.cnt++
    starAgg.set(r.driverId, prev)
  }
  const leaders = drivers
    .map((dr) => {
      const st = starAgg.get(dr.id)
      const rating = st && st.cnt > 0 ? Math.round((st.sum / st.cnt) * 10) / 10 : null
      return {
        id: dr.id,
        name: dr.name,
        vehicle: dr.vehicle,
        deliveries: countMap.get(dr.id) ?? 0,
        rating,
        ratingCount: st?.cnt ?? 0,
        isMe: myDriverId === dr.id,
      }
    })
    .sort((a, b) => (b.deliveries - a.deliveries) || ((b.rating ?? 0) - (a.rating ?? 0)) || (a.id - b.id))
    .map((row, idx) => ({ rank: idx + 1, ...row }))
  res.json({ weekFrom: eatDateStr(w0), weekTo: eatDateStr(), leaders })
}))

app.get('/admin/stats', admin, wrap(async (req, res) => {
  const rng = parseRangeQuery(req.query, 180)
  const visDaysRaw = Number(req.query.vdays ?? req.query.days ?? 14)
  const visDays = Number.isFinite(visDaysRaw) && visDaysRaw >= 1 ? Math.min(MAX_HISTORY_DAYS, Math.round(visDaysRaw)) : 14
  const orders = await db.order.findMany({
    select: {
      orderType: true, status: true, refunded: true, subtotal: true, deliveryFee: true, tip: true, platformCut: true,
      pointsDiscount: true, surgeFee: true, paymentMethod: true, paymentStatus: true, createdAt: true, deliveredAt: true,
      merchant: { select: { id: true, name: true, commissionPct: true, vertical: true } },
      driver: { select: { id: true, name: true } },
      items: { select: { name: true, qty: true, price: true } },
    },
  })
  const t0 = todayStartEAT()
  const at = (o: any) => (o.deliveredAt ?? o.createdAt).getTime()
  const done = orders.filter((o) => o.status === 'DELIVERED' && !o.refunded)
  const inRangeDone = done.filter((o) => at(o) >= rng.fromMs && at(o) <= rng.toMs)
  const inRangeCreated = orders.filter((o) => o.createdAt.getTime() >= rng.fromMs && o.createdAt.getTime() <= rng.toMs)
  const com = (o: any) => ((o as any).orderType === 'ERRAND' || o.merchant.vertical === 'Errand') ? 0 : Math.round((o.subtotal * o.merchant.commissionPct) / 100)
  const drivers = new Map<number, any>()
  const shops = new Map<number, any>()
  const analyticsScope = rng.isExplicit ? inRangeDone : done
  for (const o of analyticsScope) {
    if (o.driver) {
      const d = drivers.get(o.driver.id) ?? { id: o.driver.id, name: o.driver.name, deliveries: 0, today: 0, amount: 0 }
      const pay = o.deliveryFee - cutOf(o) + o.tip
      d.deliveries++; d.amount += pay; if (at(o) >= t0) d.today += pay
      drivers.set(o.driver.id, d)
    }
    if ((o as any).orderType !== 'ERRAND' && o.merchant.vertical !== 'Errand') {
      const s = shops.get(o.merchant.id) ?? { id: o.merchant.id, name: o.merchant.name, orders: 0, sales: 0, commission: 0 }
      s.orders++; s.sales += o.subtotal; s.commission += com(o)
      shops.set(o.merchant.id, s)
    }
  }
  // Hourly EAT distribution & top items & net profit analytics
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0, sales: 0 }))
  const itemAgg = new Map<string, { name: string; qty: number; revenue: number }>()
  for (const o of inRangeCreated) {
    if (o.status === 'CANCELLED' || o.refunded) continue
    const eatHour = new Date(o.createdAt.getTime() + 3 * 3600 * 1000).getUTCHours()
    if (hourly[eatHour]) {
      hourly[eatHour].orders++
      hourly[eatHour].sales += o.subtotal
    }
    if ((o as any).orderType !== 'ERRAND') {
      for (const it of (o as any).items || []) {
        const key = String(it.name || '').split(' (')[0].trim() || String(it.name || '')
        const cur = itemAgg.get(key) ?? { name: key, qty: 0, revenue: 0 }
        cur.qty += it.qty || 1
        cur.revenue += (it.price || 0) * (it.qty || 1)
        itemAgg.set(key, cur)
      }
    }
  }
  const profitCommission = analyticsScope.reduce((s, o) => s + com(o), 0)
  const profitCut = analyticsScope.reduce((s, o) => s + cutOf(o), 0)
  const pointsSubsidy = analyticsScope.reduce((s, o: any) => s + (o.pointsDiscount ?? 0), 0)
  const prepaidDone = analyticsScope.filter((o: any) => isPrepaidOrder(o))
  const unverifiedPrepaidCount = orders.filter((o: any) => o.status !== 'CANCELLED' && !o.refunded && o.paymentMethod !== 'CASH' && o.paymentStatus === 'PENDING_VERIFY').length
  const doneToday = done.filter((o) => at(o) >= t0)
  const visitors = await getVisitorSummary(visDays, req.query.from ? rng.fromStr : undefined, req.query.to ? rng.toStr : undefined)
  res.json({
    range: { from: rng.fromStr, to: rng.toStr, days: rng.days },
    today: { orders: orders.filter((o) => o.createdAt.getTime() >= t0).length, sales: doneToday.reduce((s, o) => s + o.subtotal, 0), commission: doneToday.reduce((s, o) => s + com(o), 0) },
    filtered: {
      orders: inRangeCreated.length,
      delivered: inRangeDone.length,
      cancelled: inRangeCreated.filter((o) => o.status === 'CANCELLED').length,
      sales: inRangeDone.reduce((s, o) => s + o.subtotal, 0),
      commission: inRangeDone.reduce((s, o) => s + com(o), 0),
      driverPay: inRangeDone.reduce((s, o) => s + o.deliveryFee - cutOf(o) + o.tip, 0),
    },
    all: {
      orders: orders.length, delivered: done.length, cancelled: orders.filter((o) => o.status === 'CANCELLED').length,
      sales: done.reduce((s, o) => s + o.subtotal, 0), commission: done.reduce((s, o) => s + com(o), 0), driverPay: done.reduce((s, o) => s + o.deliveryFee - cutOf(o) + o.tip, 0),
    },
    analytics: {
      hourly,
      topItems: [...itemAgg.values()].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 6),
      profit: {
        commission: profitCommission,
        platformCut: profitCut,
        pointsSubsidy,
        netProfit: profitCommission + profitCut - pointsSubsidy,
        prepaidCount: prepaidDone.length,
        prepaidTotal: prepaidDone.reduce((s, o: any) => s + o.total, 0),
        unverifiedPrepaidCount,
      },
    },
    visitors,
    drivers: [...drivers.values()].sort((a, b) => b.amount - a.amount),
    shops: [...shops.values()].sort((a, b) => b.sales - a.sales),
  })
}))

app.get('/admin/settings', admin, wrap(async (_req, res) => res.json(await getFees())))
app.patch('/admin/settings', admin, wrap(async (req, res) => {
  const b = z.object({
    feeBase: z.number().int().min(MIN_STARTING_FEE).max(1000).optional(),
    feeBaseKm: z.number().int().min(0).max(20).optional(),
    feePerKm: z.number().int().min(0).max(500).optional(),
    platformCut: z.number().int().min(0).max(500).optional(),
    autoAccept: z.number().int().min(0).max(1).optional(),
    askDriverFirst: z.number().int().min(0).max(1).optional(),
    surgeActive: z.number().int().min(0).max(1).optional(),
    surgeFee: z.number().int().min(0).max(500).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  for (const [key, value] of Object.entries(b.data)) if (value !== undefined) await db.setting.upsert({ where: { key }, update: { value }, create: { key: key as string, value: value as number } })
  invalidateFeesCache()
  if (b.data.askDriverFirst === 0) scheduleDispatch()
  res.json(await getFees())
}))

async function buildDailyClosingReport(targetDate?: string) {
  const dateStr = targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate) ? targetDate : eatDateStr()
  const eatOffset = 3 * 3600 * 1000
  const fromMs = new Date(`${dateStr}T00:00:00.000Z`).getTime() - eatOffset
  const toMs = new Date(`${dateStr}T23:59:59.999Z`).getTime() - eatOffset
  const [orders, visitors] = await Promise.all([
    db.order.findMany({
      select: {
        id: true, orderType: true, status: true, refunded: true, subtotal: true, deliveryFee: true, tip: true, platformCut: true,
        pointsDiscount: true, paymentMethod: true, paymentStatus: true, total: true, createdAt: true, deliveredAt: true,
        merchant: { select: { name: true, commissionPct: true, vertical: true } },
        driver: { select: { name: true } },
      },
    }),
    getVisitorSummary(1, dateStr, dateStr),
  ])
  const inRangeCreated = orders.filter((o) => {
    const t = o.createdAt.getTime()
    return t >= fromMs && t <= toMs
  })
  const delivered = orders.filter((o) => {
    if (o.status !== 'DELIVERED' || o.refunded) return false
    const t = (o.deliveredAt ?? o.createdAt).getTime()
    return t >= fromMs && t <= toMs
  })
  const cancelledCount = inRangeCreated.filter((o) => o.status === 'CANCELLED').length
  const errandsCount = delivered.filter((o: any) => o.orderType === 'ERRAND').length
  const com = (o: any) => (o.orderType === 'ERRAND' || o.merchant?.vertical === 'Errand') ? 0 : Math.round((o.subtotal * (o.merchant?.commissionPct ?? 0)) / 100)
  const grossSales = delivered.reduce((s, o) => s + o.subtotal, 0)
  const deliveryFees = delivered.reduce((s, o) => s + o.deliveryFee, 0)
  const commission = delivered.reduce((s, o) => s + com(o), 0)
  const platformCut = delivered.reduce((s, o) => s + cutOf(o), 0)
  const pointsDiscount = delivered.reduce((s, o: any) => s + (o.pointsDiscount ?? 0), 0)
  const netProfit = commission + platformCut - pointsDiscount
  const prepaidTotal = delivered.filter((o: any) => isPrepaidOrder(o)).reduce((s, o) => s + o.total, 0)
  const cashTotal = delivered.filter((o: any) => !isPrepaidOrder(o)).reduce((s, o: any) => s + Math.max(0, o.subtotal + o.deliveryFee + o.tip - (o.pointsDiscount ?? 0)), 0)
  const pendingPrepaid = orders.filter((o: any) => o.status !== 'CANCELLED' && !o.refunded && o.paymentMethod !== 'CASH' && o.paymentStatus === 'PENDING_VERIFY').length

  const shopCounts = new Map<string, number>()
  const driverCounts = new Map<string, number>()
  for (const o of delivered) {
    if ((o as any).orderType !== 'ERRAND' && o.merchant?.name) shopCounts.set(o.merchant.name, (shopCounts.get(o.merchant.name) ?? 0) + 1)
    if (o.driver?.name) driverCounts.set(o.driver.name, (driverCounts.get(o.driver.name) ?? 0) + 1)
  }
  const topShop = [...shopCounts.entries()].sort((a, b) => b[1] - a[1])[0]
  const topRider = [...driverCounts.entries()].sort((a, b) => b[1] - a[1])[0]

  const text = [
    `📊 GO DELIVERY — Daily Closing Report (${dateStr} EAT)`,
    `Orders created: ${inRangeCreated.length} · Delivered: ${delivered.length} (Errands: ${errandsCount}) · Cancelled: ${cancelledCount}`,
    `Shop sales: ETB ${grossSales} · Delivery fees: ETB ${deliveryFees}`,
    `Commission: ETB ${commission} + Cut: ETB ${platformCut} - Points: ETB ${pointsDiscount} = Net Profit: ETB ${netProfit}`,
    `Prepaid verified: ETB ${prepaidTotal} · Cash collected: ETB ${cashTotal}${pendingPrepaid ? ` · Pending prepaid verify: ${pendingPrepaid}` : ''}`,
    `Visitors today: ${visitors.todayUnique} unique (${visitors.todayVisits} visits)`,
    ...(topShop ? [`🏆 Top Shop: ${topShop[0]} (${topShop[1]} orders)`] : []),
    ...(topRider ? [`🛵 Top Rider: ${topRider[0]} (${topRider[1]} trips)`] : []),
  ].join('\n')

  return {
    date: dateStr,
    created: inRangeCreated.length,
    delivered: delivered.length,
    cancelled: cancelledCount,
    errands: errandsCount,
    grossSales,
    deliveryFees,
    commission,
    platformCut,
    pointsDiscount,
    netProfit,
    prepaidTotal,
    cashTotal,
    pendingPrepaid,
    visitorsUnique: visitors.todayUnique,
    text,
  }
}

app.post('/admin/reports/daily-telegram', admin, wrap(async (req, res) => {
  const b = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).safeParse(req.body ?? {})
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const report = await buildDailyClosingReport(b.data.date)
  const sent = await notifyAdminTelegram(report.text)
  res.json({ ok: true, sent, report })
}))

app.get('/admin/menu-approvals', admin, wrap(async (_req, res) => {
  res.json(await db.menuItem.findMany({
    where: { OR: [{ approved: false }, { pendingName: { not: null } }, { pendingPrice: { not: null } }] },
    include: { merchant: { select: { name: true, vertical: true, imageUrl: true } } }, orderBy: { id: 'asc' },
  }))
}))
app.post('/admin/items/:id/decision', admin, wrap(async (req, res) => {
  const b = z.object({ approve: z.boolean() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const it = await db.menuItem.findUniqueOrThrow({ where: { id } })
  if (!it.approved) {
    if (b.data.approve) await db.menuItem.update({ where: { id }, data: { approved: true } })
    else await db.menuItem.delete({ where: { id } })
  } else if (b.data.approve) {
    await db.menuItem.update({ where: { id }, data: { name: it.pendingName ?? it.name, priceEtb: it.pendingPrice ?? it.priceEtb, pendingName: null, pendingPrice: null } })
  } else {
    await db.menuItem.update({ where: { id }, data: { pendingName: null, pendingPrice: null } })
  }
  invalidateMerchantsCache()
  res.json({ ok: true })
}))

/* ---------- phone codes (OTP) through a Telegram bot ---------- */
let TG_ON = !!(BOT_TOKEN && BOT_NAME)
const isOtpOn = () => TG_ON
const tgJson = async (method: string, body?: object, signal?: AbortSignal): Promise<{ ok: boolean; result?: any; error_code?: number; description?: string } | null> => {
  if (!BOT_TOKEN) return null
  try {
    const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      signal,
    })
    const data = await r.json().catch(() => null)
    if (!data || typeof data !== 'object') return { ok: false, error_code: r.status }
    return data as { ok: boolean; result?: any; error_code?: number; description?: string }
  } catch (e: any) {
    if (e?.name === 'AbortError') return null
    return { ok: false, description: String(e?.message || e) }
  }
}
const tg = async (method: string, body: object) => !!(await tgJson(method, body))
const DEFAULT_NOTIFY_EMAIL = 'godelivery251@gmail.com'
const getSmtpConfig = () => {
  const user = cleanEnv(process.env.SMTP_USER)
  const pass = cleanEnv(process.env.SMTP_PASS)
  const rawHost = cleanEnv(process.env.SMTP_HOST)
  const isGmailUser = !!(user && /@(gmail|googlemail)\.com$/i.test(user))
  const host = rawHost || (isGmailUser ? 'smtp.gmail.com' : undefined)
  const port = Number(cleanEnv(process.env.SMTP_PORT) || (isGmailUser && !rawHost ? 465 : 587))
  const from = cleanEnv(process.env.SMTP_FROM) || user
  if (!host || !user || !pass || !from) return null
  return { host, port, user, pass, from }
}
const getAdminNotifyEmail = () => {
  const raw = cleanEnv(process.env.ADMIN_NOTIFY_EMAIL)
  if (raw) {
    const list = raw.split(',').map((s) => s.trim()).filter(Boolean)
    if (list.length) return list.join(', ')
  }
  const smtpUser = cleanEnv(process.env.SMTP_USER)
  const recipients = [DEFAULT_NOTIFY_EMAIL]
  if (smtpUser && smtpUser.includes('@') && smtpUser.toLowerCase() !== DEFAULT_NOTIFY_EMAIL.toLowerCase()) {
    recipients.push(smtpUser)
  }
  return recipients.join(', ')
}
const escHtml = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

async function sendAdminEmailDetailed(subject: string, text: string, html: string): Promise<{ ok: boolean; error?: string }> {
  const cfg = getSmtpConfig()
  const to = getAdminNotifyEmail()
  if (!cfg || !to) return { ok: false, error: 'SMTP_NOT_CONFIGURED' }
  const safeSubject = String(subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200) || '[GO DELIVERY] Notification'
  try {
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 465,
      auth: { user: cfg.user, pass: cfg.pass },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    })
    await transporter.sendMail({ from: `"GO DELIVERY" <${cfg.from}>`, to, subject: safeSubject, text, html })
    log('info', 'admin_email_sent', { to, subject: safeSubject })
    return { ok: true }
  } catch (e: any) {
    const msg = String(e?.message || e)
    log('warn', 'admin_email_failed', { err: msg })
    return { ok: false, error: msg }
  }
}

async function sendAdminEmail(subject: string, text: string, html: string): Promise<boolean> {
  const r = await sendAdminEmailDetailed(subject, text, html)
  return r.ok
}

async function getAdminTelegramChatIds(): Promise<string[]> {
  const ids = new Set<string>()
  const envId = cleanEnv(process.env.TELEGRAM_ADMIN_CHAT_ID)
  if (envId && !envId.startsWith('web:')) ids.add(envId)
  try {
    const link = await db.telegramLink.findUnique({ where: { phone: ADMIN_PHONE } })
    if (link?.chatId && !link.chatId.startsWith('web:')) ids.add(link.chatId)
  } catch { /* ignore */ }
  return [...ids]
}

async function notifyAdminTelegram(
  text: string,
  buttons?: Array<Array<{ text: string; callbackData: string }>>
): Promise<boolean> {
  if (!BOT_TOKEN) return false
  const chatIds = await getAdminTelegramChatIds()
  if (!chatIds.length) return false
  let sentAny = false
  for (const chatId of chatIds) {
    const ok = await tg('sendMessage', {
      chat_id: chatId,
      text,
      ...(buttons?.length
        ? { reply_markup: { inline_keyboard: buttons.map((row) => row.map((b) => ({ text: b.text, callback_data: b.callbackData }))) } }
        : {}),
    })
    if (ok) sentAny = true
  }
  return sentAny
}

async function notifyInquiryChannels(
  inq: { id: number; kind: string; name: string; phone: string; email?: string | null; message: string },
  approveMerchantId?: number
) {
  tellAdmins({
    en: `📥 ${inq.kind} from ${inq.name} (${inq.phone}): ${inq.message.slice(0, 90)}`,
    am: `📥 ${inq.kind} ከ${inq.name} (${inq.phone}): ${inq.message.slice(0, 90)}`,
  }).catch(() => {})

  const subject = `[GO DELIVERY] ${inq.kind} — ${inq.name}`
  const textBody = [
    `New ${inq.kind} (#${inq.id})`,
    `Name: ${inq.name}`,
    `Phone: ${inq.phone}`,
    ...(inq.email ? [`Email: ${inq.email}`] : []),
    '',
    'Message:',
    inq.message,
  ].join('\n')
  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#f8fafc;color:#0f172a;border-radius:12px">
      <div style="background:#174EA6;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0">
        <strong style="font-size:16px">GO DELIVERY — ${escHtml(inq.kind)}</strong>
      </div>
      <div style="background:#fff;padding:18px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 10px 10px">
        <p style="margin:0 0 8px"><strong>Reference:</strong> #${inq.id}</p>
        <p style="margin:0 0 8px"><strong>Name:</strong> ${escHtml(inq.name)}</p>
        <p style="margin:0 0 8px"><strong>Phone:</strong> ${escHtml(inq.phone)}</p>
        ${inq.email ? `<p style="margin:0 0 8px"><strong>Email:</strong> ${escHtml(inq.email)}</p>` : ''}
        <hr style="border:0;border-top:1px solid #e2e8f0;margin:14px 0">
        <p style="margin:0 0 6px"><strong>Details:</strong></p>
        <p style="margin:0;white-space:pre-wrap;line-height:1.5">${escHtml(inq.message)}</p>
      </div>
    </div>`

  const tgLines = [
    `📥 New ${inq.kind} (#${inq.id})`,
    `👤 ${inq.name}`,
    `📞 ${inq.phone}`,
    ...(inq.email ? [`✉️ ${inq.email}`] : []),
    `💬 ${inq.message}`,
  ].join('\n')

  const tgBtns: Array<Array<{ text: string; callbackData: string }>> = []
  if (approveMerchantId) {
    tgBtns.push([{ text: `✅ Approve Shop`, callbackData: `adm:approve:${approveMerchantId}` }])
  }
  tgBtns.push([
    { text: `✅ Mark Reviewed`, callbackData: `adm:inq:${inq.id}:REVIEWED` },
    { text: `✔️ Resolve`, callbackData: `adm:inq:${inq.id}:RESOLVED` },
  ])
  tgBtns.push([{ text: `🛡️ Open Admin Panel`, callbackData: 'adm:home' }])

  const [emailed, telegramSent] = await Promise.all([
    sendAdminEmail(subject, textBody, htmlBody),
    notifyAdminTelegram(tgLines, tgBtns),
  ])

  await db.inquiry.update({ where: { id: inq.id }, data: { emailed, telegramSent } }).catch(() => {})
  adminEmit('inquiry.created', { id: inq.id, kind: inq.kind })
  return { emailed, telegramSent }
}

async function notifyNewCustomerRegistration(cust: { id: number; name: string; phone: string; source: string }) {
  const when = new Date().toISOString()
  const subject = `[GO DELIVERY] New Customer Registered — ${cust.name}`
  const textBody = [
    'New Customer Registration',
    `Customer ID: #${cust.id}`,
    `Name: ${cust.name}`,
    `Phone: ${cust.phone}`,
    `Source: ${cust.source}`,
    `Registered At: ${when}`,
  ].join('\n')
  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#f8fafc;color:#0f172a;border-radius:12px">
      <div style="background:#174EA6;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0">
        <strong style="font-size:16px">GO DELIVERY — New Customer Registration</strong>
      </div>
      <div style="background:#fff;padding:18px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 10px 10px">
        <p style="margin:0 0 8px"><strong>Customer ID:</strong> #${cust.id}</p>
        <p style="margin:0 0 8px"><strong>Name:</strong> ${escHtml(cust.name)}</p>
        <p style="margin:0 0 8px"><strong>Phone:</strong> ${escHtml(cust.phone)}</p>
        <p style="margin:0 0 8px"><strong>Channel:</strong> ${escHtml(cust.source)}</p>
        <p style="margin:0;color:#64748b;font-size:13px"><strong>Registered At:</strong> ${escHtml(when)}</p>
      </div>
    </div>`

  const tgText = [
    `🆕 New Customer Registered (#${cust.id})`,
    `👤 ${cust.name}`,
    `📞 ${cust.phone}`,
    `📱 ${cust.source}`,
  ].join('\n')

  adminEmit('customer.registered', { userId: cust.id, name: cust.name, phone: cust.phone, source: cust.source })
  tellAdmins({
    en: `🆕 New customer: ${cust.name} (${cust.phone}) via ${cust.source}`,
    am: `🆕 አዲስ ደንበኛ ተመዝግቧል: ${cust.name} (${cust.phone})`,
  }).catch(() => {})

  const [emailed, telegramSent] = await Promise.all([
    sendAdminEmail(subject, textBody, htmlBody),
    notifyAdminTelegram(tgText, [[{ text: `🛡️ Open Admin Panel`, callbackData: 'adm:home' }]]),
  ])
  return { emailed, telegramSent }
}

async function notifyOrderReview(rev: {
  orderId: number
  merchantName: string
  customerName: string
  customerPhone: string
  shopStars: number
  driverStars: number | null
  comment: string | null
}) {
  const subject = `[GO DELIVERY] Customer Feedback — Order #${rev.orderId} (${rev.shopStars}★)`
  const textBody = [
    `Order Review / Feedback (#${rev.orderId})`,
    `Shop: ${rev.merchantName}`,
    `Shop Rating: ${rev.shopStars}/5`,
    ...(rev.driverStars != null ? [`Rider Rating: ${rev.driverStars}/5`] : []),
    `Customer: ${rev.customerName}${rev.customerPhone ? ` (${rev.customerPhone})` : ''}`,
    ...(rev.comment ? ['', 'Comment:', rev.comment] : []),
  ].join('\n')
  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#f8fafc;color:#0f172a;border-radius:12px">
      <div style="background:#E87112;color:#fff;padding:14px 18px;border-radius:10px 10px 0 0">
        <strong style="font-size:16px">GO DELIVERY — Order Feedback (#${rev.orderId})</strong>
      </div>
      <div style="background:#fff;padding:18px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 10px 10px">
        <p style="margin:0 0 8px"><strong>Shop:</strong> ${escHtml(rev.merchantName)}</p>
        <p style="margin:0 0 8px"><strong>Shop Rating:</strong> ${rev.shopStars} / 5 ★</p>
        ${rev.driverStars != null ? `<p style="margin:0 0 8px"><strong>Rider Rating:</strong> ${rev.driverStars} / 5 ★</p>` : ''}
        <p style="margin:0 0 8px"><strong>Customer:</strong> ${escHtml(rev.customerName)}${rev.customerPhone ? ` (${escHtml(rev.customerPhone)})` : ''}</p>
        ${rev.comment ? `<hr style="border:0;border-top:1px solid #e2e8f0;margin:14px 0"><p style="margin:0 0 6px"><strong>Comment:</strong></p><p style="margin:0;white-space:pre-wrap;line-height:1.5">${escHtml(rev.comment)}</p>` : ''}
      </div>
    </div>`

  const tgText = [
    `⭐ Customer Feedback (Order #${rev.orderId})`,
    `🏪 ${rev.merchantName} · ${rev.shopStars}/5★${rev.driverStars != null ? ` · Rider ${rev.driverStars}/5★` : ''}`,
    `👤 ${rev.customerName}${rev.customerPhone ? ` (${rev.customerPhone})` : ''}`,
    ...(rev.comment ? [`💬 ${rev.comment}`] : []),
  ].join('\n')

  await Promise.all([
    sendAdminEmail(subject, textBody, htmlBody),
    notifyAdminTelegram(tgText),
  ])
}

const codeHash = (code: string, id: number) => crypto.createHmac('sha256', JWT_SECRET as string).update(`${code}:${id}`).digest('hex')
const issueCode = async (row: { id: number }, chatId: string) => {
  const code = String(crypto.randomInt(100000, 1000000))
  await db.otpRequest.update({ where: { id: row.id }, data: { codeHash: codeHash(code, row.id), codeExpiresAt: new Date(Date.now() + 5 * 60000), attempts: 0, chatId } })
  await tg('sendMessage', { chat_id: chatId, text: `Your GO DELIVERY code: ${code}\nValid for 5 minutes. Do not share it.\n\nየGO DELIVERY ኮድዎ: ${code}\nለ5 ደቂቃ ያገለግላል። ለማንም አያጋሩ።`, reply_markup: { remove_keyboard: true } })
}
const verifyOtp = async (phoneNo: string, purpose: string, id?: number, code?: string) => {
  if (!id || !code) return false
  const r = await db.otpRequest.findUnique({ where: { id } })
  if (!r || r.phone !== phoneNo || r.purpose !== purpose || r.usedAt || !r.codeHash || !r.codeExpiresAt || r.codeExpiresAt < new Date() || r.attempts >= 5) return false
  const ok = crypto.timingSafeEqual(Buffer.from(codeHash(code, id)), Buffer.from(r.codeHash))
  if (!ok) { await db.otpRequest.update({ where: { id }, data: { attempts: { increment: 1 } } }); return false }
  await db.otpRequest.update({ where: { id }, data: { usedAt: new Date() } })
  return true
}

app.get('/auth/config', (_req, res) => res.json({ otp: isOtpOn(), channel: 'telegram', botUsername: BOT_NAME || null }))
app.post('/auth/otp/request', wrap(async (req, res) => {
  if (!isOtpOn()) return res.status(400).json({ error: 'OTP_OFF' })
  const b = z.object({ phone, purpose: z.enum(['signup', 'reset']) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const user = await db.user.findUnique({ where: { phone: b.data.phone } })
  if (b.data.purpose === 'signup' && user) return res.status(409).json({ error: 'PHONE_TAKEN' })
  if ((await db.otpRequest.count({ where: { phone: b.data.phone, createdAt: { gt: new Date(Date.now() - 3600 * 1000) } } })) >= 4) return res.status(429).json({ error: 'TOO_MANY' })
  if ((await db.otpRequest.count({ where: { createdAt: { gt: new Date(Date.now() - 86400 * 1000) } } })) >= OTP_DAILY_LIMIT) return res.status(429).json({ error: 'TOO_MANY' })
  const row = await db.otpRequest.create({ data: { phone: b.data.phone, purpose: b.data.purpose, linkToken: crypto.randomBytes(12).toString('base64url'), expiresAt: new Date(Date.now() + 15 * 60000) } })
  const link = await db.telegramLink.findUnique({ where: { phone: b.data.phone } })
  if (link && !link.chatId.startsWith('web:') && (b.data.purpose === 'signup' || user)) {
    await issueCode(row, link.chatId)
    return res.status(201).json({ requestId: row.id, sent: true, channel: 'telegram' })
  }
  res.status(201).json({ requestId: row.id, sent: false, channel: 'telegram', linkUrl: 'https://t.me/' + BOT_NAME + '?start=' + row.linkToken })
}))
const botDeps: BotDeps = {
  db,
  getFees,
  etaOf,
  emitOrderCreated: (order, merchantOwnerId, merchantName) => {
    emit('order.created', order, { status: order.status })
    if (merchantOwnerId) emitUser(merchantOwnerId, 'order.created', { orderId: order.id })
    if (order.status === 'PREPARING') scheduleDispatch()
    else tellAdmins({ en: `New order #${order.id} from ${merchantName}`, am: `አዲስ ትዕዛዝ #${order.id} ከ${merchantName}` }, order.id)
  },
  onOrderCancelled: (ord) => {
    emit('order.status', ord, { status: 'CANCELLED', by: 'CUSTOMER', reason: 'Cancelled via Telegram Bot' })
    const mPromise = db.merchant.findUnique({ where: { id: ord.merchantId }, select: { ownerId: true } })
    mPromise.then((m) => { if (m?.ownerId) emitUser(m.ownerId, 'order.cancelled', { orderId: ord.id }) }).catch(() => {})
    if (ord.driverId) {
      db.driver.update({ where: { id: ord.driverId }, data: { status: 'AVAILABLE' } }).catch(() => {})
    }
  },
  onMerchantApproved: () => {
    invalidateMerchantsCache()
  },
  onPinChanged: (orderId: number) => {
    pinFails.reset('order' + orderId)
    adminEmit('order.status', { orderId })
  },
  onCustomerCreated: (user, source) => {
    void notifyNewCustomerRegistration({ id: user.id, name: user.name, phone: user.phone, source }).catch(() => {})
  },
  onRequestDailyReport: () => buildDailyClosingReport().then((r) => r.text),
}

const sendBotReply = async (chatId: string, reply: BotReply) => {
  const hasCopyBtn = !!reply.buttons?.some((row) => row.some((b) => !!b.copyText))
  const buildKeyboard = (allowCopy: boolean) => ({
    inline_keyboard: (reply.buttons || []).map((row) =>
      row.map((b) =>
        allowCopy && b.copyText
          ? { text: b.text, copy_text: { text: b.copyText } }
          : { text: b.text, callback_data: b.callbackData || 'home' }
      )
    ),
  })
  const reply_markup: any = reply.requestContact
    ? { keyboard: [[{ text: '📱 Share my phone number / ስልኬን አጋራ', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true }
    : reply.requestLocation
      ? { keyboard: [[{ text: '📍 Share my location / አካባቢዬን አጋራ', request_location: true }]], resize_keyboard: true, one_time_keyboard: true }
      : reply.buttons?.length
        ? buildKeyboard(true)
        : reply.removeKeyboard
          ? { remove_keyboard: true }
          : undefined
  const res = await tgJson('sendMessage', { chat_id: chatId, text: reply.text, ...(reply_markup ? { reply_markup } : {}) })
  if (hasCopyBtn && res && !res.ok) {
    await tgJson('sendMessage', { chat_id: chatId, text: reply.text, reply_markup: buildKeyboard(false) })
  }
}

const BOT_COMMANDS = [
  { command: 'start', description: 'Open GO DELIVERY main menu' },
  { command: 'menu', description: 'Browse Food, Grocery, Retail & Construction Material' },
  { command: 'construction', description: 'Browse motorbike-sized Construction Material' },
  { command: 'cart', description: 'View cart and place COD order' },
  { command: 'orders', description: 'Track or cancel your orders' },
  { command: 'lang', description: 'Switch English / Amharic' },
  { command: 'report', description: 'Admin daily closing summary' },
  { command: 'help', description: 'Show all bot commands' },
]

async function processTelegramUpdate(update: any) {
  const cbq = update?.callback_query
  if (cbq?.message?.chat) {
    const chatId = String(cbq.message.chat.id)
    const isAdminChat = !!cleanEnv(process.env.TELEGRAM_ADMIN_CHAT_ID) && chatId === cleanEnv(process.env.TELEGRAM_ADMIN_CHAT_ID)
    const contactName = [cbq.from?.first_name, cbq.from?.last_name].filter(Boolean).join(' ') || undefined
    try {
      await tg('answerCallbackQuery', { callback_query_id: cbq.id })
      const reply = await handleBotInput(botDeps, { chatId, callbackData: String(cbq.data || ''), contactName, isAdmin: isAdminChat })
      await sendBotReply(chatId, reply)
    } catch (e: any) {
      tgLastError = String(e?.message || e)
      log('error', 'telegram_callback_failed', { err: tgLastError })
    }
    return
  }
  const m = update?.message
  if (!m?.chat) return
  const chatId = String(m.chat.id)
  const isAdminChat = !!cleanEnv(process.env.TELEGRAM_ADMIN_CHAT_ID) && chatId === cleanEnv(process.env.TELEGRAM_ADMIN_CHAT_ID)
  const senderName = [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' ') || undefined
  try {
    if (typeof m.text === 'string' && m.text.startsWith('/start')) {
      const token = m.text.split(' ')[1]
      if (token && token !== 'order') {
        const row = await db.otpRequest.findUnique({ where: { linkToken: token } })
        if (!row || row.expiresAt < new Date() || row.usedAt) {
          await tg('sendMessage', { chat_id: chatId, text: 'This link has expired.' })
          return
        }
        await db.otpRequest.update({ where: { id: row.id }, data: { chatId } })
        await tg('sendMessage', {
          chat_id: chatId,
          text: 'Tap the button below to share your phone number.\nስልክ ቁጥርዎን ለማጋራት ከታች ያለውን ቁልፍ ይጫኑ።',
          reply_markup: { keyboard: [[{ text: '📱 Share my phone number / ስልኬን አጋራ', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
        })
        return
      }
      const reply = await handleBotInput(botDeps, { chatId, text: '/start', contactName: senderName, isAdmin: isAdminChat })
      await sendBotReply(chatId, reply)
      return
    }
    if (m.contact) {
      if (m.contact.user_id && m.from?.id && m.contact.user_id !== m.from.id) return // must be the sender's own number
      const sharedPhone = normPhone(String(m.contact.phone_number))
      const contactName = [m.contact.first_name, m.contact.last_name].filter(Boolean).join(' ') || senderName || 'Telegram Customer'
      const row = await db.otpRequest.findFirst({ where: { chatId, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { id: 'desc' } })
      if (row && sharedPhone === row.phone) {
        await db.telegramLink.upsert({ where: { phone: row.phone }, update: { chatId }, create: { phone: row.phone, chatId } })
        if (row.purpose === 'link') {
          await db.otpRequest.update({ where: { id: row.id }, data: { usedAt: new Date() } })
          const reply = await handleBotInput(botDeps, { chatId, phone: row.phone, contactName, callbackData: 'phone_shared', isAdmin: isAdminChat })
          await sendBotReply(chatId, reply)
        } else {
          await issueCode(row, chatId)
        }
        return
      }
      await db.telegramLink.upsert({ where: { phone: sharedPhone }, update: { chatId }, create: { phone: sharedPhone, chatId } })
      const reply = await handleBotInput(botDeps, { chatId, phone: sharedPhone, contactName, callbackData: 'phone_shared', isAdmin: isAdminChat })
      await sendBotReply(chatId, reply)
      return
    }
    if (m.location) {
      const reply = await handleBotInput(botDeps, {
        chatId,
        contactName: senderName,
        location: { lat: Number(m.location.latitude), lon: Number(m.location.longitude) },
        isAdmin: isAdminChat,
      })
      await sendBotReply(chatId, reply)
      return
    }
    if (typeof m.text === 'string') {
      const reply = await handleBotInput(botDeps, { chatId, text: m.text, contactName: senderName, isAdmin: isAdminChat })
      await sendBotReply(chatId, reply)
    }
  } catch (e: any) {
    tgLastError = String(e?.message || e)
    log('error', 'telegram_message_failed', { err: tgLastError })
  }
}

type TgTransport = 'off' | 'polling' | 'webhook'
let tgTransport: TgTransport = 'off'
let tgWebhookUrl: string | null = null
let tgLastError: string | null = null
let tgPollAbort: AbortController | null = null
let tgPollActive = false
let tgPollOffset = 0

function stopTelegramPolling() {
  tgPollActive = false
  if (tgPollAbort) {
    tgPollAbort.abort()
    tgPollAbort = null
  }
  if (tgTransport === 'polling') tgTransport = tgWebhookUrl ? 'webhook' : 'off'
}

function startTelegramPolling() {
  if (!BOT_TOKEN || tgPollActive) return
  tgPollActive = true
  tgTransport = 'polling'
  tgWebhookUrl = null
  tgLastError = null
  ;(async () => {
    let backoffMs = 2000
    while (tgPollActive) {
      const ac = new AbortController()
      tgPollAbort = ac
      try {
        const res = await tgJson('getUpdates', {
          offset: tgPollOffset,
          timeout: 20,
          allowed_updates: ['message', 'callback_query'],
        }, ac.signal)
        if (!tgPollActive) break
        if (!res) {
          await new Promise((r) => setTimeout(r, backoffMs))
          continue
        }
        if (!res.ok) {
          tgLastError = res.description || `HTTP ${res.error_code || 'error'}`
          if (res.error_code === 409) {
            const wh = await tgJson('getWebhookInfo', undefined, ac.signal)
            const activeWebhook = wh?.ok && typeof wh.result?.url === 'string' && wh.result.url.trim()
            if (activeWebhook) {
              log('warn', 'telegram_polling_yielded_to_webhook', { url: activeWebhook })
              tgWebhookUrl = activeWebhook
              tgPollActive = false
              tgTransport = 'webhook'
              break
            }
            log('warn', 'telegram_polling_transient_409_retry', { err: tgLastError })
            await new Promise((r) => setTimeout(r, 6000))
            continue
          }
          await new Promise((r) => setTimeout(r, backoffMs))
          backoffMs = Math.min(30000, backoffMs * 2)
          continue
        }
        backoffMs = 2000
        tgLastError = null
        const updates = Array.isArray(res.result) ? res.result : []
        for (const upd of updates) {
          if (typeof upd?.update_id === 'number' && upd.update_id >= tgPollOffset) {
            tgPollOffset = upd.update_id + 1
          }
          await processTelegramUpdate(upd)
        }
      } catch (e: any) {
        if (!tgPollActive || e?.name === 'AbortError') break
        tgLastError = String(e?.message || e)
        await new Promise((r) => setTimeout(r, backoffMs))
        backoffMs = Math.min(30000, backoffMs * 2)
      } finally {
        if (tgPollAbort === ac) tgPollAbort = null
      }
    }
  })()
}

async function initTelegramLive() {
  if (!BOT_TOKEN) return
  try {
    const meRes = await tgJson('getMe')
    if (meRes?.ok && meRes.result?.username && !BOT_NAME) {
      BOT_NAME = String(meRes.result.username).replace(/^@/, '')
      TG_ON = !!(BOT_TOKEN && BOT_NAME)
    }
    await tgJson('setMyCommands', { commands: BOT_COMMANDS })
    const whRes = await tgJson('getWebhookInfo')
    const url = whRes?.ok && typeof whRes.result?.url === 'string' ? whRes.result.url : ''
    const whErr = typeof whRes?.result?.last_error_message === 'string' ? whRes.result.last_error_message : ''
    const isBrokenDevWebhook = !!url && (/^https:\/\/ais-dev-/i.test(url) || /302|401|403|Connection/i.test(whErr))
    if (url && !isBrokenDevWebhook) {
      tgWebhookUrl = url
      tgLastError = whErr || null
      tgTransport = 'webhook'
      log('info', 'telegram_webhook_active', { url })
    } else {
      if (isBrokenDevWebhook) {
        await tgJson('deleteWebhook', { drop_pending_updates: false })
        log('info', 'telegram_replaced_dev_webhook_with_polling', { url, err: whErr })
      }
      startTelegramPolling()
      log('info', 'telegram_polling_started', { bot: BOT_NAME || 'unknown' })
    }
  } catch (e: any) {
    tgLastError = String(e?.message || e)
  }
}

app.post('/telegram/webhook', wrap(async (req, res) => {
  if (!TG_ON || !verifySecretHeader(cleanEnv(process.env.TELEGRAM_WEBHOOK_SECRET), req.headers['x-telegram-bot-api-secret-token'])) return res.sendStatus(403)
  res.sendStatus(200)
  void processTelegramUpdate(req.body)
}))

/* ---------- Telegram Bot management ---------- */
app.get('/telegram/bot', (_req, res) => {
  res.json({
    configured: TG_ON,
    botUsername: BOT_NAME || null,
    linkUrl: BOT_NAME ? `https://t.me/${BOT_NAME}` : null,
    orderUrl: BOT_NAME ? `https://t.me/${BOT_NAME}?start=order` : null,
    transportMode: tgTransport,
    orderRadiusKm: DURAME_ORDER_RADIUS_KM,
    minStartingFee: MIN_STARTING_FEE,
    commands: BOT_COMMANDS,
  })
})

app.get('/telegram/me', need(), wrap(async (req, res) => {
  const u = await db.user.findUnique({ where: { id: me(req).id }, select: { phone: true } })
  if (!u) return res.status(404).json({ error: 'NOT_FOUND' })
  const link = await db.telegramLink.findUnique({ where: { phone: u.phone } })
  res.json({
    linked: !!link,
    isRealTelegram: !!(link?.chatId && !link.chatId.startsWith('web:')),
    botUrl: BOT_NAME ? `https://t.me/${BOT_NAME}` : null,
    orderUrl: BOT_NAME ? `https://t.me/${BOT_NAME}?start=order` : null,
  })
}))

app.post('/telegram/link', need(), wrap(async (req, res) => {
  const u = await db.user.findUnique({ where: { id: me(req).id }, select: { id: true, phone: true } })
  if (!u) return res.status(404).json({ error: 'NOT_FOUND' })
  if (BOT_NAME) {
    const linkToken = crypto.randomBytes(12).toString('base64url')
    await db.otpRequest.create({
      data: { phone: u.phone, purpose: 'link', linkToken, expiresAt: new Date(Date.now() + 15 * 60000) },
    })
    return res.json({ ok: true, linkUrl: `https://t.me/${BOT_NAME}?start=${linkToken}` })
  }
  return res.status(409).json({ error: 'TELEGRAM_NOT_CONFIGURED' })
}))

app.delete('/telegram/me', need(), wrap(async (req, res) => {
  const u = await db.user.findUnique({ where: { id: me(req).id }, select: { phone: true } })
  if (!u) return res.status(404).json({ error: 'NOT_FOUND' })
  await db.telegramLink.deleteMany({ where: { phone: u.phone } })
  res.json({ ok: true })
}))

app.get('/admin/telegram', admin, wrap(async (_req, res) => {
  if (BOT_TOKEN && !tgPollActive) {
    const wh = await tgJson('getWebhookInfo')
    if (wh?.ok && wh.result) {
      tgWebhookUrl = wh.result.url || null
      tgLastError = wh.result.last_error_message || null
      tgTransport = tgWebhookUrl ? 'webhook' : 'off'
    }
  }
  const links = await db.telegramLink.findMany({ orderBy: { createdAt: 'desc' }, take: 50 })
  res.json({
    configured: TG_ON,
    botUsername: BOT_NAME || null,
    botTokenSet: !!BOT_TOKEN,
    webhookSecretSet: !!cleanEnv(process.env.TELEGRAM_WEBHOOK_SECRET),
    transportMode: tgTransport,
    webhookUrl: tgWebhookUrl,
    lastError: tgLastError,
    linkedCount: links.length,
    links: links.map((l) => ({
      phone: l.phone,
      chatType: l.chatId.startsWith('web:') ? 'Web' : 'Telegram Chat',
      createdAt: l.createdAt,
    })),
    commands: BOT_COMMANDS,
  })
}))

app.post('/admin/telegram/polling', admin, wrap(async (_req, res) => {
  if (!BOT_TOKEN) return res.status(409).json({ error: 'TELEGRAM_NOT_CONFIGURED' })
  const del = await tgJson('deleteWebhook', { drop_pending_updates: false })
  if (!del?.ok) return res.status(502).json({ error: 'TELEGRAM_API_FAILED' })
  await tgJson('setMyCommands', { commands: BOT_COMMANDS })
  startTelegramPolling()
  res.json({ ok: true, transportMode: tgTransport })
}))

app.post('/admin/telegram/set-webhook', admin, wrap(async (req, res) => {
  const b = z.object({ webhookUrl: z.string().url().max(300) }).safeParse(req.body)
  if (!b.success || !isValidWebhookUrl(b.data.webhookUrl)) return res.status(400).json({ error: 'INVALID' })
  if (!TG_ON) return res.status(409).json({ error: 'TELEGRAM_NOT_CONFIGURED' })
  stopTelegramPolling()
  const whSecret = cleanEnv(process.env.TELEGRAM_WEBHOOK_SECRET)
  const ok = await tg('setWebhook', {
    url: b.data.webhookUrl,
    ...(whSecret ? { secret_token: whSecret } : {}),
    allowed_updates: ['message', 'callback_query'],
  })
  if (!ok) return res.status(502).json({ error: 'TELEGRAM_API_FAILED' })
  await tg('setMyCommands', { commands: BOT_COMMANDS })
  tgTransport = 'webhook'
  tgWebhookUrl = b.data.webhookUrl
  tgLastError = null
  res.json({ ok: true, transportMode: tgTransport })
}))

app.post('/auth/otp/resend', wrap(async (req, res) => {
  if (!isOtpOn()) return res.status(400).json({ error: 'OTP_OFF' })
  const b = z.object({ requestId: z.number().int() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const row = await db.otpRequest.findUnique({ where: { id: b.data.requestId } })
  if (!row || row.usedAt || row.expiresAt < new Date()) return res.status(400).json({ error: 'BAD_CODE' })
  if (row.chatId) {
    await issueCode(row, row.chatId)
    return res.json({ ok: true })
  }
  return res.status(409).json({ error: 'OPEN_TELEGRAM_FIRST' })
}))
app.post('/auth/reset', wrap(async (req, res) => {
  if (!isOtpOn()) return res.status(400).json({ error: 'OTP_OFF' })
  const b = z.object({ phone, requestId: z.number().int(), code: z.string().regex(/^\d{6}$/), password: z.string().min(6).max(100) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  if (!(await verifyOtp(b.data.phone, 'reset', b.data.requestId, b.data.code))) return res.status(400).json({ error: 'BAD_CODE' })
  const u = await db.user.findUnique({ where: { phone: b.data.phone } })
  if (!u) return res.status(400).json({ error: 'BAD_CODE' })
  await db.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(b.data.password, 10) } })
  await bumpTokenVersion(u.id)
  res.json({ ok: true })
}))

/* ---------- saved addresses ---------- */
app.get('/addresses', need(), wrap(async (req, res) => {
  res.json(await db.savedAddress.findMany({ where: { userId: me(req).id }, orderBy: { id: 'asc' } }))
}))
app.post('/addresses', need(), wrap(async (req, res) => {
  const b = z.object({ label: z.enum(['Home', 'Work', 'Family', 'Other']), note: z.string().trim().max(120).optional(), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  if ((await db.savedAddress.count({ where: { userId: me(req).id } })) >= 10) return res.status(409).json({ error: 'TOO_MANY_ADDRESSES' })
  res.status(201).json(await db.savedAddress.create({ data: { userId: me(req).id, label: b.data.label, note: b.data.note || null, lat: b.data.lat, lon: b.data.lon } }))
}))
app.delete('/addresses/:id', need(), wrap(async (req, res) => {
  const r = await db.savedAddress.deleteMany({ where: { id: pid(req), userId: me(req).id } })
  if (r.count === 0) return res.status(404).json({ error: 'NOT_FOUND' })
  res.json({ ok: true })
}))

/* ---------- push notifications ---------- */
app.get('/push/key', (_req, res) => res.json({ key: PUSH_ON ? VAPID_PUB : null }))
app.post('/push/subscribe', need(), wrap(async (req, res) => {
  const b = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(300), auth: z.string().max(100) }), lang: z.enum(['en', 'am']).default('en') }).safeParse(req.body)
  if (!b.success || !isValidWebhookUrl(b.data.endpoint)) return res.status(400).json({ error: 'INVALID' })
  const data = { userId: me(req).id, p256dh: b.data.keys.p256dh, auth: b.data.keys.auth, lang: b.data.lang }
  await db.pushSub.upsert({ where: { endpoint: b.data.endpoint }, update: data, create: { endpoint: b.data.endpoint, ...data } })
  res.json({ ok: true })
}))
app.post('/push/unsubscribe', need(), wrap(async (req, res) => {
  const b = z.object({ endpoint: z.string().max(1000) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  await db.pushSub.deleteMany({ where: { endpoint: b.data.endpoint, userId: me(req).id } })
  res.json({ ok: true })
}))
app.post('/push/test', need(), wrap(async (req, res) => {
  const subs = await db.pushSub.findMany({ where: { userId: me(req).id } })
  const r = await pushUser(me(req).id, { en: 'Push notifications are active 🔔', am: 'የማሳወቂያ መልዕክቶች በትክክል እየሰሩ ናቸው 🔔' }, undefined, { kind: 'test', tag: 'go-test' })
  res.json({
    ok: PUSH_ON && r.sent > 0,
    pushOn: PUSH_ON,
    keyPairValid: PUSH_ON,
    subscriptions: subs.length,
    sent: r.sent,
    failed: r.failed,
    lastError: r.lastError || (subs.length === 0 ? 'NO_BROWSER_SUBSCRIPTION' : lastPushError || null),
  })
}))

/* ---------- money records (Phase 2): who earned what, who handed in cash, who was paid ---------- */
async function computeMoney() {
  const [orders, sums, drivers, merchants] = await Promise.all([
    db.order.findMany({
      where: { status: 'DELIVERED', refunded: false },
      select: {
        driverId: true, merchantId: true, orderType: true, subtotal: true, deliveryFee: true, tip: true, platformCut: true,
        paymentMethod: true, paymentStatus: true, pointsDiscount: true,
        merchant: { select: { commissionPct: true, vertical: true } },
      },
    }),
    db.payout.groupBy({ by: ['kind', 'driverId', 'merchantId'], _sum: { amount: true } }),
    db.driver.findMany({ select: { id: true, name: true } }),
    db.merchant.findMany({ select: { id: true, name: true, vertical: true } }),
  ])
  const handed = new Map<number, number>(), paid = new Map<number, number>()
  for (const g of sums) {
    const n = g._sum.amount ?? 0
    if (g.kind === 'HANDIN' && g.driverId != null) handed.set(g.driverId, (handed.get(g.driverId) ?? 0) + n)
    if (g.kind === 'SHOP_PAYOUT' && g.merchantId != null) paid.set(g.merchantId, (paid.get(g.merchantId) ?? 0) + n)
  }
  const dRows = new Map<number, { id: number; name: string; deliveries: number; collected: number; driverKeeps: number; mustHandIn: number }>()
  const sRows = new Map<number, { id: number; name: string; orders: number; sales: number; commission: number; owed: number }>()
  const dName = new Map(drivers.map((d) => [d.id, d.name])), mName = new Map(merchants.map((m) => [m.id, m.name]))
  let ownerKeeps = 0, cutTotal = 0, commissionTotal = 0
  for (const o of orders) {
    const isErrand = (o as any).orderType === 'ERRAND' || o.merchant?.vertical === 'Errand'
    const x = splitOrder(o, isErrand ? 0 : o.merchant.commissionPct)
    ownerKeeps += x.ownerKeeps; cutTotal += x.cut; commissionTotal += x.commission
    if (o.driverId != null) {
      const d = dRows.get(o.driverId) ?? { id: o.driverId, name: dName.get(o.driverId) ?? '?', deliveries: 0, collected: 0, driverKeeps: 0, mustHandIn: 0 }
      d.deliveries++; d.collected += x.collected; d.driverKeeps += x.driverKeeps; d.mustHandIn += x.handIn
      dRows.set(o.driverId, d)
    }
    if (!isErrand) {
      const s = sRows.get(o.merchantId) ?? { id: o.merchantId, name: mName.get(o.merchantId) ?? '?', orders: 0, sales: 0, commission: 0, owed: 0 }
      s.orders++; s.sales += o.subtotal; s.commission += x.commission; s.owed += x.shopOwed
      sRows.set(o.merchantId, s)
    }
  }
  for (const id of handed.keys()) if (!dRows.has(id)) dRows.set(id, { id, name: dName.get(id) ?? '?', deliveries: 0, collected: 0, driverKeeps: 0, mustHandIn: 0 })
  for (const id of paid.keys()) if (!sRows.has(id)) sRows.set(id, { id, name: mName.get(id) ?? '?', orders: 0, sales: 0, commission: 0, owed: 0 })
  const driversOut = [...dRows.values()].map((d) => ({ ...d, handedIn: handed.get(d.id) ?? 0, toHandIn: d.mustHandIn - (handed.get(d.id) ?? 0) })).sort((a, b) => b.toHandIn - a.toHandIn)
  const shopsOut = [...sRows.values()].map((s) => ({ ...s, paidOut: paid.get(s.id) ?? 0, stillOwed: s.owed - (paid.get(s.id) ?? 0) })).sort((a, b) => b.stillOwed - a.stillOwed)
  return {
    drivers: driversOut, shops: shopsOut,
    totals: { ownerKeeps, platformCut: cutTotal, commission: commissionTotal, cashWithDrivers: driversOut.reduce((a, d) => a + d.toHandIn, 0), owedToShops: shopsOut.reduce((a, s) => a + s.stillOwed, 0) },
    names: { d: dName, m: mName },
  }
}

const refundList = async (take: number) => (await db.order.findMany({
  where: { refunded: true }, orderBy: [{ refundedAt: 'desc' }, { id: 'desc' }], take,
  select: { id: true, total: true, status: true, refundReason: true, refundedAt: true, merchant: { select: { name: true } } },
})).map((o) => ({ id: o.id, shop: o.merchant.name, total: o.total, reason: o.refundReason, at: o.refundedAt }))

function setSensitiveDownloadHeaders(res: Response, contentType: string, filename: string) {
  res.setHeader('Content-Type', contentType)
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.setHeader('Cache-Control', 'no-store, private')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('X-Content-Type-Options', 'nosniff')
}

async function loadStatementReportData() {
  const [m, payouts, refunds] = await Promise.all([
    computeMoney(),
    db.payout.findMany({ orderBy: { id: 'asc' }, take: 5000 }),
    refundList(1000),
  ])
  return {
    at: new Date().toISOString(),
    drivers: m.drivers,
    shops: m.shops,
    totals: m.totals,
    refunds,
    records: payouts.map((p) => ({
      id: p.id,
      kind: p.kind,
      amount: p.amount,
      note: p.note,
      at: p.createdAt,
      who: p.kind === 'HANDIN' ? m.names.d.get(p.driverId ?? -1) ?? '?' : m.names.m.get(p.merchantId ?? -1) ?? '?',
    })),
  }
}

// Everything in one list for the downloadable money statement (JSON, Excel .xlsx, and PDF .pdf).
app.get('/admin/statement', admin, wrap(async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, private')
  res.setHeader('Pragma', 'no-cache')
  res.json(await loadStatementReportData())
}))

app.get('/admin/statement.xlsx', admin, wrap(async (req, res) => {
  const s = await loadStatementReportData()
  const dt = new Date().toISOString().slice(0, 10)
  const buf = buildXlsxWorkbook([
    {
      name: 'Summary',
      rows: [
        ['GO DELIVERY Money Statement', 'Birr (ETB)'],
        ['Generated At (UTC)', s.at],
        ['Owner Keeps (Commission + Platform Cut)', s.totals.ownerKeeps],
        ['Restaurant Commission', s.totals.commission],
        ['Platform Delivery Share', s.totals.platformCut],
        ['Cash Drivers Still Hold', s.totals.cashWithDrivers],
        ['Still Owed to Restaurants', s.totals.owedToShops],
      ],
    },
    {
      name: 'Drivers',
      rows: [
        ['Driver', 'Deliveries', 'Cash Collected', 'Driver Keeps', 'Must Hand In', 'Handed In', 'Still To Hand In'],
        ...s.drivers.map((d) => [d.name, d.deliveries, d.collected, d.driverKeeps, d.mustHandIn, d.handedIn, d.toHandIn]),
      ],
    },
    {
      name: 'Restaurants',
      rows: [
        ['Restaurant', 'Orders', 'Sales', 'Our Commission', 'Should Get', 'Paid Out', 'Still Owed'],
        ...s.shops.map((x) => [x.name, x.orders, x.sales, x.commission, x.owed, x.paidOut, x.stillOwed]),
      ],
    },
    {
      name: 'Payout Records',
      rows: [
        ['ID', 'Date', 'Type', 'Who', 'Amount ETB', 'Note'],
        ...s.records.map((p) => [
          p.id,
          new Date(p.at).toISOString().slice(0, 16).replace('T', ' '),
          p.kind === 'HANDIN' ? 'Driver Hand-in' : 'Paid Restaurant',
          p.who,
          p.amount,
          p.note || '',
        ]),
      ],
    },
    {
      name: 'Refunds',
      rows: [
        ['Order #', 'When', 'Restaurant', 'Amount ETB', 'Reason'],
        ...s.refunds.map((x) => [
          `#${x.id}`,
          x.at ? new Date(x.at).toISOString().slice(0, 16).replace('T', ' ') : '-',
          x.shop,
          x.total,
          x.reason || '',
        ]),
      ],
    },
  ])
  log('info', 'admin_statement_xlsx', { admin: me(req).id })
  setSensitiveDownloadHeaders(res, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `go-delivery-statement-${dt}.xlsx`)
  res.send(buf)
}))

app.get('/admin/statement.pdf', admin, wrap(async (req, res) => {
  const s = await loadStatementReportData()
  const dt = new Date().toISOString().slice(0, 10)
  const pdf = buildPdfReport({
    title: 'GO DELIVERY - Money Statement',
    subtitle: `Durame, Ethiopia | Generated ${s.at.slice(0, 19).replace('T', ' ')} UTC`,
    kpis: [
      { label: 'Owner Keeps', value: `ETB ${Math.round(s.totals.ownerKeeps)}` },
      { label: 'Commission', value: `ETB ${Math.round(s.totals.commission)}` },
      { label: 'Cash With Drivers', value: `ETB ${Math.round(s.totals.cashWithDrivers)}` },
      { label: 'Owed to Shops', value: `ETB ${Math.round(s.totals.owedToShops)}` },
    ],
    sections: [
      {
        title: 'Drivers Settlement',
        headers: ['Driver', 'Trips', 'Collected', 'Keeps', 'Must Hand In', 'Handed In', 'Remaining'],
        colWidths: [105, 42, 70, 70, 78, 72, 86],
        rows: s.drivers.map((d) => [d.name, d.deliveries, `ETB ${d.collected}`, `ETB ${d.driverKeeps}`, `ETB ${d.mustHandIn}`, `ETB ${d.handedIn}`, `ETB ${d.toHandIn}`]),
      },
      {
        title: 'Restaurants Settlement',
        headers: ['Restaurant', 'Orders', 'Sales', 'Comm.', 'Should Get', 'Paid Out', 'Still Owed'],
        colWidths: [115, 44, 72, 64, 76, 72, 80],
        rows: s.shops.map((x) => [x.name, x.orders, `ETB ${x.sales}`, `ETB ${x.commission}`, `ETB ${x.owed}`, `ETB ${x.paidOut}`, `ETB ${x.stillOwed}`]),
      },
      {
        title: 'Payout & Hand-In Records',
        headers: ['ID', 'Date', 'Type', 'Who', 'Amount', 'Note'],
        colWidths: [34, 92, 90, 110, 72, 125],
        rows: s.records.slice(-120).map((p) => [
          `#${p.id}`,
          new Date(p.at).toISOString().slice(0, 16).replace('T', ' '),
          p.kind === 'HANDIN' ? 'Hand-in' : 'Shop payout',
          p.who,
          `ETB ${p.amount}`,
          p.note || '-',
        ]),
      },
      {
        title: 'Refunded Orders',
        headers: ['Order', 'Date', 'Restaurant', 'Amount', 'Reason'],
        colWidths: [55, 100, 130, 75, 163],
        rows: s.refunds.map((r) => [
          `#${r.id}`,
          r.at ? new Date(r.at).toISOString().slice(0, 16).replace('T', ' ') : '-',
          r.shop,
          `ETB ${r.total}`,
          r.reason || '-',
        ]),
      },
    ],
  })
  log('info', 'admin_statement_pdf', { admin: me(req).id })
  setSensitiveDownloadHeaders(res, 'application/pdf', `go-delivery-statement-${dt}.pdf`)
  res.send(pdf)
}))

app.get('/admin/money', admin, wrap(async (req, res) => {
  const rng = parseRangeQuery(req.query, 180)
  const dateWhere = { gte: new Date(rng.fromMs), lte: new Date(rng.toMs) }
  const [m, recent, refunds] = await Promise.all([
    computeMoney(),
    db.payout.findMany({ where: { createdAt: dateWhere }, orderBy: { id: 'desc' }, take: 200 }),
    db.order.findMany({
      where: { refunded: true, refundedAt: dateWhere },
      orderBy: [{ refundedAt: 'desc' }, { id: 'desc' }],
      take: 200,
      select: { id: true, total: true, status: true, refundReason: true, refundedAt: true, merchant: { select: { name: true } } },
    }),
  ])
  res.json({
    range: { from: rng.fromStr, to: rng.toStr, days: rng.days },
    drivers: m.drivers, shops: m.shops, totals: m.totals,
    refunds: refunds.map((o) => ({ id: o.id, shop: o.merchant.name, total: o.total, reason: o.refundReason, at: o.refundedAt })),
    recent: recent.map((p) => ({
      id: p.id, kind: p.kind, amount: p.amount, note: p.note, at: p.createdAt,
      who: p.kind === 'HANDIN' ? m.names.d.get(p.driverId ?? -1) ?? '?' : m.names.m.get(p.merchantId ?? -1) ?? '?',
    })),
  })
}))

app.post('/admin/payouts', admin, wrap(async (req, res) => {
  const b = z.object({
    kind: z.enum(['HANDIN', 'SHOP_PAYOUT']), driverId: z.number().int().positive().optional(), merchantId: z.number().int().positive().optional(),
    amount: z.number().int().min(1).max(10_000_000), note: z.string().trim().max(120).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const { kind, amount } = b.data
  const driverId = kind === 'HANDIN' ? b.data.driverId : undefined
  const merchantId = kind === 'SHOP_PAYOUT' ? b.data.merchantId : undefined
  if ((kind === 'HANDIN' && !driverId) || (kind === 'SHOP_PAYOUT' && !merchantId)) return res.status(400).json({ error: 'INVALID' })
  const m = await computeMoney()
  const left = kind === 'HANDIN' ? m.drivers.find((d) => d.id === driverId)?.toHandIn : m.shops.find((s) => s.id === merchantId)?.stillOwed
  if (left === undefined) return res.status(404).json({ error: 'NOT_FOUND' })
  if (amount > left) return res.status(409).json({ error: 'MORE_THAN_OWED', left })
  const dup = await db.payout.findFirst({ where: { kind, driverId: driverId ?? null, merchantId: merchantId ?? null, amount, createdAt: { gte: new Date(Date.now() - 60000) } } })
  if (dup) return res.status(409).json({ error: 'DUPLICATE' })
  const p = await db.payout.create({ data: { kind, driverId: driverId ?? null, merchantId: merchantId ?? null, amount, note: b.data.note || null, createdBy: me(req).id } })
  log('info', 'admin_payout', { admin: me(req).id, kind, driver: driverId, merchant: merchantId, amount })
  res.status(201).json(p)
}))

/* ---------- Android APK release & download ---------- */
const downloadsDir = path.resolve(__dirname, '../downloads')
const APK_PUBLIC_NAME = 'GO-DELIVERY-Durame.apk'
const resolveApkPath = () => {
  const target = path.resolve(downloadsDir, 'go-delivery.apk')
  if (!target.startsWith(downloadsDir + path.sep)) throw httpErr(400, 'INVALID')
  return target
}
async function getApkInfo() {
  const apkPath = resolveApkPath()
  let fileSizeBytes: number | null = null
  try {
    const st = fsSync.statSync(apkPath)
    if (st.isFile() && st.size > 0) fileSizeBytes = st.size
  } catch { /* no local apk yet */ }
  const cfg = await db.appConfig.findUnique({ where: { key: 'apkUrl' } }).catch(() => null)
  const configuredUrl = (cfg?.value && cfg.value.trim()) || cleanEnv(process.env.APK_DOWNLOAD_URL) || null
  const validExternal = configuredUrl && isValidWebhookUrl(configuredUrl) ? configuredUrl : null
  const source = fileSizeBytes ? 'file' : validExternal ? 'url' : null
  const available = !!source
  return {
    available,
    source,
    downloadUrl: available ? '/download/go-delivery.apk' : null,
    configuredUrl: validExternal,
    filename: APK_PUBLIC_NAME,
    version: APP_VERSION,
    fileSizeBytes,
  }
}

app.get('/app/download-info', wrap(async (_req, res) => {
  res.json(await getApkInfo())
}))

app.get('/download/go-delivery.apk', wrap(async (_req, res) => {
  const apkPath = resolveApkPath()
  let hasFile = false
  try {
    const st = fsSync.statSync(apkPath)
    hasFile = st.isFile() && st.size > 0
  } catch { hasFile = false }
  if (hasFile) {
    res.setHeader('Content-Type', 'application/vnd.android.package-archive')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    return res.download(apkPath, APK_PUBLIC_NAME)
  }
  const info = await getApkInfo()
  if (info.configuredUrl) {
    return res.redirect(302, info.configuredUrl)
  }
  return res.status(404).json({ error: 'APK_NOT_UPLOADED' })
}))

app.patch('/admin/apk', admin, wrap(async (req, res) => {
  const b = z.object({ apkUrl: z.string().trim().max(500) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  if (!b.data.apkUrl) {
    await db.appConfig.deleteMany({ where: { key: 'apkUrl' } })
  } else {
    if (!isValidWebhookUrl(b.data.apkUrl)) return res.status(400).json({ error: 'INVALID' })
    await db.appConfig.upsert({ where: { key: 'apkUrl' }, update: { value: b.data.apkUrl }, create: { key: 'apkUrl', value: b.data.apkUrl } })
  }
  res.json(await getApkInfo())
}))

app.post(
  '/admin/apk/upload',
  admin,
  express.raw({ type: ['application/vnd.android.package-archive', 'application/octet-stream'], limit: '85mb' }),
  wrap(async (req, res) => {
    const buf = req.body
    if (!Buffer.isBuffer(buf) || buf.length < 128) return res.status(400).json({ error: 'INVALID_APK' })
    // Every genuine Android APK is a ZIP archive starting with PK\x03\x04, containing ZIP EOCD and AndroidManifest.xml + classes.dex/resources.arsc
    const hasZipHead = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04
    const hasEocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])) > 0
    const hasAndroidPkgEntries = buf.includes('AndroidManifest.xml') && (buf.includes('classes.dex') || buf.includes('resources.arsc'))
    if (!hasZipHead || !hasEocd || !hasAndroidPkgEntries) {
      return res.status(400).json({ error: 'INVALID_APK' })
    }
    await fs.mkdir(downloadsDir, { recursive: true })
    const apkPath = resolveApkPath()
    const tmpPath = `${apkPath}.tmp`
    await fs.writeFile(tmpPath, buf)
    await fs.rename(tmpPath, apkPath)
    log('info', 'admin_apk_uploaded', { admin: me(req).id, size: buf.length })
    res.json({ ok: true, ...(await getApkInfo()) })
  })
)

app.delete('/admin/apk', admin, wrap(async (_req, res) => {
  const apkPath = resolveApkPath()
  await fs.unlink(apkPath).catch(() => {})
  await db.appConfig.deleteMany({ where: { key: 'apkUrl' } })
  res.json({ ok: true, ...(await getApkInfo()) })
}))

/* ---------- Inquiries & Requests (Feedback, Partner, Rider, Support) ---------- */
app.use('/inquiries', (req, res, next) => (req.method === 'POST' ? next() : next()))
const inquiryLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 8 })
app.post('/inquiries', inquiryLimiter, wrap(async (req, res) => {
  const b = z.object({
    kind: z.enum(['Customer Support', 'Merchant Partnership', 'Become a Rider', 'General Feedback']),
    name: z.string().trim().min(2).max(80),
    phone,
    email: z.string().trim().email().max(120).optional().or(z.literal('')),
    message: z.string().trim().min(4).max(1500),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID', details: b.error.flatten() })
  const row = await db.inquiry.create({
    data: {
      kind: b.data.kind,
      name: b.data.name,
      phone: b.data.phone,
      email: b.data.email || null,
      message: b.data.message,
      status: 'OPEN',
    },
  })
  const delivery = await notifyInquiryChannels(row)
  res.status(201).json({ ok: true, id: row.id, emailed: delivery.emailed, telegramSent: delivery.telegramSent })
}))

app.get('/admin/inquiries', admin, wrap(async (_req, res) => {
  const [items, openCount, adminChats] = await Promise.all([
    db.inquiry.findMany({ orderBy: { id: 'desc' }, take: 200 }),
    db.inquiry.count({ where: { status: 'OPEN' } }),
    getAdminTelegramChatIds(),
  ])
  res.json({
    items,
    openCount,
    notifyEmail: getAdminNotifyEmail(),
    smtpConfigured: !!getSmtpConfig(),
    adminTelegramLinked: adminChats.length > 0,
  })
}))

app.post('/admin/inquiries/test-email', admin, wrap(async (_req, res) => {
  const to = getAdminNotifyEmail()
  const r = await sendAdminEmailDetailed(
    '[GO DELIVERY] Test Email Notification',
    `This is a test notification from GO DELIVERY.\nRecipient: ${to}\nTime: ${new Date().toISOString()}`,
    `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:18px;background:#f8fafc;color:#0f172a;border-radius:12px"><div style="background:#174EA6;color:#fff;padding:12px 16px;border-radius:10px 10px 0 0"><strong>GO DELIVERY — Email Forwarding Active</strong></div><div style="background:#fff;padding:16px;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 10px 10px"><p style="margin:0 0 8px">Your server email forwarding is working.</p><p style="margin:0;color:#64748b;font-size:13px">Recipient: ${escHtml(to)}</p></div></div>`
  )
  if (!r.ok) {
    return res.status(400).json({ ok: false, error: r.error || 'EMAIL_FAILED', notifyEmail: to })
  }
  res.json({ ok: true, notifyEmail: to })
}))

app.patch('/admin/inquiries/:id', admin, wrap(async (req, res) => {
  const b = z.object({
    status: z.enum(['OPEN', 'REVIEWED', 'RESOLVED']).optional(),
    adminNote: z.string().trim().max(500).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const data: Record<string, any> = {}
  if (b.data.status !== undefined) data.status = b.data.status
  if (b.data.adminNote !== undefined) data.adminNote = b.data.adminNote || null
  const updated = await db.inquiry.update({ where: { id }, data })
  adminEmit('inquiry.updated', { id: updated.id, status: updated.status })
  res.json(updated)
}))

async function collectOrganizedBackup() {
  const [cities, zones, users, merchants, items, drivers, orders, orderItems, settings, addresses, payouts, reviews, inquiries, referrals, pointTxs, visitors] = await Promise.all([
    db.city.findMany(), db.zone.findMany(), db.user.findMany({ select: { id: true, name: true, phone: true, role: true, points: true, referralCode: true, createdAt: true } }),
    db.merchant.findMany(), db.menuItem.findMany(), db.driver.findMany(), db.order.findMany({ orderBy: { id: 'asc' } }), db.orderItem.findMany(), db.setting.findMany(), db.savedAddress.findMany(), db.payout.findMany({ orderBy: { id: 'asc' } }), db.review.findMany({ orderBy: { id: 'asc' } }),
    db.inquiry.findMany({ orderBy: { id: 'desc' }, take: 500 }), db.referral.findMany({ orderBy: { id: 'asc' } }), db.pointTx.findMany({ orderBy: { id: 'asc' } }), getVisitorSummary(MAX_HISTORY_DAYS),
  ])
  const userMap = new Map(users.map((u) => [u.id, u]))
  const merMap = new Map(merchants.map((m) => [m.id, m.name]))
  const drvMap = new Map(drivers.map((d) => [d.id, d.name]))
  const zoneMap = new Map(zones.map((z) => [z.id, z.name]))
  const cleanOrders = orders.map((o) => {
    const u = userMap.get(o.userId)
    return {
      ...noPin(o),
      customerName: u?.name ?? null,
      customerPhone: u?.phone ?? null,
      merchantName: merMap.get(o.merchantId) ?? null,
      zoneName: zoneMap.get(o.zoneId) ?? null,
      driverName: o.driverId ? (drvMap.get(o.driverId) ?? null) : null,
    }
  })
  const deliveredOrders = cleanOrders.filter((o) => o.status === 'DELIVERED' && !o.refunded)
  return {
    version: APP_VERSION,
    at: new Date().toISOString(),
    summary: {
      totalOrders: cleanOrders.length,
      deliveredOrders: deliveredOrders.length,
      cancelledOrders: cleanOrders.filter((o) => o.status === 'CANCELLED').length,
      deliveredSalesEtb: deliveredOrders.reduce((s, o) => s + o.subtotal, 0),
      totalUsers: users.length,
      totalShops: merchants.length,
      totalDrivers: drivers.length,
      totalInquiries: inquiries.length,
      totalReferrals: referrals.length,
      totalPointTxs: pointTxs.length,
      visitors,
    },
    cities,
    zones,
    users,
    merchants,
    items,
    drivers,
    orders: cleanOrders,
    orderItems,
    settings,
    addresses,
    payouts,
    reviews,
    inquiries,
    referrals,
    pointTxs,
  }
}

// An organized copy of the important data for the admin to download (no password hashes, no push keys, no login codes, no PINs).
app.get('/admin/backup', admin, wrap(async (req, res) => {
  const payload = await collectOrganizedBackup()
  log('info', 'admin_backup', { admin: me(req).id })
  setSensitiveDownloadHeaders(res, 'application/json; charset=utf-8', `go-delivery-backup-${new Date().toISOString().slice(0, 10)}.json`)
  res.send(JSON.stringify(payload, null, 2))
}))

app.get('/admin/export.xlsx', admin, wrap(async (req, res) => {
  const data = await collectOrganizedBackup()
  const dt = new Date().toISOString().slice(0, 10)
  const vis = data.summary.visitors
  const zoneMap = new Map(data.zones.map((z) => [z.id, z.name]))
  const itemsByOrder = new Map<number, string[]>()
  for (const it of data.orderItems) {
    const arr = itemsByOrder.get(it.orderId) || []
    arr.push(`${it.qty}x ${it.name}`)
    itemsByOrder.set(it.orderId, arr)
  }
  const buf = buildXlsxWorkbook([
    {
      name: 'Summary',
      rows: [
        ['Metric', 'Value'],
        ['Generated At (UTC)', data.at],
        ['App Version', data.version],
        ['Total Orders', data.summary.totalOrders],
        ['Delivered Orders', data.summary.deliveredOrders],
        ['Cancelled Orders', data.summary.cancelledOrders],
        ['Delivered Sales (ETB)', data.summary.deliveredSalesEtb],
        ['Total Visitors (Unique)', vis.totalUnique],
        ['Total Visits (All Time)', vis.totalVisits],
        ['Last Visit At (UTC)', vis.lastVisitAt || 'Never'],
        ['Users Count', data.summary.totalUsers],
        ['Shops Count', data.summary.totalShops],
        ['Drivers Count', data.summary.totalDrivers],
      ],
    },
    {
      name: 'Orders',
      rows: [
        ['Order #', 'Created At', 'Status', 'Payment', 'Shop', 'Zone', 'Customer', 'Phone', 'Driver', 'Subtotal ETB', 'Delivery Fee ETB', 'Tip ETB', 'Total ETB', 'Refunded', 'Items', 'Delivery Note'],
        ...data.orders.map((o: any) => [
          `#${o.id}`,
          o.createdAt ? new Date(o.createdAt).toISOString().slice(0, 16).replace('T', ' ') : '',
          o.status,
          o.paymentMethod || 'CASH',
          o.merchantName || '',
          o.zoneName || '',
          o.customerName || '',
          o.customerPhone || '',
          o.driverName || '',
          o.subtotal,
          o.deliveryFee,
          o.tip,
          o.total,
          o.refunded ? 'Yes' : 'No',
          (itemsByOrder.get(o.id) || []).join('; '),
          o.deliveryNote || '',
        ]),
      ],
    },
    {
      name: 'Restaurants',
      rows: [
        ['ID', 'Shop Name', 'Category', 'Zone', 'Address', 'Approved', 'Active', 'Commission %'],
        ...data.merchants.map((m: any) => [m.id, m.name, m.vertical, zoneMap.get(m.zoneId) || '', m.address || '', m.approved ? 'Yes' : 'No', m.active ? 'Yes' : 'No', m.commissionPct]),
      ],
    },
    {
      name: 'Drivers',
      rows: [
        ['ID', 'Name', 'Vehicle', 'Zone', 'Status', 'Last Seen'],
        ...data.drivers.map((d: any) => [d.id, d.name, d.vehicle, zoneMap.get(d.zoneId) || '', d.status, d.lastSeen ? new Date(d.lastSeen).toISOString().slice(0, 16).replace('T', ' ') : 'Never']),
      ],
    },
    {
      name: 'Customers & Staff',
      rows: [
        ['ID', 'Name', 'Phone', 'Role', 'GO Points', 'Referral Code', 'Joined'],
        ...data.users.map((u: any) => [u.id, u.name, u.phone, u.role, u.points ?? 0, u.referralCode || '', u.createdAt ? new Date(u.createdAt).toISOString().slice(0, 16).replace('T', ' ') : '']),
      ],
    },
    {
      name: 'Visitors',
      rows: [
        ['Visited At (UTC)', 'Channel'],
        ...(vis.recent || []).map((rv: any) => [rv.at, rv.mode === 'app' ? 'Installed App' : 'Website']),
      ],
    },
    {
      name: 'Inquiries',
      rows: [
        ['ID', 'Date', 'Category', 'Status', 'Name', 'Phone', 'Email', 'Message', 'Admin Note'],
        ...data.inquiries.map((q: any) => [q.id, q.createdAt ? new Date(q.createdAt).toISOString().slice(0, 16).replace('T', ' ') : '', q.kind, q.status, q.name, q.phone, q.email || '', q.message, q.adminNote || '']),
      ],
    },
  ])
  log('info', 'admin_export_xlsx', { admin: me(req).id })
  setSensitiveDownloadHeaders(res, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `go-delivery-report-${dt}.xlsx`)
  res.send(buf)
}))

app.get('/admin/export.pdf', admin, wrap(async (req, res) => {
  const data = await collectOrganizedBackup()
  const dt = new Date().toISOString().slice(0, 10)
  const vis = data.summary.visitors
  const zoneMap = new Map(data.zones.map((z) => [z.id, z.name]))
  const itemsByOrder = new Map<number, string[]>()
  for (const it of data.orderItems) {
    const arr = itemsByOrder.get(it.orderId) || []
    arr.push(`${it.qty}x ${it.name}`)
    itemsByOrder.set(it.orderId, arr)
  }
  const pdf = buildPdfReport({
    title: 'GO DELIVERY - Organized Report',
    subtitle: `Durame, Ethiopia | Generated ${data.at.slice(0, 19).replace('T', ' ')} UTC | v${data.version}`,
    kpis: [
      { label: 'Total Orders', value: String(data.summary.totalOrders) },
      { label: 'Delivered Sales', value: `ETB ${Math.round(data.summary.deliveredSalesEtb)}` },
      { label: 'Unique Visitors', value: `${vis.totalUnique} (${vis.totalVisits} visits)` },
      { label: 'Active Shops / Riders', value: `${data.summary.totalShops} / ${data.summary.totalDrivers}` },
    ],
    sections: [
      {
        title: `Orders (${data.orders.length})`,
        headers: ['Order', 'Date', 'Status', 'Shop', 'Customer', 'Driver', 'Items', 'Total'],
        colWidths: [34, 68, 56, 80, 92, 65, 78, 50],
        rows: data.orders.slice(-200).map((o: any) => [
          `#${o.id}`,
          o.createdAt ? new Date(o.createdAt).toISOString().slice(5, 16).replace('T', ' ') : '',
          o.status,
          o.merchantName || '',
          `${o.customerName || ''} ${o.customerPhone ? '(' + o.customerPhone + ')' : ''}`.trim(),
          o.driverName || '-',
          (itemsByOrder.get(o.id) || []).join(', '),
          `ETB ${Math.round(o.total)}`,
        ]),
      },
      {
        title: `Restaurants & Shops (${data.merchants.length})`,
        headers: ['ID', 'Name', 'Category', 'Zone', 'Status', 'Fee %'],
        colWidths: [32, 150, 88, 115, 78, 60],
        rows: data.merchants.map((m: any) => [
          `#${m.id}`,
          m.name,
          m.vertical,
          zoneMap.get(m.zoneId) || '',
          m.approved && m.active ? 'Live' : 'Paused',
          `${m.commissionPct}%`,
        ]),
      },
      {
        title: `Recent Visits (Last: ${vis.lastVisitAt ? vis.lastVisitAt.slice(0, 16).replace('T', ' ') : 'None'})`,
        headers: ['Visited At (UTC)', 'Channel'],
        colWidths: [280, 243],
        rows: (vis.recent || []).slice(0, 20).map((rv: any) => [
          rv.at ? rv.at.slice(0, 19).replace('T', ' ') : '',
          rv.mode === 'app' ? 'Installed App' : 'Website',
        ]),
      },
      {
        title: `Inquiries & Feedback (${data.inquiries.length})`,
        headers: ['ID', 'Category', 'Status', 'Contact', 'Message'],
        colWidths: [32, 105, 65, 130, 191],
        rows: data.inquiries.slice(0, 60).map((q: any) => [
          `#${q.id}`,
          q.kind,
          q.status,
          `${q.name} (${q.phone})`,
          q.message,
        ]),
      },
    ],
  })
  log('info', 'admin_export_pdf', { admin: me(req).id })
  setSensitiveDownloadHeaders(res, 'application/pdf', `go-delivery-report-${dt}.pdf`)
  res.send(pdf)
}))

app.get('/health', wrap(async (_req, res) => {
  try { await db.$queryRaw`SELECT 1`; res.json({ ok: true }) } catch { res.status(503).json({ ok: false, error: 'DATABASE_DOWN' }) }
}))
const assetsDir = path.resolve(__dirname, 'assets')
app.use('/assets', express.static(assetsDir, { maxAge: '365d', immutable: true }))
const webDir = path.resolve(__dirname, '../web')
app.get('/.well-known/assetlinks.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'public, max-age=300')
  res.sendFile(path.join(webDir, '.well-known', 'assetlinks.json'))
})
app.use(express.static(webDir))
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  if (err?.status && err.status < 500) {
    return res.status(err.status).json({ error: err.message })
  }
  if (isDbConnectivityError(err)) {
    log('error', 'db_unavailable', { method: req.method, path: req.path, err: String(err?.message || err) })
    return res.status(503).json({ error: 'DATABASE_DOWN' })
  }
  log('error', 'unhandled', { method: req.method, path: req.path, err: String(err?.message || err), stack: String(err?.stack || '').split('\n').slice(0, 4).join(' | ') })
  res.status(500).json({ error: 'SERVER_ERROR' })
})
process.on('unhandledRejection', (e) => log('error', 'unhandledRejection', { err: String(e) }))
process.on('uncaughtException', (e) => log('error', 'uncaughtException', { err: String(e) }))
async function seedDurameCatalogSpots(cityId: number, z1Id: number, z2Id: number) {
  const existing = await db.merchant.findMany({ where: { cityId }, include: { items: true } })
  const byName = new Map(existing.map((m) => [m.name, m]))
  for (const s of DURAME_FOOD_CATALOG) {
    const zoneId = s.zoneName === 'Durame North' ? z2Id : z1Id
    let mer = byName.get(s.name)
    if (!mer) {
      const created = await db.merchant.create({
        data: { cityId, zoneId, name: s.name, vertical: s.vertical, lat: s.lat, lon: s.lon, address: s.address, commissionPct: 8, active: true, approved: true },
      })
      for (const it of s.items) {
        await db.menuItem.create({
          data: {
            merchantId: created.id,
            name: it.name,
            priceEtb: it.priceEtb,
            optionsJson: it.options?.length ? JSON.stringify(it.options) : null,
            available: true,
            approved: true,
          },
        })
      }
    } else if (!mer.items.length) {
      for (const it of s.items) {
        await db.menuItem.create({
          data: {
            merchantId: mer.id,
            name: it.name,
            priceEtb: it.priceEtb,
            optionsJson: it.options?.length ? JSON.stringify(it.options) : null,
            available: true,
            approved: true,
          },
        })
      }
    }
  }
}

async function ensureExtraCatalog() {
  try {
    const city = await db.city.findFirst({ where: { name: 'Durame' } })
    if (!city) return
    const zones = await db.zone.findMany({ where: { cityId: city.id }, orderBy: { id: 'asc' } })
    if (!zones.length) return
    const z1 = zones[0].id
    const z2 = zones[1]?.id ?? z1
    await seedDurameCatalogSpots(city.id, z1, z2)
  } catch (e) {
    log('warn', 'ensureExtraCatalog_failed', { err: String(e) })
  }
}

const isAiStudioPreview = Boolean(process.env.APPLET_ID || process.env.CONTROL_PLANE_API_DIR)

async function ensureDurameDatabase() {
  try {
    if (isMockDatabase() || !process.env.DATABASE_URL) {
      await loadTokenVersions()
      await ensureExtraCatalog()
      return
    }
    try {
      if (isAiStudioPreview) {
        await Promise.race([
          db.$queryRaw`SELECT 1`,
          new Promise((_, reject) => setTimeout(() => reject(new Error('DB_CONNECT_TIMEOUT')), 15000)),
        ])
      } else {
        await db.$queryRaw`SELECT 1`
      }
    try {
      await Promise.all([
        db.setting.findMany(),
        db.dispatchOffer.count(),
        db.telegramLink.count(),
        db.notice.count(),
        db.review.count(),
        db.inquiry.count(),
        db.appConfig.count(),
        db.orderPinHistory.count(),
        db.referral.count(),
        db.pointTx.count(),
        db.user.findFirst({ select: { id: true, referralCode: true, referredById: true, points: true } }),
        db.merchant.findFirst({ select: { id: true, pausedUntil: true, imageUrl: true } }),
        db.menuItem.findFirst({ select: { id: true, optionsJson: true, imageUrl: true } }),
        db.order.findFirst({ select: { id: true, orderType: true, pinSmsStatus: true, pinAttempts: true, prepMinutes: true, prepReadyAt: true, paymentMethod: true, paymentStatus: true, paymentRef: true, paymentProof: true, paymentVerifiedAt: true, paymentVerifiedById: true, pickupLat: true, pickupLon: true, pickupAddress: true, errandTitle: true, errandDetails: true, receiverName: true, receiverPhone: true, scheduledFor: true, pointsUsed: true, pointsDiscount: true, surgeFee: true } }),
        db.dispatchOffer.findFirst({ select: { id: true, wave: true } }),
      ])
    } catch (schemaErr: any) {
      const code = String(schemaErr?.code || '')
      const msg = String(schemaErr?.message || '')
      if (code === 'P2021' || code === 'P2022' || /does not exist|relation .* does not exist/i.test(msg)) {
        log('info', 'prisma_db_push_start')
        const execFileAsync = promisify(execFile)
        const prismaBin = path.resolve(__dirname, '../node_modules/.bin/prisma')
        await execFileAsync(prismaBin, ['db', 'push', '--skip-generate', '--accept-data-loss'], { env: process.env, timeout: 45000 })
        log('info', 'prisma_db_push_done')
      } else {
        throw schemaErr
      }
    }
    await loadTokenVersions()

    const defaults: Array<[string, number]> = [
      ['feeBase', MIN_STARTING_FEE],
      ['feeBaseKm', 1],
      ['feePerKm', 10],
      ['platformCut', 5],
      ['autoAccept', 1],
      ['askDriverFirst', 1],
      ['surgeActive', 0],
      ['surgeFee', 15],
    ]
    for (const [key, value] of defaults) {
      const cur = await db.setting.findUnique({ where: { key } })
      if (!cur) await db.setting.create({ data: { key, value } })
      else if (key === 'feeBase' && cur.value < MIN_STARTING_FEE) await db.setting.update({ where: { key }, data: { value: MIN_STARTING_FEE } })
    }

    const city = await db.city.upsert({
      where: { name: 'Durame' },
      update: { brand: 'GO DELIVERY', live: true, lat: 7.236, lon: 37.902 },
      create: { name: 'Durame', brand: 'GO DELIVERY', live: true, lat: 7.236, lon: 37.902 },
    })

    const ensureZone = async (name: string, minFee: number) => {
      const existing = await db.zone.findFirst({ where: { cityId: city.id, name } })
      if (!existing) {
        return db.zone.create({ data: { cityId: city.id, name, maxRadiusKm: DURAME_ORDER_RADIUS_KM, baseFee: minFee } })
      }
      const nextRadius = Math.max(DURAME_ORDER_RADIUS_KM, existing.maxRadiusKm)
      const nextFee = Math.max(MIN_STARTING_FEE, minFee, existing.baseFee)
      if (nextRadius !== existing.maxRadiusKm || nextFee !== existing.baseFee) {
        return db.zone.update({ where: { id: existing.id }, data: { maxRadiusKm: nextRadius, baseFee: nextFee } })
      }
      return existing
    }
    const z1 = await ensureZone('Durame Central', 30)
    const z2 = await ensureZone('Durame North', 35)

    const envAdminPw = cleanEnv(process.env.ADMIN_INIT_PASSWORD)
    const existingAdmin = await db.user.findUnique({ where: { phone: ADMIN_PHONE } })
    if (envAdminPw) {
      const hash = await bcrypt.hash(envAdminPw, 10)
      await db.user.upsert({
        where: { phone: ADMIN_PHONE },
        update: { role: 'ADMIN', passwordHash: hash },
        create: { name: 'Durame Admin', phone: ADMIN_PHONE, passwordHash: hash, role: 'ADMIN' },
      })
    } else if (!existingAdmin) {
      await db.user.create({ data: { name: 'Durame Admin', phone: ADMIN_PHONE, passwordHash: '', role: 'ADMIN' } })
      console.warn(`[AI Studio] Admin account (${ADMIN_PHONE}) awaiting first-run password setup`)
    } else if (existingAdmin.role !== 'ADMIN') {
      await db.user.update({ where: { id: existingAdmin.id }, data: { role: 'ADMIN' } })
    }

    const drvCount = await db.driver.count({ where: { cityId: city.id } })
    if (drvCount === 0) {
      await db.driver.create({ data: { cityId: city.id, zoneId: z1.id, name: 'Abebe T.', vehicle: 'Motorbike', status: 'AVAILABLE', lat: 7.236, lon: 37.902, lastSeen: new Date() } })
      await db.driver.create({ data: { cityId: city.id, zoneId: z1.id, name: 'Dawit M.', vehicle: 'Bicycle', status: 'AVAILABLE', lat: 7.235, lon: 37.901, lastSeen: new Date() } })
    }

    const catMigKey = 'durame_catalog_8_spots_v2'
    const migDone = await db.appConfig.findUnique({ where: { key: catMigKey } })
    if (!migDone) {
      const targetNames = new Set(DURAME_FOOD_CATALOG.map((x) => x.name))
      const allMers = await db.merchant.findMany({ where: { cityId: city.id, vertical: { not: 'Errand' } } })
      for (const oldMer of allMers) {
        if (targetNames.has(oldMer.name)) continue
        const ordCnt = await db.order.count({ where: { merchantId: oldMer.id } })
        if (ordCnt === 0) {
          await db.menuItem.deleteMany({ where: { merchantId: oldMer.id } })
          await db.merchant.delete({ where: { id: oldMer.id } })
        } else {
          await db.merchant.update({ where: { id: oldMer.id }, data: { active: false, approved: false } })
        }
      }
      await seedDurameCatalogSpots(city.id, z1.id, z2.id)
      await db.appConfig.upsert({ where: { key: catMigKey }, update: { value: '1' }, create: { key: catMigKey, value: '1' } })
      invalidateMerchantsCache()
      invalidateFeesCache()
      invalidateCityZonesCache()
    } else {
      await ensureExtraCatalog()
    }

    const mockPurgeKey = 'purge_legacy_mock_orders_v1'
    const mockPurgeDone = await db.appConfig.findUnique({ where: { key: mockPurgeKey } })
    if (!mockPurgeDone) {
      const demoCustomer = await db.user.findUnique({ where: { phone: '0911000002' }, select: { id: true } })
      if (demoCustomer) {
        const legacySeeds = await db.order.findMany({
          where: { userId: demoCustomer.id, subtotal: 700, total: { in: [740, 750] }, paymentMethod: 'CASH' },
          select: { id: true, deliveryNote: true },
        })
        const seedIds = legacySeeds
          .filter((o) => o.deliveryNote === null || o.deliveryNote === 'Blue gate near Main Square' || o.deliveryNote === 'Call on arrival')
          .map((o) => o.id)
        if (seedIds.length) {
          await db.dispatchOffer.deleteMany({ where: { orderId: { in: seedIds } } })
          await db.orderPinHistory.deleteMany({ where: { orderId: { in: seedIds } } })
          await db.review.deleteMany({ where: { orderId: { in: seedIds } } })
          await db.notice.deleteMany({ where: { orderId: { in: seedIds } } })
          await db.orderItem.deleteMany({ where: { orderId: { in: seedIds } } })
          await db.order.deleteMany({ where: { id: { in: seedIds } } })
          log('info', 'purged_legacy_mock_orders', { count: seedIds.length })
        }
      }
      await db.appConfig.upsert({ where: { key: mockPurgeKey }, update: { value: '1' }, create: { key: mockPurgeKey, value: '1' } })
    }
    log('info', 'postgres_bootstrapped', { city: city.name })
  } catch (e) {
    log(isAiStudioPreview ? 'warn' : 'error', 'postgres_bootstrap_failed', { err: String(e) })
    if (isAiStudioPreview) {
      fallbackToMockDatabase('DATABASE_URL connection/auth failed in AI Studio preview (update or remove DATABASE_URL in AI Studio Secrets)')
      await ensureExtraCatalog()
    }
  }
  } finally {
    dbReadyDone = true
  }
}

const remindedScheduledOrders = new Set<number>()
async function runPeriodicAutomations() {
  if (!dbReadyDone) return
  try {
    // 1) Scheduled order reminder (~30m before scheduledFor) & due dispatch trigger (<=35m before scheduledFor)
    const nowMs = Date.now()
    const dueScheduled = await db.order.findMany({
      where: { status: { in: ['CONFIRMED', 'PREPARING'] }, driverId: null, scheduledFor: { not: null } },
      select: { id: true, scheduledFor: true, status: true, merchant: { select: { name: true, ownerId: true } } },
    })
    let shouldDispatch = false
    for (const o of dueScheduled) {
      if (!o.scheduledFor) continue
      const diffMs = new Date(o.scheduledFor).getTime() - nowMs
      if (diffMs <= 35 * 60000) {
        shouldDispatch = true
        if (!remindedScheduledOrders.has(o.id) && diffMs >= -5 * 60000) {
          remindedScheduledOrders.add(o.id)
          if (remindedScheduledOrders.size > 500) remindedScheduledOrders.clear()
          tellAdmins({
            en: `⏰ Scheduled Order #${o.id} (${o.merchant?.name || 'Order'}) is due soon`,
            am: `⏰ የታቀደ ትዕዛዝ #${o.id} (${o.merchant?.name || ''}) ሊዘጋጅ ሰዓቱ ደርሷል`,
          }, o.id)
          if (o.merchant?.ownerId) {
            pushUser(o.merchant.ownerId, {
              en: `⏰ Scheduled Order #${o.id} is due in ~${Math.max(1, Math.round(diffMs / 60000))} min`,
              am: `⏰ የታቀደ ትዕዛዝ #${o.id} ለማዘጋጀት ሰዓቱ ደርሷል`,
            }, o.id, { kind: 'order.created' }).catch(() => {})
          }
        }
      }
    }
    if (shouldDispatch) scheduleDispatch()

    // 2) Automated Daily 9:00 PM EAT Telegram Admin Report
    const eatNow = new Date(nowMs + 3 * 3600 * 1000)
    if (eatNow.getUTCHours() >= 21) {
      const todayEat = eatNow.toISOString().slice(0, 10)
      const marker = await db.appConfig.findUnique({ where: { key: 'last_daily_report_date' } })
      if (marker?.value !== todayEat) {
        await db.appConfig.upsert({
          where: { key: 'last_daily_report_date' },
          update: { value: todayEat },
          create: { key: 'last_daily_report_date', value: todayEat },
        })
        const report = await buildDailyClosingReport(todayEat)
        await notifyAdminTelegram(report.text)
      }
    }
  } catch (e) {
    log('warn', 'periodic_automation_failed', { err: String(e) })
  }
}

export { app, db, ensureDurameDatabase, buildDailyClosingReport }

if (process.env.GO_DELIVERY_NO_LISTEN !== '1') {
  const port = Number(process.env.PORT) === 8080 ? 3000 : (Number(process.env.PORT) || 3000)
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`GO DELIVERY API on :${port}`)
    dbReadyPromise = ensureDurameDatabase()
    void initTelegramLive()
  })
  const periodicTimer = setInterval(() => { void runPeriodicAutomations() }, 60_000)
  periodicTimer.unref?.()
  const stop = async () => { clearInterval(periodicTimer); stopTelegramPolling(); server.close(); await db.$disconnect(); process.exit(0) }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

