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
import { adminCanMove, avgStars, buildCustomerPinSms, cutOf, DURAME_ORDER_RADIUS_KM, effectiveRadiusKm, FailCounter, feeBreakdown, feeFor, gpsFresh, haversineKm, isInEthiopia, makePin, MAX_PIN_ATTEMPTS, MIN_STARTING_FEE, pickDriver, PIN_SMS_STATUSES, pinOk, PinSmsStatus, splitOrder, OPEN_STATUSES } from './rules'
import { BotDeps, BotReply, handleBotInput, isValidWebhookUrl, verifySecretHeader } from './telegram-bot'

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
app.use(express.json({ limit: '100kb' }))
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
    await Promise.race([dbReadyPromise, new Promise((r) => setTimeout(r, 16000))]).catch(() => {})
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
let feesCache: { value: { feeBase: number; feeBaseKm: number; feePerKm: number; platformCut: number; autoAccept: number; askDriverFirst: number }; exp: number } | null = null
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
  }
  feesCache = { value, exp: now + 30_000 }
  return value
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

const VISITOR_KEY = 'visitor_stats'
const VISITOR_COOKIE = 'gd_vid'
type VisitorDay = { date: string; visits: number; unique: number }
type VisitorState = { totalVisits: number; totalUnique: number; webVisits: number; appVisits: number; daily: VisitorDay[] }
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
        daily: Array.isArray(p.daily) ? p.daily.slice(-30) : [],
      }
      return visitorState
    }
  } catch { /* fallback to empty state */ }
  visitorState = { totalVisits: 0, totalUnique: 0, webVisits: 0, appVisits: 0, daily: [] }
  return visitorState
}

async function getVisitorSummary() {
  const st = await ensureVisitorState()
  const today = eatDateStr()
  const td = st.daily.find((d) => d.date === today)
  return {
    todayUnique: td?.unique ?? 0,
    todayVisits: td?.visits ?? 0,
    totalUnique: st.totalUnique,
    totalVisits: st.totalVisits,
    webVisits: st.webVisits,
    appVisits: st.appVisits,
    daily: st.daily.slice(-14),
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
    st.totalVisits++
    if (!hasValid) st.totalUnique++
    if (mode === 'app') st.appVisits++
    else st.webVisits++
    let day = st.daily.find((d) => d.date === today)
    if (!day) {
      day = { date: today, visits: 0, unique: 0 }
      st.daily.push(day)
      if (st.daily.length > 30) st.daily = st.daily.slice(-30)
    }
    day.visits++
    if (isNewToday) day.unique++
    await db.appConfig.upsert({
      where: { key: VISITOR_KEY },
      update: { value: JSON.stringify(st) },
      create: { key: VISITOR_KEY, value: JSON.stringify(st) },
    }).catch(() => {})
    return { todayUnique: day.unique, todayVisits: day.visits, totalUnique: st.totalUnique, totalVisits: st.totalVisits }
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
const cleanVapid = (v?: string) => cleanEnv(v)?.replace(/\s+/g, '').replace(/=+$/, '')
const envVapidPub = cleanVapid(process.env.VAPID_PUBLIC_KEY)
const envVapidPriv = cleanVapid(process.env.VAPID_PRIVATE_KEY)
const runtimeVapid = (!envVapidPub || !envVapidPriv) ? webpush.generateVAPIDKeys() : null
const VAPID_PUB = envVapidPub || runtimeVapid!.publicKey
const VAPID_PRIV = envVapidPriv || runtimeVapid!.privateKey
let PUSH_ON = !!(VAPID_PUB && VAPID_PRIV)
if (PUSH_ON) {
  try {
    webpush.setVapidDetails(cleanEnv(process.env.VAPID_SUBJECT) || 'mailto:godelivery251@gmail.com', VAPID_PUB, VAPID_PRIV)
  } catch (e: any) {
    PUSH_ON = false
    log('warn', 'vapid_invalid', { err: String(e?.message || e) })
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
  opts?: { sendTelegram?: boolean | 'ifBotOrder'; deliveryNote?: string | null }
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
  if (!PUSH_ON) return { sent: 0, failed: 0 }
  const subs = await db.pushSub.findMany({ where: { userId } })
  let sent = 0
  let failed = 0
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title: 'GO DELIVERY', body: s.lang === 'am' ? msg.am : msg.en }))
      sent++
    } catch (e: any) {
      failed++
      const sc = Number(e?.statusCode || 0)
      log('warn', 'webpush_failed', { userId, statusCode: sc, err: String(e?.message || e) })
      if ([400, 401, 403, 404, 410].includes(sc)) await db.pushSub.delete({ where: { id: s.id } }).catch(() => {})
    }
  }))
  return { sent, failed }
}
const notifyOrder = (type: string, order: { id: number; userId: number; deliveryNote?: string | null }, extra: object) => {
  const e = extra as { status?: string; reason?: string; by?: string }
  const tgOpt = { sendTelegram: 'ifBotOrder' as const, deliveryNote: order.deliveryNote }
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
const notifyUser = (userId: number, type: string) => {
  if (type === 'order.created') pushUser(userId, { en: 'New order received 🍽️', am: 'አዲስ ትዕዛዝ ደርሷል 🍽️' }).catch(() => {})
  else if (type === 'order.assigned') pushUser(userId, { en: 'New delivery assigned 🛵', am: 'አዲስ ማድረስ ተመድቧል 🛵' }).catch(() => {})
  else if (type === 'driver.offer') pushUser(userId, { en: 'New delivery request — tap to accept 🛵', am: 'አዲስ የማድረስ ጥያቄ — ለመቀበል ይንኩ 🛵' }).catch(() => {})
  else if (type === 'order.cancelled') pushUser(userId, { en: 'An order was cancelled ❌', am: 'አንድ ትዕዛዝ ተሰርዟል ❌' }).catch(() => {})
}
const emit = (type: string, order: { id: number; userId: number; deliveryNote?: string | null }, extra: object = {}) => {
  const data = `event: ${type}\ndata: ${JSON.stringify({ orderId: order.id, ...extra })}\n\n`
  clients.forEach((c) => { if (c.role === 'ADMIN' || c.userId === order.userId) c.res.write(data) })
  notifyOrder(type, order, extra)
}
const emitUser = (userId: number, type: string, extra: object = {}) => {
  const data = `event: ${type}\ndata: ${JSON.stringify(extra)}\n\n`
  clients.forEach((c) => { if (c.userId === userId) c.res.write(data) })
  notifyUser(userId, type)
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
const noPin = <T extends { deliveryPin?: string | null; platformCut?: number }>(o: T) => { const { deliveryPin, platformCut, ...rest } = o; return rest }
const loginFails = new FailCounter(8, 15 * 60 * 1000)
const accountFails = new FailCounter(30, 15 * 60 * 1000)
const pinFails = new FailCounter(MAX_PIN_ATTEMPTS, 30 * 60 * 1000)

const OFFER_TTL_MS = 45000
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
    const existing = await tx.order.findFirst({ where: { id, status: { in: from }, ...extraWhere }, select: { id: true, deliveryPin: true } })
    if (!existing) return null
    const hadPin = !!existing.deliveryPin
    const u = await tx.order.updateMany({
      where: { id, status: { in: from }, ...extraWhere },
      data: { status: 'CANCELLED', cancelledBy: by, cancelReason: reason, deliveryPin: null, pinAttempts: 0 },
    })
    if (u.count === 0) return null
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

/* ---------- automatic dispatch (asks nearest driver first, then cascades if declined or timed out) ---------- */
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
  const offered: { orderId: number; driverId: number; offerId: number }[] = []
  const skipped: { orderId: number; reason: string }[] = []
  const now = new Date()
  const activePending = cfg.askDriverFirst
    ? await db.dispatchOffer.findMany({ where: { status: 'PENDING', expiresAt: { gt: now } } })
    : []
  const pendingOrderIds = new Set(activePending.map((p) => p.orderId))
  const busyDriverIds = new Set(activePending.map((p) => p.driverId))

  for (const o of queue) {
    if (cfg.askDriverFirst && pendingOrderIds.has(o.id)) {
      skipped.push({ orderId: o.id, reason: 'WAITING_DRIVER_RESPONSE' })
      continue
    }
    const freeAll = (await db.driver.findMany({ where: { status: 'AVAILABLE', cityId: o.merchant.cityId } })).map(overlayDriverPos)
    const free = freeAll.filter((d) => !busyDriverIds.has(d.id))
    if (!free.length) { skipped.push({ orderId: o.id, reason: 'NO_FREE_DRIVER' }); continue }

    if (!cfg.askDriverFirst) {
      const best = pickDriver(free, { lat: o.merchant.lat, lon: o.merchant.lon, zoneId: o.zoneId })
      if (!best) { skipped.push({ orderId: o.id, reason: free.some((d) => gpsFresh(d.lastSeen)) ? 'DRIVER_TOO_FAR' : 'GPS_OUT_OF_DATE' }); continue }
      try {
        const u = await assignDriver(o.id, best.id)
        emit('order.status', u, { status: u.status, driverId: u.driverId })
        await driverNotify(u.driverId, 'order.assigned', { orderId: u.id })
        assigned.push({ orderId: o.id, driverId: best.id })
        busyDriverIds.add(best.id)
      } catch { skipped.push({ orderId: o.id, reason: 'ASSIGN_FAILED' }) }
      continue
    }

    const prevOffers = await db.dispatchOffer.findMany({ where: { orderId: o.id } })
    const declinedIds = new Set(prevOffers.filter((p) => p.status === 'DECLINED').map((p) => p.driverId))
    const expiredRecentIds = new Set(
      prevOffers
        .filter((p) => p.status === 'EXPIRED' && now.getTime() - new Date(p.expiresAt).getTime() < 15000)
        .map((p) => p.driverId),
    )
    const expiredAllIds = new Set(prevOffers.filter((p) => p.status === 'EXPIRED').map((p) => p.driverId))
    const unaskedPool = free.filter((d) => !declinedIds.has(d.id) && !expiredAllIds.has(d.id))
    const retryPool = free.filter((d) => !declinedIds.has(d.id) && !expiredRecentIds.has(d.id))
    const pool = unaskedPool.length ? unaskedPool : retryPool
    if (!pool.length) {
      skipped.push({ orderId: o.id, reason: free.some((d) => declinedIds.has(d.id)) ? 'DRIVER_DECLINED' : 'NO_FREE_DRIVER' })
      continue
    }
    const best = pickDriver(pool, { lat: o.merchant.lat, lon: o.merchant.lon, zoneId: o.zoneId })
    if (!best) { skipped.push({ orderId: o.id, reason: pool.some((d) => gpsFresh(d.lastSeen)) ? 'DRIVER_TOO_FAR' : 'GPS_OUT_OF_DATE' }); continue }
    try {
      const expiresAt = new Date(now.getTime() + OFFER_TTL_MS)
      const offer = await db.dispatchOffer.create({ data: { orderId: o.id, driverId: best.id, status: 'PENDING', expiresAt } })
      pendingOrderIds.add(o.id)
      busyDriverIds.add(best.id)
      offered.push({ orderId: o.id, driverId: best.id, offerId: offer.id })
      await driverNotify(best.id, 'driver.offer', { offerId: offer.id, orderId: o.id, expiresAt })
      adminEmit('order.status', { orderId: o.id })
      sseUser(o.userId, 'order.status', { orderId: o.id })
      log('info', 'driver_offer_sent', { order: o.id, driver: best.id, offer: offer.id })
    } catch { skipped.push({ orderId: o.id, reason: 'OFFER_FAILED' }) }
  }
  if (expiredAny && !offered.length) adminEmit('order.status', {})
  return { assigned, offered, skipped, waiting: skipped.length }
}
let dispatchTimer: NodeJS.Timeout | null = null
let dispatchUntil = 0
let dispatching = false
// Called when an order needs a rider or a rider responds/becomes free: checks right away, then every 5 s for up to 10 minutes.
const scheduleDispatch = () => {
  dispatchUntil = Date.now() + 10 * 60000
  const tick = async () => {
    if (dispatching) return
    dispatching = true
    try {
      const r = await autoDispatch(['PREPARING'])
      const activeOffers = await db.dispatchOffer.count({ where: { status: 'PENDING' } })
      if ((!r.waiting && !r.offered.length && !activeOffers) || Date.now() > dispatchUntil) {
        if (dispatchTimer) { clearInterval(dispatchTimer); dispatchTimer = null }
      }
    } catch (e) { log('error', 'auto_dispatch', { err: String(e) }) } finally { dispatching = false }
  }
  if (!dispatchTimer) { dispatchTimer = setInterval(tick, 5000); dispatchTimer.unref?.() }
  const initialTick = setTimeout(tick, 300)
  initialTick.unref?.()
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
  const u = await db.user.findUnique({ where: { id: a.id }, select: { id: true, name: true, role: true } })
  if (!u) {
    clearSessionCookie(req, res)
    return res.json({ authenticated: false })
  }
  const city = await db.city.findFirst({ where: { name: 'Durame' }, select: { id: true, name: true, brand: true } })
  res.json({ authenticated: true, user: u, city: city || { id: 1, name: 'Durame', brand: 'DURAMEGO' } })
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
  const b = z.object({ name: z.string().trim().min(2).max(60), phone, password: z.string().min(6).max(100), code: z.string().regex(/^\d{6}$/).optional(), requestId: z.number().int().optional() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID', details: b.error.flatten() })
  if (await db.user.findUnique({ where: { phone: b.data.phone } })) return res.status(409).json({ error: 'PHONE_TAKEN' })
  if (isOtpOn() && !(await verifyOtp(b.data.phone, 'signup', b.data.requestId, b.data.code))) return res.status(400).json({ error: 'BAD_CODE' })
  const u = await db.user.create({ data: { name: b.data.name, phone: b.data.phone, passwordHash: await bcrypt.hash(b.data.password, 10) } })
  void notifyNewCustomerRegistration({ id: u.id, name: u.name, phone: u.phone, source: 'Website / App' }).catch(() => {})
  const token = sign(u)
  setSessionCookie(req, res, token)
  res.status(201).json({ token, user: { id: u.id, name: u.name, role: u.role } })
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
  if (hit && hit.exp > Date.now()) return res.json(hit.data)
  const ms = await db.merchant.findMany({
    where: { cityId: q.data.cityId, active: true, approved: true, ...(q.data.vertical ? { vertical: q.data.vertical } : {}) },
    include: { items: { where: { available: true, approved: true }, orderBy: { id: 'asc' } }, zone: true },
  })
  const rs = ms.length
    ? await db.review.groupBy({ by: ['merchantId'], where: { merchantId: { in: ms.map((m) => m.id) } }, _avg: { shopStars: true }, _count: { _all: true } })
    : []
  const rm = new Map(rs.map((r) => [r.merchantId, { avg: avgStars(r._avg.shopStars), count: r._count._all }]))
  const data = ms.map((m) => {
    const { commissionPct: _c, zone, items, lat, lon, ...mRest } = m as any
    const safeZone = isAuthed || !zone ? zone : (({ baseFee: _bf, ...zRest }) => zRest)(zone)
    const safeItems = isAuthed
      ? items
      : (items || []).map(({ priceEtb: _p, ...itRest }: any) => itRest)
    return { ...mRest, ...(isAuthed ? { lat, lon } : {}), zone: safeZone, items: safeItems, rating: rm.get(m.id) ?? { avg: null, count: 0 } }
  })
  if (merchantsCache.size >= 100) merchantsCache.clear()
  merchantsCache.set(cacheKey, { data, exp: Date.now() + 30_000 })
  res.json(data)
}))

app.post('/orders', rateLimit({ windowMs: 60 * 60 * 1000, max: 20, keyGenerator: userRateKey, validate: false }), need(), wrap(async (req, res) => {
  const b = z.object({
    merchantId: z.number().int(),
    items: z.array(z.object({ menuItemId: z.number().int(), qty: z.number().int().min(1).max(20) })).min(1).max(30),
    lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), tip: z.number().int().min(0).max(500).default(0), deliveryNote: z.string().trim().max(200).optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID', details: b.error.flatten() })
  const m = await db.merchant.findUnique({ where: { id: b.data.merchantId }, include: { zone: true, city: true, items: true } })
  if (!m || !m.active || !m.approved) return res.status(404).json({ error: 'MERCHANT_UNAVAILABLE' })
  const maxKm = effectiveRadiusKm(m.zone.maxRadiusKm)
  const distanceKm = haversineKm(m.lat, m.lon, b.data.lat, b.data.lon)
  const cityKm = haversineKm(m.city.lat, m.city.lon, b.data.lat, b.data.lon)
  if (distanceKm > maxKm || cityKm > maxKm) return res.status(422).json({ error: 'OUT_OF_ZONE', distanceKm: Math.max(distanceKm, cityKm), maxKm })
  const byId = new Map(m.items.map((i) => [i.id, i]))
  const lines: { name: string; qty: number; price: number }[] = []
  for (const i of b.data.items) {
    const mi = byId.get(i.menuItemId)
    if (!mi) return res.status(400).json({ error: 'BAD_ITEM', menuItemId: i.menuItemId })
    if (!mi.available || !mi.approved) return res.status(400).json({ error: 'ITEM_UNAVAILABLE', menuItemId: i.menuItemId })
    lines.push({ name: mi.name, qty: i.qty, price: mi.priceEtb }) // price always comes from the database
  }
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0)
  const fees = await getFees()
  const deliveryFee = feeFor(distanceKm, fees, m.zone.baseFee)
  const platformCut = Math.min(fees.platformCut, deliveryFee) // the owner's fixed share, never more than the fee
  if ((await db.order.count({ where: { userId: me(req).id, status: { in: OPEN_STATUSES } } })) >= 3) return res.status(429).json({ error: 'TOO_MANY_OPEN_ORDERS' })
  const initialStatus: OrderStatus = fees.autoAccept ? 'PREPARING' : 'CONFIRMED'
  const order = await db.order.create({
    data: { deliveryPin: null, pinAttempts: 0, platformCut, status: initialStatus, userId: me(req).id, merchantId: m.id, zoneId: m.zoneId, subtotal, deliveryFee, tip: b.data.tip,
      total: subtotal + deliveryFee + b.data.tip, custLat: b.data.lat, custLon: b.data.lon, deliveryNote: b.data.deliveryNote || null, items: { create: lines } },
  })
  emit('order.created', order, { status: order.status })
  if (m.ownerId) emitUser(m.ownerId, 'order.created', { orderId: order.id })
  if (fees.autoAccept) scheduleDispatch()
  else tellAdmins({ en: `New order #${order.id} from ${m.name}`, am: `አዲስ ትዕዛዝ #${order.id} ከ${m.name}` }, order.id)
  res.status(201).json(noPin(order))
}))

const tellAdmins = async (msg: { en: string; am: string }, orderId?: number) => {
  try {
    const a = await db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } })
    await Promise.all(a.map((u) => pushUser(u.id, msg, orderId, { sendTelegram: true })))
  } catch { /* never block an order because of a notification */ }
}
app.get('/orders/mine', need(), wrap(async (req, res) => {
  await expireOldOffers()
  const orders = await db.order.findMany({
    where: { userId: me(req).id }, orderBy: { createdAt: 'desc' }, take: 50,
    include: { items: true, driver: { select: { name: true, vehicle: true } }, merchant: { select: { name: true } }, review: { select: { shopStars: true, driverStars: true } } },
  })
  const openIds = orders.filter((o) => !o.driverId && o.status === 'PREPARING').map((o) => o.id)
  const pending = openIds.length
    ? await db.dispatchOffer.findMany({ where: { orderId: { in: openIds }, status: 'PENDING', expiresAt: { gt: new Date() } }, include: { driver: { select: { name: true } } } })
    : []
  const pMap = new Map(pending.map((p) => [p.orderId, { name: p.driver?.name ?? '', expiresAt: p.expiresAt }]))
  res.json(orders.map((o) => ({ ...noPin(o), pendingDriver: pMap.get(o.id) ?? null })))
}))

// A customer can cancel before a rider is assigned (confirmed, or auto-accepted preparing without a driver).
app.post('/orders/:id/cancel', need(), wrap(async (req, res) => {
  const id = pid(req)
  const o = await cancelOrder(id, 'CUSTOMER', null, ['CONFIRMED', 'PREPARING'], { userId: me(req).id, driverId: null })
  if (!o) return res.status(409).json({ error: 'CANNOT_CANCEL' })
  res.json(noPin(o))
}))

// Live tracking: only the customer of the order across active statuses; rider info shown once assigned. Never returns the delivery PIN.
app.get('/orders/:id/track', need(), wrap(async (req, res) => {
  const o = await db.order.findFirst({
    where: { id: pid(req), userId: me(req).id },
    include: { driver: { select: { id: true, name: true, vehicle: true, lat: true, lon: true, lastSeen: true } }, merchant: { select: { name: true, address: true, lat: true, lon: true } } },
  })
  if (!o) return res.status(404).json({ error: 'NOT_FOUND' })
  const riderActive = o.status === 'ASSIGNED' || o.status === 'ON_THE_WAY'
  const drv = riderActive && o.driver ? overlayDriverPos(o.driver) : null
  res.json({
    id: o.id, status: o.status, createdAt: o.createdAt, total: o.total, deliveryFee: o.deliveryFee,
    pinSmsStatus: o.pinSmsStatus ?? null, merchant: o.merchant, cust: { lat: o.custLat, lon: o.custLon },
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
  res.json({
    orderId: o.id, receiptNo: 'GO-' + String(o.id).padStart(6, '0'), at: o.deliveredAt ?? o.createdAt, shop: o.merchant.name, shopAddress: o.merchant.address,
    rider: o.driver?.name ?? null, items: o.items.map((i) => ({ name: i.name, qty: i.qty, price: i.price })),
    subtotal: o.subtotal, deliveryFee: o.deliveryFee, tip: o.tip, total: o.total, payment: 'CASH', refunded: o.refunded, refundReason: o.refundReason,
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

// The notification centre: the same messages that were sent as push, kept for 60 days.
let lastNoticePruneAt = 0
app.get('/notifications', need(), wrap(async (req, res) => {
  const uid = me(req).id
  const now = Date.now()
  if (now - lastNoticePruneAt > 6 * 3600_000) {
    lastNoticePruneAt = now
    db.notice.deleteMany({ where: { createdAt: { lt: new Date(now - 60 * 86400000) } } }).catch(() => {})
  }
  const [items, unread] = await Promise.all([
    db.notice.findMany({ where: { userId: uid }, orderBy: { id: 'desc' }, take: 50 }),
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
  const orders = await db.order.findMany({ where: s.data ? { status: s.data } : {}, orderBy: { createdAt: 'desc' }, take: 200, include })
  const pending = await db.dispatchOffer.findMany({ where: { status: 'PENDING', expiresAt: { gt: new Date() } }, include: { driver: { select: { name: true } } } })
  const pMap = new Map(pending.map((p) => [p.orderId, { driverId: p.driverId, driverName: p.driver?.name ?? '', expiresAt: p.expiresAt }]))
  res.json(orders.map((o) => ({ ...noPin(o), hasPin: !!o.deliveryPin, pendingOffer: pMap.get(o.id) ?? null })))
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
  const b = z.object({ status: z.nativeEnum(OrderStatus), reason: z.string().trim().max(120).optional() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const id = pid(req)
  const cur = await db.order.findUnique({ where: { id } })
  if (!cur) return res.status(404).json({ error: 'NOT_FOUND' })
  if (b.data.status === 'DELIVERED') return res.status(403).json({ error: 'DRIVER_ONLY' }) // only the rider can finish a delivery, with the customer's PIN
  if (!adminCanMove(cur.status, b.data.status)) return res.status(409).json({ error: 'INVALID_TRANSITION' })
  log('info', 'admin_status', { admin: me(req).id, order: id, from: cur.status, to: b.data.status })
  if (b.data.status === 'CANCELLED') {
    const c = await cancelOrder(id, 'ADMIN', b.data.reason || null, [cur.status])
    if (!c) return res.status(409).json({ error: 'WRONG_STATE' })
    return res.json(noPin(c))
  }
  const needsDriver: OrderStatus[] = ['ASSIGNED', 'ON_THE_WAY', 'DELIVERED']
  if (needsDriver.includes(b.data.status) && !cur.driverId) return res.status(409).json({ error: 'ASSIGN_DRIVER_FIRST' })
  const o = await db.$transaction(async (tx) => {
    const r = await tx.order.updateMany({ where: { id, status: cur.status }, data: { status: b.data.status, ...(b.data.status === 'DELIVERED' ? { deliveredAt: new Date() } : {}) } })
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
  if (o.status === 'PREPARING' || o.status === 'DELIVERED') scheduleDispatch()
  res.json(noPin(o))
}))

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
  const r = await db.order.updateMany({ where: { id, refunded: false }, data: { refunded: true, refundedAt: new Date(), refundReason: b.data.reason || null } })
  if (r.count === 0) return res.status(409).json({ error: 'ALREADY_REFUNDED_OR_MISSING' })
  const o = await db.order.findUniqueOrThrow({ where: { id } })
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
    select: { subtotal: true, deliveryFee: true, tip: true, platformCut: true, merchant: { select: { commissionPct: true } } },
  })
  const parts = orders.map((o) => splitOrder(o, o.merchant.commissionPct))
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
  res.json((await db.order.findMany({
    where: { driverId: d.id, status: { in: ['ASSIGNED', 'ON_THE_WAY'] } }, orderBy: { createdAt: 'asc' },
    include: { items: true, merchant: { select: { name: true, lat: true, lon: true } }, user: { select: { name: true, phone: true } } },
  })).map((o) => ({ ...noPin(o), youKeep: o.deliveryFee - cutOf(o) + o.tip }))) // what the driver keeps from this order (never the owner's cut itself)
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
  res.json(offers.filter((x) => x.order && !x.order.driverId && ['CONFIRMED', 'PREPARING'].includes(x.order.status)).map((x) => {
    const o = x.order
    return {
      id: x.id,
      orderId: x.orderId,
      expiresAt: x.expiresAt,
      youKeep: o.deliveryFee - cutOf(o) + o.tip,
      distanceKm: haversineKm(o.merchant.lat, o.merchant.lon, o.custLat, o.custLon),
      order: {
        id: o.id, subtotal: o.subtotal, deliveryFee: o.deliveryFee, tip: o.tip, total: o.total,
        deliveryNote: o.deliveryNote, custLat: o.custLat, custLon: o.custLon,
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
    scheduleDispatch()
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
  return m
}
app.get('/merchant/me', merchantOnly, wrap(async (req, res) => res.json(await myShop(req))))
app.patch('/merchant/me', merchantOnly, wrap(async (req, res) => {
  const b = z.object({ active: z.boolean().optional(), address: z.string().trim().min(3).max(200).optional() }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const m = await myShop(req)
  const r = await db.merchant.update({ where: { id: m.id }, data: b.data })
  invalidateMerchantsCache()
  res.json(r)
}))
app.post('/merchant/items', merchantOnly, wrap(async (req, res) => {
  const b = z.object({ name: z.string().trim().min(1).max(80), priceEtb: z.number().int().min(1).max(1000000) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const m = await myShop(req)
  if (m.items.length >= 100) return res.status(409).json({ error: 'TOO_MANY_ITEMS' })
  const it = await db.menuItem.create({ data: { merchantId: m.id, name: b.data.name, priceEtb: b.data.priceEtb, approved: false } })
  adminEmit('menu.pending', {})
  res.status(201).json(it)
}))
app.patch('/merchant/items/:id', merchantOnly, wrap(async (req, res) => {
  const b = z.object({
    name: z.string().trim().min(1).max(80).optional(), priceEtb: z.number().int().min(1).max(1000000).optional(), available: z.boolean().optional(),
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const m = await myShop(req)
  const it = await db.menuItem.findFirst({ where: { id: pid(req), merchantId: m.id } })
  if (!it) return res.status(404).json({ error: 'NOT_FOUND' })
  const { available, name, priceEtb } = b.data
  const data: any = {}
  if (available !== undefined) data.available = available
  let pending = false
  if (!it.approved) {
    if (name !== undefined) data.name = name
    if (priceEtb !== undefined) data.priceEtb = priceEtb
  } else {
    if (name !== undefined && name !== it.name) { data.pendingName = name; pending = true }
    if (priceEtb !== undefined && priceEtb !== it.priceEtb) { data.pendingPrice = priceEtb; pending = true }
  }
  await db.menuItem.update({ where: { id: it.id }, data })
  if (available !== undefined) invalidateMerchantsCache()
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
    include: { items: true, user: { select: { name: true } }, driver: { select: { name: true } } },
  })).map(noPin))
}))
app.get('/merchant/orders/history', merchantOnly, wrap(async (req, res) => {
  const m = await myShop(req)
  const rows = (await db.order.findMany({
    where: { merchantId: m.id, status: { in: ['DELIVERED', 'CANCELLED'] } }, orderBy: { id: 'desc' }, take: 30,
    include: { items: true, driver: { select: { name: true } } },
  })).map(noPin)
  const t0 = todayStartEAT()
  const doneToday = rows.filter((o: any) => o.status === 'DELIVERED' && !o.refunded && new Date(o.deliveredAt ?? o.createdAt).getTime() >= t0)
  res.json({
    todayCount: doneToday.length,
    todaySales: doneToday.reduce((s: number, o: any) => s + o.subtotal, 0),
    orders: rows,
  })
}))
app.patch('/merchant/orders/:id/status', merchantOnly, wrap(async (req, res) => {
  const b = z.object({ status: z.enum(['PREPARING', 'CANCELLED']) }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  const m = await myShop(req)
  const id = pid(req)
  if (b.data.status === 'CANCELLED') {
    const c = await cancelOrder(id, 'MERCHANT', 'Rejected by the restaurant', ['CONFIRMED'], { merchantId: m.id })
    if (!c) return res.status(409).json({ error: 'WRONG_STATE' })
    return res.json(noPin(c))
  }
  const r = await db.order.updateMany({ where: { id, merchantId: m.id, status: 'CONFIRMED' }, data: { status: b.data.status } })
  if (r.count === 0) return res.status(409).json({ error: 'WRONG_STATE' })
  const o = await db.order.findUniqueOrThrow({ where: { id } })
  emit('order.status', o, { status: o.status })
  scheduleDispatch() // the restaurant accepted: look for a rider now
  res.json(noPin(o))
}))

app.get('/admin/zones', admin, wrap(async (_req, res) => res.json(await db.zone.findMany({ orderBy: { id: 'asc' } }))))
app.get('/admin/merchants', admin, wrap(async (_req, res) => {
  res.json(await db.merchant.findMany({ include: { owner: { select: { phone: true } }, zone: { select: { name: true } }, items: { orderBy: { id: 'asc' } } }, orderBy: [{ approved: 'asc' }, { id: 'desc' }] }))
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
  const rows = await db.order.findMany({
    where: { driverId: d.id, status: 'DELIVERED', refunded: false }, orderBy: { id: 'desc' }, take: 1000,
    select: { id: true, deliveryFee: true, tip: true, platformCut: true, createdAt: true, deliveredAt: true, merchant: { select: { name: true } } },
  })
  const t0 = todayStartEAT(), w0 = t0 - 6 * 86400000
  const at = (o: any) => (o.deliveredAt ?? o.createdAt).getTime()
  const keeps = (o: any) => o.deliveryFee - cutOf(o) + o.tip // what the driver keeps: tip plus the driver's part of the fee
  const sum = (list: any[]) => ({ count: list.length, amount: list.reduce((s, o) => s + keeps(o), 0) })
  const [allDone, handedAgg] = await Promise.all([
    db.order.findMany({ where: { driverId: d.id, status: 'DELIVERED', refunded: false }, select: { subtotal: true, deliveryFee: true, tip: true, platformCut: true } }),
    db.payout.aggregate({ where: { kind: 'HANDIN', driverId: d.id }, _sum: { amount: true } }),
  ])
  const mustHandIn = allDone.reduce((a, o) => a + o.subtotal + cutOf(o), 0)
  const handedIn = handedAgg._sum.amount ?? 0
  res.json({
    cash: { mustHandIn, handedIn, toHandIn: mustHandIn - handedIn }, tips: allDone.reduce((a, o) => a + o.tip, 0),
    today: sum(rows.filter((o) => at(o) >= t0)), week: sum(rows.filter((o) => at(o) >= w0)), all: sum(rows),
    recent: rows.slice(0, 30).map((o) => ({ id: o.id, shop: o.merchant.name, amount: keeps(o), at: o.deliveredAt ?? o.createdAt })),
  })
}))

app.get('/admin/stats', admin, wrap(async (_req, res) => {
  const orders = await db.order.findMany({
    select: { status: true, refunded: true, subtotal: true, deliveryFee: true, tip: true, platformCut: true, createdAt: true, deliveredAt: true,
      merchant: { select: { id: true, name: true, commissionPct: true } }, driver: { select: { id: true, name: true } } },
  })
  const t0 = todayStartEAT()
  const at = (o: any) => (o.deliveredAt ?? o.createdAt).getTime()
  const done = orders.filter((o) => o.status === 'DELIVERED' && !o.refunded)
  const com = (o: any) => Math.round((o.subtotal * o.merchant.commissionPct) / 100)
  const drivers = new Map<number, any>()
  const shops = new Map<number, any>()
  for (const o of done) {
    if (o.driver) {
      const d = drivers.get(o.driver.id) ?? { id: o.driver.id, name: o.driver.name, deliveries: 0, today: 0, amount: 0 }
      const pay = o.deliveryFee - cutOf(o) + o.tip
      d.deliveries++; d.amount += pay; if (at(o) >= t0) d.today += pay
      drivers.set(o.driver.id, d)
    }
    const s = shops.get(o.merchant.id) ?? { id: o.merchant.id, name: o.merchant.name, orders: 0, sales: 0, commission: 0 }
    s.orders++; s.sales += o.subtotal; s.commission += com(o)
    shops.set(o.merchant.id, s)
  }
  const doneToday = done.filter((o) => at(o) >= t0)
  const visitors = await getVisitorSummary()
  res.json({
    today: { orders: orders.filter((o) => o.createdAt.getTime() >= t0).length, sales: doneToday.reduce((s, o) => s + o.subtotal, 0), commission: doneToday.reduce((s, o) => s + com(o), 0) },
    all: {
      orders: orders.length, delivered: done.length, cancelled: orders.filter((o) => o.status === 'CANCELLED').length,
      sales: done.reduce((s, o) => s + o.subtotal, 0), commission: done.reduce((s, o) => s + com(o), 0), driverPay: done.reduce((s, o) => s + o.deliveryFee - cutOf(o) + o.tip, 0),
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
  }).safeParse(req.body)
  if (!b.success) return res.status(400).json({ error: 'INVALID' })
  for (const [key, value] of Object.entries(b.data)) if (value !== undefined) await db.setting.upsert({ where: { key }, update: { value }, create: { key: key as string, value: value as number } })
  invalidateFeesCache()
  if (b.data.askDriverFirst === 0) scheduleDispatch()
  res.json(await getFees())
}))

app.get('/admin/menu-approvals', admin, wrap(async (_req, res) => {
  res.json(await db.menuItem.findMany({
    where: { OR: [{ approved: false }, { pendingName: { not: null } }, { pendingPrice: { not: null } }] },
    include: { merchant: { select: { name: true, vertical: true } } }, orderBy: { id: 'asc' },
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
  const b = z.object({ label: z.enum(['Home', 'Work', 'Other']), note: z.string().trim().max(120).optional(), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).safeParse(req.body)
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
  const r = await pushUser(me(req).id, { en: 'Push notifications are active 🔔', am: 'የማሳወቂያ መልዕክቶች በትክክል እየሰሩ ናቸው 🔔' })
  res.json({ ok: PUSH_ON && r.sent > 0, pushOn: PUSH_ON, subscriptions: subs.length, sent: r.sent, failed: r.failed })
}))

/* ---------- money records (Phase 2): who earned what, who handed in cash, who was paid ---------- */
async function computeMoney() {
  const [orders, sums, drivers, merchants] = await Promise.all([
    db.order.findMany({
      where: { status: 'DELIVERED', refunded: false },
      select: { driverId: true, merchantId: true, subtotal: true, deliveryFee: true, tip: true, platformCut: true, merchant: { select: { commissionPct: true } } },
    }),
    db.payout.groupBy({ by: ['kind', 'driverId', 'merchantId'], _sum: { amount: true } }),
    db.driver.findMany({ select: { id: true, name: true } }),
    db.merchant.findMany({ select: { id: true, name: true } }),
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
    const x = splitOrder(o, o.merchant.commissionPct)
    ownerKeeps += x.ownerKeeps; cutTotal += x.cut; commissionTotal += x.commission
    if (o.driverId != null) {
      const d = dRows.get(o.driverId) ?? { id: o.driverId, name: dName.get(o.driverId) ?? '?', deliveries: 0, collected: 0, driverKeeps: 0, mustHandIn: 0 }
      d.deliveries++; d.collected += x.collected; d.driverKeeps += x.driverKeeps; d.mustHandIn += x.handIn
      dRows.set(o.driverId, d)
    }
    const s = sRows.get(o.merchantId) ?? { id: o.merchantId, name: mName.get(o.merchantId) ?? '?', orders: 0, sales: 0, commission: 0, owed: 0 }
    s.orders++; s.sales += o.subtotal; s.commission += x.commission; s.owed += x.shopOwed
    sRows.set(o.merchantId, s)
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

// Everything in one list for the downloadable money statement (the app turns it into a spreadsheet file).
app.get('/admin/statement', admin, wrap(async (_req, res) => {
  const [m, payouts, refunds] = await Promise.all([computeMoney(), db.payout.findMany({ orderBy: { id: 'asc' }, take: 5000 }), refundList(1000)])
  res.json({
    at: new Date().toISOString(), drivers: m.drivers, shops: m.shops, totals: m.totals, refunds,
    records: payouts.map((p) => ({
      id: p.id, kind: p.kind, amount: p.amount, note: p.note, at: p.createdAt,
      who: p.kind === 'HANDIN' ? m.names.d.get(p.driverId ?? -1) ?? '?' : m.names.m.get(p.merchantId ?? -1) ?? '?',
    })),
  })
}))

app.get('/admin/money', admin, wrap(async (_req, res) => {
  const [m, recent, refunds] = await Promise.all([computeMoney(), db.payout.findMany({ orderBy: { id: 'desc' }, take: 30 }), refundList(30)])
  res.json({
    drivers: m.drivers, shops: m.shops, totals: m.totals, refunds,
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

// An organized copy of the important data for the admin to download (no password hashes, no push keys, no login codes, no PINs).
app.get('/admin/backup', admin, wrap(async (req, res) => {
  const [cities, zones, users, merchants, items, drivers, orders, orderItems, settings, addresses, payouts, reviews, inquiries, visitors] = await Promise.all([
    db.city.findMany(), db.zone.findMany(), db.user.findMany({ select: { id: true, name: true, phone: true, role: true, createdAt: true } }),
    db.merchant.findMany(), db.menuItem.findMany(), db.driver.findMany(), db.order.findMany({ orderBy: { id: 'asc' } }), db.orderItem.findMany(), db.setting.findMany(), db.savedAddress.findMany(), db.payout.findMany({ orderBy: { id: 'asc' } }), db.review.findMany({ orderBy: { id: 'asc' } }),
    db.inquiry.findMany({ orderBy: { id: 'desc' }, take: 500 }), getVisitorSummary(),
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
  const payload = {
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
  }
  log('info', 'admin_backup', { admin: me(req).id })
  res.set('Content-Disposition', `attachment; filename="go-delivery-backup-${new Date().toISOString().slice(0, 10)}.json"`)
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.send(JSON.stringify(payload, null, 2))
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
async function ensureExtraCatalog() {
  try {
    const city = await db.city.findFirst({ where: { name: 'Durame' } })
    if (!city) return
    const zones = await db.zone.findMany({ where: { cityId: city.id }, orderBy: { id: 'asc' } })
    if (!zones.length) return
    const z1 = zones[0].id
    const z2 = zones[1]?.id ?? z1
    const existing = await db.merchant.findMany({ where: { cityId: city.id } })
    if (!existing.length || existing.some((m) => m.name === 'Buna & Bake Cafe')) return
    if (existing.length > 6) return
    const extraShops = [
      {
        name: 'Buna & Bake Cafe', vertical: 'Food', zoneId: z1, lat: 7.2363, lon: 37.9024, address: 'Unity Square, Durame',
        items: [{ name: 'Macchiato', priceEtb: 75 }, { name: 'Ethiopian Buna (Pot)', priceEtb: 120 }, { name: 'Chocolate Croissant', priceEtb: 145 }, { name: 'Fresh Mango Smoothie', priceEtb: 135 }],
      },
      {
        name: 'Durame Pizza House', vertical: 'Food', zoneId: z1, lat: 7.2342, lon: 37.9035, address: 'College Road, Durame',
        items: [{ name: 'Margherita Pizza', priceEtb: 390 }, { name: 'Beef Special Pizza', priceEtb: 480 }, { name: 'Chicken Shawarma Wrap', priceEtb: 310 }, { name: 'Spaghetti Bolognese', priceEtb: 320 }],
      },
      {
        name: 'Kambata Fresh Mart', vertical: 'Grocery', zoneId: z2, lat: 7.2389, lon: 37.9012, address: 'Bus Station Road, Durame',
        items: [{ name: 'Sweet Bananas (1kg)', priceEtb: 95 }, { name: 'Sunflower Cooking Oil (1L)', priceEtb: 320 }, { name: 'Farm Fresh Eggs (12 pcs)', priceEtb: 180 }, { name: 'Mineral Water (6 Pack)', priceEtb: 150 }],
      },
      {
        name: 'Abay Super Market', vertical: 'Grocery', zoneId: z1, lat: 7.2351, lon: 37.9041, address: 'Commercial Street, Durame',
        items: [{ name: 'Whole Wheat Bread', priceEtb: 75 }, { name: 'Fresh Milk (1L)', priceEtb: 110 }, { name: 'Organic Honey (500g)', priceEtb: 550 }],
      },
      {
        name: 'Hambericho Hardware & Tools', vertical: 'Construction Material', zoneId: z1, lat: 7.2335, lon: 37.9005, address: 'Commercial Street, Durame',
        items: [{ name: 'Heavy-Duty Padlock & Keys', priceEtb: 420 }, { name: 'PVC Pipe Glue (250ml)', priceEtb: 290 }, { name: 'Insulated Electrical Tape (3x)', priceEtb: 165 }, { name: 'Paint Brush & Roller Set', priceEtb: 380 }, { name: 'Work Gloves & Safety Glasses', priceEtb: 310 }],
      },
      {
        name: 'Durame Electronics & Gifts', vertical: 'Local Retail', zoneId: z1, lat: 7.2368, lon: 37.9009, address: 'Main Square, Durame',
        items: [{ name: 'USB-C Fast Charger', priceEtb: 450 }, { name: 'Wireless Earbuds', priceEtb: 1200 }, { name: 'Power Bank 10000mAh', priceEtb: 1450 }, { name: 'Gift Box & Card Set', priceEtb: 650 }],
      },
      {
        name: 'Zema Fashion & Home', vertical: 'Local Retail', zoneId: z2, lat: 7.2377, lon: 37.9039, address: 'Stadium Road, Durame',
        items: [{ name: 'Handwoven Cotton Scarf (Netela)', priceEtb: 750 }, { name: 'Stainless Thermos Flask', priceEtb: 680 }, { name: 'Scented Soy Candle Gift', priceEtb: 340 }],
      },
    ]
    for (const s of extraShops) {
      const m = await db.merchant.create({
        data: { cityId: city.id, zoneId: s.zoneId, name: s.name, vertical: s.vertical, lat: s.lat, lon: s.lon, address: s.address, commissionPct: 8, active: true, approved: true },
      })
      for (const it of s.items) {
        await db.menuItem.create({ data: { merchantId: m.id, name: it.name, priceEtb: it.priceEtb, available: true, approved: true } })
      }
    }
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
        db.order.findFirst({ select: { id: true, pinSmsStatus: true, pinAttempts: true } }),
      ])
    } catch (schemaErr: any) {
      const code = String(schemaErr?.code || '')
      const msg = String(schemaErr?.message || '')
      if (code === 'P2021' || code === 'P2022' || /does not exist|relation .* does not exist/i.test(msg)) {
        log('info', 'prisma_db_push_start')
        const execFileAsync = promisify(execFile)
        const prismaBin = path.resolve(__dirname, '../node_modules/.bin/prisma')
        await execFileAsync(prismaBin, ['db', 'push', '--skip-generate'], { env: process.env, timeout: 45000 })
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
    ]
    for (const [key, value] of defaults) {
      const cur = await db.setting.findUnique({ where: { key } })
      if (!cur) await db.setting.create({ data: { key, value } })
      else if (key === 'feeBase' && cur.value < MIN_STARTING_FEE) await db.setting.update({ where: { key }, data: { value: MIN_STARTING_FEE } })
    }

    const city = await db.city.upsert({
      where: { name: 'Durame' },
      update: { brand: 'DURAMEGO', live: true, lat: 7.236, lon: 37.902 },
      create: { name: 'Durame', brand: 'DURAMEGO', live: true, lat: 7.236, lon: 37.902 },
    })

    const ensureZone = async (name: string, baseFee: number) => {
      const existing = await db.zone.findFirst({ where: { cityId: city.id, name } })
      if (!existing) {
        return db.zone.create({ data: { cityId: city.id, name, maxRadiusKm: DURAME_ORDER_RADIUS_KM, baseFee } })
      }
      const nextRadius = Math.max(DURAME_ORDER_RADIUS_KM, existing.maxRadiusKm)
      const nextFee = Math.max(MIN_STARTING_FEE, existing.baseFee)
      if (nextRadius !== existing.maxRadiusKm || nextFee !== existing.baseFee) {
        return db.zone.update({ where: { id: existing.id }, data: { maxRadiusKm: nextRadius, baseFee: nextFee } })
      }
      return existing
    }
    const z1 = await ensureZone('Durame Central', 25)
    const z2 = await ensureZone('Durame North', 30)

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

    const merCount = await db.merchant.count({ where: { cityId: city.id } })
    if (merCount === 0) {
      const starterShops = [
        {
          name: 'Kambata Kitchen', vertical: 'Food', zoneId: z1.id, lat: 7.2355, lon: 37.9015, address: 'Main Square, Durame',
          items: [
            { name: 'Special Kitfo', priceEtb: 450, approved: true },
            { name: 'Doro Wot', priceEtb: 420, approved: true },
            { name: 'Shiro Tegamino', priceEtb: 180, approved: true },
            { name: 'Beyaynetu', priceEtb: 200, approved: true },
          ],
        },
        {
          name: 'Durame Burger & Grill', vertical: 'Food', zoneId: z1.id, lat: 7.237, lon: 37.903, address: 'Stadium Road, Durame',
          items: [
            { name: 'Classic Beef Burger', priceEtb: 320, approved: true },
            { name: 'Cheese Burger', priceEtb: 360, approved: true },
            { name: 'Fresh Mango Juice', priceEtb: 110, approved: true },
            { name: 'Crispy Fries', priceEtb: 140, approved: true },
          ],
        },
        {
          name: 'Green Valley Grocer', vertical: 'Grocery', zoneId: z1.id, lat: 7.2348, lon: 37.9008, address: 'Market Street, Durame',
          items: [
            { name: 'Fresh Tomatoes (1kg)', priceEtb: 90, approved: true },
            { name: 'Red Onions (1kg)', priceEtb: 110, approved: true },
            { name: 'Teff Flour (5kg)', priceEtb: 650, approved: true },
            { name: 'Fresh Avocado (1kg)', priceEtb: 120, approved: true },
          ],
        },
        {
          name: 'Durame Hardware & Building', vertical: 'Construction Material', zoneId: z2.id, lat: 7.2382, lon: 37.9045, address: 'Market Road, Durame',
          items: [
            { name: 'Claw Hammer (16oz)', priceEtb: 480, approved: true },
            { name: 'Screwdriver Set (6 pcs)', priceEtb: 550, approved: true },
            { name: 'Measuring Tape (5m)', priceEtb: 220, approved: true },
            { name: 'Silicone Sealant Tube (280ml)', priceEtb: 360, approved: true },
          ],
        },
      ]
      for (const s of starterShops) {
        const m = await db.merchant.create({
          data: { cityId: city.id, zoneId: s.zoneId, name: s.name, vertical: s.vertical, lat: s.lat, lon: s.lon, address: s.address, commissionPct: 8, active: true, approved: true },
        })
        for (const it of s.items) {
          await db.menuItem.create({ data: { merchantId: m.id, name: it.name, priceEtb: it.priceEtb, available: true, approved: it.approved } })
        }
      }
      const drvCount = await db.driver.count({ where: { cityId: city.id } })
      if (drvCount === 0) {
        await db.driver.create({ data: { cityId: city.id, zoneId: z1.id, name: 'Abebe T.', vehicle: 'Motorbike', status: 'AVAILABLE', lat: 7.236, lon: 37.902, lastSeen: new Date() } })
        await db.driver.create({ data: { cityId: city.id, zoneId: z1.id, name: 'Dawit M.', vehicle: 'Bicycle', status: 'AVAILABLE', lat: 7.235, lon: 37.901, lastSeen: new Date() } })
      }
    }

    await ensureExtraCatalog()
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

export { app, db, ensureDurameDatabase }

if (process.env.GO_DELIVERY_NO_LISTEN !== '1') {
  const port = Number(process.env.PORT) === 8080 ? 3000 : (Number(process.env.PORT) || 3000)
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`GO DELIVERY API on :${port}`)
    dbReadyPromise = ensureDurameDatabase()
    void initTelegramLive()
  })
  const stop = async () => { stopTelegramPolling(); server.close(); await db.$disconnect(); process.exit(0) }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

