import crypto from 'crypto'
import net from 'net'
import bcrypt from 'bcryptjs'
import { OrderStatus, PrismaClient } from '@prisma/client'
import {
  buildCustomerPinSms,
  DURAME_ORDER_RADIUS_KM,
  effectiveRadiusKm,
  feeBreakdown,
  haversineKm,
  isInEthiopia,
  makePin,
  maskPhone,
  MIN_STARTING_FEE,
  OPEN_STATUSES,
  PIN_SMS_LABEL,
  PIN_SMS_STATUSES,
  PinSmsStatus,
} from './rules'

export const BOT_ADMIN_PHONE = '0974550540'

export type BotButton = { text: string; callbackData?: string; copyText?: string }
export type BotReply = {
  text: string
  buttons?: BotButton[][]
  requestContact?: boolean
  requestLocation?: boolean
  removeKeyboard?: boolean
  orderCreatedId?: number
}

type CartItem = { menuItemId: number; name: string; priceEtb: number; qty: number }
type BotCart = { merchantId: number; merchantName: string; items: CartItem[] }

export type BotSession = {
  chatId: string
  lang: 'en' | 'am'
  phone: string | null
  contactName: string | null
  lat: number | null
  lon: number | null
  cart: BotCart | null
  deliveryNote: string | null
  awaiting: 'note' | 'location' | 'contact_confirm' | 'adm_pin_order_id' | null
  updatedAt: number
}

export type BotDeps = {
  db: PrismaClient
  getFees: () => Promise<{
    feeBase: number
    feeBaseKm: number
    feePerKm: number
    platformCut: number
    autoAccept: number
    askDriverFirst: number
  }>
  etaOf: (km: number) => { etaMin: number; etaMax: number }
  emitOrderCreated: (order: { id: number; userId: number; status: OrderStatus }, merchantOwnerId: number | null, merchantName: string) => void
  onOrderCancelled?: (order: { id: number; userId: number; merchantId: number; driverId: number | null }) => void
  onMerchantApproved?: () => void
  onPinChanged?: (orderId: number) => void
  onCustomerCreated?: (user: { id: number; name: string; phone: string }, source: string) => void | Promise<void>
  onRequestDailyReport?: () => Promise<string>
}

const SESSION_TTL_MS = 24 * 3600 * 1000
const MAX_SESSIONS = 10000
const sessions = new Map<string, BotSession>()

export function getOrCreateSession(chatId: string): BotSession {
  const now = Date.now()
  let s = sessions.get(chatId)
  if (s && now - s.updatedAt > SESSION_TTL_MS) {
    sessions.delete(chatId)
    s = undefined
  }
  if (!s) {
    if (sessions.size >= MAX_SESSIONS) {
      const oldest = sessions.keys().next().value
      if (oldest) sessions.delete(oldest)
    }
    s = {
      chatId,
      lang: 'en',
      phone: null,
      contactName: null,
      lat: null,
      lon: null,
      cart: null,
      deliveryNote: null,
      awaiting: null,
      updatedAt: now,
    }
    sessions.set(chatId, s)
  }
  s.updatedAt = now
  return s
}

export function clearBotSessions() {
  sessions.clear()
}

const TXT = {
  en: {
    welcome: '👋 Welcome to GO DELIVERY!\nBrowse Food, Grocery, Retail, and Construction Material (motorbike-ready tools & supplies) in Durame.',
    chooseCat: 'Choose a category or command:',
    allShops: 'All Shops',
    food: 'Food',
    grocery: 'Grocery',
    construction: 'Construction Material',
    retail: 'Local Retail',
    myOrders: 'My Orders',
    viewCart: 'View Cart',
    shareLoc: 'Set Durame Location',
    langBtn: 'አማርኛ / EN',
    backHome: 'Main Menu',
    noShops: 'No shops available in this category right now.',
    shopNotFound: 'Shop not found or currently closed.',
    observeNotice: '👀 Observe Mode: You are browsing outside Durame\'s 10 km ordering radius. You can view shops and prices across Ethiopia, but ordering is only enabled within 10+ km of Durame.',
    setLocFirst: '📍 Share your location first so we can verify Durame 10+ km delivery coverage and calculate your delivery fee.',
    locLive: '✅ Location inside Durame delivery zone! You can order now.',
    locOutside: '❌ Location is outside Ethiopia. Browse preview is disabled here.',
    locObserve: '👀 Location is in Ethiopia, outside Durame\'s ordering radius. You are in read-only Observe Mode.',
    cartEmpty: '🛒 Your Telegram cart is empty. Browse shops to add items!',
    bikeLimit: '🛵 Motorbike delivery: compact hardware, tools, fittings & sealants only.',
    added: 'Added to cart',
    cleared: 'Cart cleared.',
    confirmBtn: '✅ Confirm & Place Order (COD)',
    clearCartBtn: '🗑️ Clear Cart',
    addNoteBtn: '📝 Add Note',
    askNote: 'Reply with a short delivery note (e.g. "Blue gate near Main Square"):',
    noteSaved: '📝 Delivery note saved.',
    loginNeeded: '📱 Tap "Share my phone number" below so we can confirm and record your order.',
    tooManyOpen: '⚠️ You already have 3 open orders. Please wait for one to finish first.',
    noOrders: '📦 You have no orders yet.',
    orderPlaced: '🎉 Order confirmed!',
    cancelled: 'Order cancelled.',
    cannotCancel: 'This order can no longer be cancelled.',
    help: '🤖 GO DELIVERY Bot Commands:\n/start — Main menu\n/menu — Browse shops & categories\n/construction — Browse Construction Material\n/cart — View cart & checkout\n/orders — Track your orders\n/cancel <id> — Cancel open order\n/lang — Switch English / Amharic\n/help — Show help',
  },
  am: {
    welcome: '👋 ወደ GO DELIVERY እንኳን ደህና መጡ!\nበዱራሜ ውስጥ ምግብ፣ ግሮሰሪ፣ ልዩ ልዩ ሱቆች እና በሞተር የሚጫኑ የግንባታ ዕቃዎችን ይመልከቱ።',
    chooseCat: 'ምድብ ወይም ትዕዛዝ ይምረጡ:',
    allShops: 'ሁሉም ሱቆች',
    food: 'ምግብ',
    grocery: 'ግሮሰሪ',
    construction: 'የግንባታ ዕቃዎች',
    retail: 'የአካባቢ ሱቅ',
    myOrders: 'ትዕዛዞቼ',
    viewCart: 'ጋሪዬን እይ',
    shareLoc: 'የዱራሜ አካባቢን ምረጥ',
    langBtn: 'English / አማርኛ',
    backHome: 'ዋና ማውጫ',
    noShops: 'በዚህ ምድብ አሁን ሱቆች የሉም።',
    shopNotFound: 'ሱቁ አልተገኘም ወይም አሁን ዝግ ነው።',
    observeNotice: '👀 ለማየት ብቻ: ከዱራሜ 10 ኪ.ሜ የማድረሻ ክልል ውጭ ነዎት። በመላው ኢትዮጵያ ማየት ይቻላል፤ ማዘዝ ግን በዱራሜ 10+ ኪ.ሜ ውስጥ ብቻ ነው።',
    setLocFirst: '📍 በዱራሜ የ10+ ኪ.ሜ አገልግሎት ክልል ውስጥ መሆንዎን ለማረጋገጥ እና የማድረሻ ክፍያውን ለማስላት መጀመሪያ አካባቢዎን ያጋሩ።',
    locLive: '✅ አካባቢዎ በዱራሜ የማድረሻ ክልል ውስጥ ነው! አሁን ማዘዝ ይችላሉ።',
    locOutside: '❌ አካባቢው ከኢትዮጵያ ውጭ ነው።',
    locObserve: '👀 አካባቢዎ በኢትዮጵያ ውስጥ ቢሆንም ከዱራሜ ማድረሻ ክልል ውጭ ነው። መመልከት ብቻ ይችላሉ።',
    cartEmpty: '🛒 የቴሌግራም ጋሪዎ ባዶ ነው። ዕቃዎችን ለመጨመር ሱቆችን ይመልከቱ!',
    bikeLimit: '🛵 በሞተር ሳይክል የሚጫኑ አነስተኛ የግንባታ ዕቃዎችና መሳሪያዎች ብቻ።',
    added: 'ወደ ጋሪ ተጨምሯል',
    cleared: 'ጋሪው ጸድቷል።',
    confirmBtn: '✅ ትዕዛዝ አረጋግጥ (በእጅ ሲደርስ)',
    clearCartBtn: '🗑️ ጋሪ አጽዳ',
    addNoteBtn: '📝 ማስታወሻ ጨምር',
    askNote: 'አጭር የማድረሻ ማስታወሻ ይጻፉ (ለምሳሌ «ሰማያዊ በር»):',
    noteSaved: '📝 ማስታወሻው ተቀምጧል።',
    loginNeeded: '📱 ትዕዛዝዎን ለማረጋገጥና ለመመዝገብ ከታች ያለውን «ስልኬን አጋራ» ቁልፍ ይጫኑ።',
    tooManyOpen: '⚠️ አስቀድመው 3 ክፍት ትዕዛዞች አሉዎት። እባክዎ አንዱ እስኪጠናቀቅ ይጠብቁ።',
    noOrders: '📦 እስካሁን ትዕዛዝ የለዎትም።',
    orderPlaced: '🎉 ትዕዛዝዎ ተልኳል!',
    cancelled: 'ትዕዛዙ ተሰርዟል።',
    cannotCancel: 'ይህን ትዕዛዝ መሰረዝ አይቻልም።',
    help: '🤖 የGO DELIVERY ቦት ትዕዛዞች:\n/start — ዋና ማውጫ\n/menu — ሱቆችን ይመልከቱ\n/cart — ጋሪን ይመልከቱ\n/orders — ትዕዛዞችን ይከታተሉ\n/cancel <ቁጥር> — ትዕዛዝ ይሰርዙ\n/lang — ቋንቋ ቀይር\n/help — እርዳታ',
  },
}

const STATUS_LABEL: Record<string, { en: string; am: string }> = {
  CONFIRMED: { en: 'Order confirmed ✅', am: 'ተረጋግጧል ✅' },
  PREPARING: { en: 'Preparing 🍳', am: 'እየተዘጋጀ ነው 🍳' },
  ASSIGNED: { en: 'Rider assigned 🛵', am: 'ሹፌር ተመድቧል 🛵' },
  ON_THE_WAY: { en: 'On the way 📍', am: 'በመንገድ ላይ 📍' },
  DELIVERED: { en: 'Delivered 🎉', am: 'ደርሷል 🎉' },
  CANCELLED: { en: 'Cancelled ❌', am: 'ተሰርዟል ❌' },
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true
  const [a, b, c] = parts
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  if (a === 198 && b === 51 && c === 100) return true
  if (a === 203 && b === 0 && c === 113) return true
  if (a >= 224) return true
  return false
}

function isPrivateOrReservedIp(rawHost: string): boolean {
  const host = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost
  const bare = host.split('%')[0].toLowerCase()
  const ver = net.isIP(bare)
  if (ver === 4) return isPrivateOrReservedIpv4(bare)
  if (ver === 6) {
    if (bare === '::' || bare === '::1') return true
    if (bare.startsWith('::ffff:')) {
      const tail = bare.slice(7)
      if (net.isIP(tail) === 4) return isPrivateOrReservedIpv4(tail)
      const hexParts = tail.split(':')
      if (hexParts.length === 2 && hexParts.every((p) => /^[0-9a-f]{1,4}$/.test(p))) {
        const hi = parseInt(hexParts[0], 16)
        const lo = parseInt(hexParts[1], 16)
        return isPrivateOrReservedIpv4(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`)
      }
      return true
    }
    const first = bare.split(':')[0]
    if (/^(fc|fd)[0-9a-f]{2}$/i.test(first)) return true
    if (/^fe[89ab][0-9a-f]$/i.test(first)) return true
    if (/^ff[0-9a-f]{2}$/i.test(first)) return true
    return false
  }
  return false
}

export function isValidWebhookUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl)
    if (u.protocol !== 'https:') return false
    if (u.username || u.password) return false
    const rawHost = u.hostname.toLowerCase()
    if (!rawHost) return false
    const unbracketed = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost
    const normalized = unbracketed.replace(/\.+$/, '')
    if (
      !normalized ||
      normalized === 'localhost' ||
      normalized.endsWith('.localhost') ||
      normalized.endsWith('.local') ||
      normalized.endsWith('.internal') ||
      normalized.endsWith('.arpa')
    ) {
      return false
    }
    if (net.isIP(normalized)) {
      return !isPrivateOrReservedIp(normalized)
    }
    if (!normalized.includes('.')) return false
    return true
  } catch {
    return false
  }
}

export function verifySecretHeader(expected: string | undefined, received: unknown): boolean {
  if (!expected || typeof received !== 'string' || !received) return false
  const a = crypto.createHash('sha256').update(expected).digest()
  const b = crypto.createHash('sha256').update(received).digest()
  return crypto.timingSafeEqual(a, b)
}

async function resolveZoneStatus(db: PrismaClient, lat: number | null, lon: number | null) {
  const city = await db.city.findFirst({ where: { live: true }, orderBy: { id: 'asc' } })
  if (!city) return { mode: 'NO_CITY' as const, city: null, maxKm: DURAME_ORDER_RADIUS_KM, cityKm: 999 }
  const zones = await db.zone.findMany({ where: { cityId: city.id } })
  const maxKm = zones.reduce((m, z) => Math.max(m, effectiveRadiusKm(z.maxRadiusKm)), DURAME_ORDER_RADIUS_KM)
  if (lat == null || lon == null) return { mode: 'UNSET' as const, city, maxKm, cityKm: 0 }
  const cityKm = haversineKm(lat, lon, city.lat, city.lon)
  if (cityKm <= maxKm) return { mode: 'LIVE' as const, city, maxKm, cityKm }
  if (isInEthiopia(lat, lon)) return { mode: 'OBSERVE' as const, city, maxKm, cityKm }
  return { mode: 'NOT_AVAILABLE' as const, city, maxKm, cityKm }
}

function isAdminSession(s: BotSession, optsIsAdmin?: boolean): boolean {
  return !!optsIsAdmin || s.phone === BOT_ADMIN_PHONE
}

function homeReply(s: BotSession, previewOnly: boolean, extraHeader?: string, isAdmin?: boolean): BotReply {
  const t = TXT[s.lang]
  const lines = []
  if (extraHeader) lines.push(extraHeader, '')
  lines.push(t.welcome)
  if (previewOnly) lines.push('', t.observeNotice)
  lines.push('', t.chooseCat)

  const buttons: BotButton[][] = [
    [
      { text: `🍲 ${t.food}`, callbackData: 'cat:Food' },
      { text: `🛒 ${t.grocery}`, callbackData: 'cat:Grocery' },
    ],
    [
      { text: `🎁 ${t.retail}`, callbackData: 'cat:Local Retail' },
      { text: `🔧 ${t.construction}`, callbackData: 'cat:Construction Material' },
    ],
    [
      { text: `🛍️ ${t.allShops}`, callbackData: 'cat:All' },
      { text: `${t.viewCart}${s.cart?.items.length ? ` (${s.cart.items.reduce((a, b) => a + b.qty, 0)})` : ''}`, callbackData: 'cart' },
    ],
  ]

  if (!previewOnly) {
    buttons.push([
      { text: `📦 ${t.myOrders}`, callbackData: 'myorders' },
      { text: `📍 ${t.shareLoc}`, callbackData: 'ask_location' },
    ])
  }
  if (isAdmin) {
    buttons.push([
      { text: `🛡️ Admin Panel`, callbackData: 'adm:home' },
      { text: `🌐 ${t.langBtn}`, callbackData: 'lang:toggle' },
    ])
  } else {
    buttons.push([{ text: `🌐 ${t.langBtn}`, callbackData: 'lang:toggle' }])
  }

  return { text: lines.join('\n'), buttons }
}

async function listShopsReply(deps: BotDeps, s: BotSession, vertical: string): Promise<BotReply> {
  const t = TXT[s.lang]
  const city = await deps.db.city.findFirst({ where: { live: true }, orderBy: { id: 'asc' } })
  if (!city) return { text: t.noShops }
  const where: any = { cityId: city.id, active: true, approved: true }
  if (vertical && vertical !== 'All') where.vertical = vertical
  const shops = await deps.db.merchant.findMany({
    where,
    include: { zone: { select: { name: true, maxRadiusKm: true, baseFee: true } } },
    orderBy: { id: 'asc' },
  })
  if (!shops.length) {
    return {
      text: t.noShops,
      buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
    }
  }
  const fees = await deps.getFees()
  const lines = [
    `🏪 *${vertical === 'All' ? t.allShops : vertical}* (${shops.length})`,
    ...(vertical === 'Construction Material' ? [t.bikeLimit] : []),
    '',
  ]
  const buttons: BotButton[][] = []
  for (const m of shops.slice(0, 12)) {
    const startFee = Math.max(MIN_STARTING_FEE, fees.feeBase, m.zone?.baseFee ?? MIN_STARTING_FEE)
    let kmTxt = `from ETB ${startFee}`
    if (s.lat != null && s.lon != null) {
      const km = haversineKm(s.lat, s.lon, m.lat, m.lon)
      const q = feeBreakdown(km, fees, m.zone?.baseFee ?? MIN_STARTING_FEE)
      kmTxt = `${km.toFixed(1)} km · ETB ${q.fee}`
    }
    lines.push(`• ${m.name} (${m.vertical}) — ${kmTxt}`)
    buttons.push([{ text: `${m.name} · ${kmTxt}`, callbackData: `shop:${m.id}` }])
  }
  buttons.push([{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }])
  return { text: lines.join('\n'), buttons }
}

async function shopMenuReply(deps: BotDeps, s: BotSession, merchantId: number, previewOnly: boolean): Promise<BotReply> {
  const t = TXT[s.lang]
  const m = await deps.db.merchant.findUnique({
    where: { id: merchantId },
    include: {
      zone: { select: { name: true, maxRadiusKm: true, baseFee: true } },
      items: { where: { available: true, approved: true }, orderBy: { id: 'asc' } },
    },
  })
  if (!m || !m.active || !m.approved) {
    return { text: t.shopNotFound, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
  }
  const fees = await deps.getFees()
  const zStatus = await resolveZoneStatus(deps.db, s.lat, s.lon)
  const observeLocked = previewOnly || zStatus.mode === 'OBSERVE' || zStatus.mode === 'NOT_AVAILABLE'
  const startFee = Math.max(MIN_STARTING_FEE, fees.feeBase, m.zone?.baseFee ?? MIN_STARTING_FEE)
  const lines = [`🏪 ${m.name}`, `📂 ${m.vertical}${m.address ? ` · ${m.address}` : ''}`]
  if (m.vertical === 'Construction Material') lines.push(t.bikeLimit)
  if (s.lat != null && s.lon != null && zStatus.mode === 'LIVE') {
    const d = haversineKm(s.lat, s.lon, m.lat, m.lon)
    const q = feeBreakdown(d, fees, m.zone?.baseFee ?? MIN_STARTING_FEE)
    const eta = deps.etaOf(d)
    lines.push(`🛵 ${d.toFixed(1)} km · ETB ${q.fee} delivery · ${eta.etaMin}–${eta.etaMax} min`)
  } else {
    lines.push(`🛵 Delivery from ETB ${startFee} (within ${effectiveRadiusKm(m.zone?.maxRadiusKm)} km)`)
  }
  if (observeLocked) lines.push('', t.observeNotice)
  lines.push('', '📋 Items:')
  const buttons: BotButton[][] = []
  for (const it of m.items) {
    lines.push(`• ${it.name} — ETB ${it.priceEtb}`)
    if (!observeLocked) {
      buttons.push([{ text: `+ ${it.name} (ETB ${it.priceEtb})`, callbackData: `add:${m.id}:${it.id}` }])
    }
  }
  if (!m.items.length) lines.push('No items available right now.')
  const footer: BotButton[] = [{ text: `⬅️ ${t.allShops}`, callbackData: `cat:${m.vertical}` }]
  if (!observeLocked) footer.push({ text: `🛒 ${t.viewCart}`, callbackData: 'cart' })
  buttons.push(footer)
  return { text: lines.join('\n'), buttons }
}

async function cartReply(deps: BotDeps, s: BotSession, previewOnly: boolean): Promise<BotReply> {
  const t = TXT[s.lang]
  if (previewOnly) {
    return { text: t.observeNotice, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
  }
  if (!s.cart || !s.cart.items.length) {
    return {
      text: t.cartEmpty,
      buttons: [
        [{ text: `🛍️ ${t.allShops}`, callbackData: 'cat:All' }],
        [{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }],
      ],
    }
  }
  const m = await deps.db.merchant.findUnique({
    where: { id: s.cart.merchantId },
    include: { zone: true, city: true },
  })
  if (!m) {
    s.cart = null
    return { text: t.cartEmpty, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
  }
  const zStatus = await resolveZoneStatus(deps.db, s.lat, s.lon)
  const fees = await deps.getFees()
  const sub = s.cart.items.reduce((sum, x) => sum + x.priceEtb * x.qty, 0)
  const lines = [`🛒 ${s.cart.merchantName}`]
  for (const it of s.cart.items) {
    lines.push(`• ${it.qty}× ${it.name} — ETB ${it.priceEtb * it.qty}`)
  }
  lines.push('', `Items: ETB ${sub}`)
  const buttons: BotButton[][] = []

  if (s.lat == null || s.lon == null) {
    lines.push(`Delivery: from ETB ${Math.max(MIN_STARTING_FEE, fees.feeBase, m.zone.baseFee)}`, '', t.setLocFirst)
    buttons.push([{ text: `📍 ${t.shareLoc}`, callbackData: 'ask_location' }])
    buttons.push([{ text: `➕ Add more items`, callbackData: `shop:${m.id}` }, { text: t.clearCartBtn, callbackData: 'clearcart' }])
    return { text: lines.join('\n'), buttons, requestLocation: true }
  }

  const maxKm = effectiveRadiusKm(m.zone.maxRadiusKm)
  const distKm = haversineKm(s.lat, s.lon, m.lat, m.lon)
  const cityKm = haversineKm(s.lat, s.lon, m.city.lat, m.city.lon)
  const inZone = distKm <= maxKm && cityKm <= maxKm && zStatus.mode === 'LIVE'

  if (!inZone) {
    lines.push('', `❌ Out of Durame ${maxKm} km delivery zone (${cityKm.toFixed(1)} km away).`)
    lines.push(t.observeNotice)
    buttons.push([{ text: `📍 ${t.shareLoc}`, callbackData: 'ask_location' }, { text: t.clearCartBtn, callbackData: 'clearcart' }])
    buttons.push([{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }])
    return { text: lines.join('\n'), buttons }
  }

  const q = feeBreakdown(distKm, fees, m.zone.baseFee)
  lines.push(`Delivery (${distKm.toFixed(1)} km): ETB ${q.fee}`)
  lines.push(`Total (Cash on Delivery): ETB ${sub + q.fee}`)
  if (s.deliveryNote) lines.push(`Note: ${s.deliveryNote}`)

  buttons.push([{ text: t.confirmBtn, callbackData: 'confirm_order' }])
  buttons.push([
    { text: t.addNoteBtn, callbackData: 'ask_note' },
    { text: `➕ Shop`, callbackData: `shop:${m.id}` },
    { text: t.clearCartBtn, callbackData: 'clearcart' },
  ])
  return { text: lines.join('\n'), buttons }
}

async function placeBotOrder(deps: BotDeps, s: BotSession, previewOnly: boolean): Promise<BotReply> {
  const t = TXT[s.lang]
  if (previewOnly) return { text: t.observeNotice, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
  if (!s.phone) {
    s.awaiting = 'contact_confirm'
    return {
      text: t.loginNeeded,
      requestContact: true,
      buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
    }
  }
  let user = await deps.db.user.findUnique({ where: { phone: s.phone } })
  if (!user) {
    user = await deps.db.user.create({
      data: {
        name: (s.contactName || 'Telegram Customer').slice(0, 60),
        phone: s.phone,
        passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10),
        role: 'CUSTOMER',
      },
    })
    await Promise.resolve(
      deps.onCustomerCreated?.({ id: user.id, name: user.name, phone: user.phone }, 'Telegram Bot')
    ).catch(() => {})
  }
  if (!s.cart || !s.cart.items.length) return cartReply(deps, s, false)
  if (s.lat == null || s.lon == null) return cartReply(deps, s, false)

  const m = await deps.db.merchant.findUnique({
    where: { id: s.cart.merchantId },
    include: { items: true, zone: true, city: true },
  })
  if (!m || !m.active || !m.approved) {
    return { text: t.shopNotFound, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
  }

  const maxKm = effectiveRadiusKm(m.zone.maxRadiusKm)
  const distanceKm = haversineKm(s.lat, s.lon, m.lat, m.lon)
  const cityKm = haversineKm(s.lat, s.lon, m.city.lat, m.city.lon)
  if (distanceKm > maxKm || cityKm > maxKm) {
    return {
      text: `${t.observeNotice}\n\nDistance: ${cityKm.toFixed(1)} km (limit ${maxKm} km).`,
      buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
    }
  }

  const byId = new Map(m.items.map((i) => [i.id, i]))
  const lines: { name: string; qty: number; price: number }[] = []
  for (const item of s.cart.items) {
    const mi = byId.get(item.menuItemId)
    if (!mi || !mi.available || !mi.approved) {
      return {
        text: `⚠️ "${item.name}" is unavailable right now. Please update your cart.`,
        buttons: [[{ text: t.clearCartBtn, callbackData: 'clearcart' }]],
      }
    }
    lines.push({ name: mi.name, qty: item.qty, price: mi.priceEtb })
  }

  if ((await deps.db.order.count({ where: { userId: user.id, status: { in: OPEN_STATUSES } } })) >= 3) {
    return { text: t.tooManyOpen, buttons: [[{ text: `📦 ${t.myOrders}`, callbackData: 'myorders' }]] }
  }

  const fees = await deps.getFees()
  const q = feeBreakdown(distanceKm, fees, m.zone.baseFee)
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0)
  const platformCut = Math.min(fees.platformCut, q.fee)
  const initialStatus: OrderStatus = fees.autoAccept ? 'PREPARING' : 'CONFIRMED'

  const order = await deps.db.order.create({
    data: {
      deliveryPin: null,
      pinAttempts: 0,
      platformCut,
      status: initialStatus,
      userId: user.id,
      merchantId: m.id,
      zoneId: m.zoneId,
      subtotal,
      deliveryFee: q.fee,
      tip: 0,
      total: subtotal + q.fee,
      custLat: s.lat,
      custLon: s.lon,
      deliveryNote: s.deliveryNote ? `[Telegram Bot] ${s.deliveryNote}` : '[Telegram Bot]',
      items: { create: lines },
    },
  })

  s.cart = null
  s.deliveryNote = null
  deps.emitOrderCreated({ id: order.id, userId: user.id, status: order.status }, m.ownerId, m.name)

  const eta = deps.etaOf(distanceKm)
  return {
    orderCreatedId: order.id,
    text: [
      `${t.orderPlaced} (#${order.id})`,
      `🏪 ${m.name}`,
      lines.map((l) => `• ${l.qty}× ${l.name} — ETB ${l.price * l.qty}`).join('\n'),
      `Delivery: ETB ${q.fee} (${distanceKm.toFixed(1)} km)`,
      `Total (COD): ETB ${order.total}`,
      `ETA: ${eta.etaMin}–${eta.etaMax} min`,
      `📲 Once a rider is assigned, you will receive your 4-digit delivery verification PIN via SMS.`,
    ].join('\n'),
    buttons: [
      [{ text: `📦 ${t.myOrders}`, callbackData: 'myorders' }, { text: `⬅️ ${t.backHome}`, callbackData: 'home' }],
    ],
  }
}

async function myOrdersReply(deps: BotDeps, s: BotSession, previewOnly: boolean): Promise<BotReply> {
  const t = TXT[s.lang]
  if (previewOnly) return { text: t.observeNotice, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
  if (!s.phone) return { text: t.loginNeeded, requestContact: true, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
  const user = await deps.db.user.findUnique({ where: { phone: s.phone } })
  if (!user) return { text: t.noOrders, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }

  const orders = await deps.db.order.findMany({
    where: { userId: user.id },
    orderBy: { id: 'desc' },
    take: 5,
    include: { merchant: { select: { name: true } }, driver: { select: { name: true, vehicle: true } }, items: true },
  })
  if (!orders.length) {
    return {
      text: t.noOrders,
      buttons: [[{ text: `🛍️ ${t.allShops}`, callbackData: 'cat:All' }, { text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
    }
  }
  const lines = ['📦 *Your Recent Orders*', '']
  const buttons: BotButton[][] = []
  for (const o of orders) {
    const st = STATUS_LABEL[o.status]?.[s.lang] || o.status
    const drv = o.driver ? ` · 🛵 ${o.driver.name} (${o.driver.vehicle})` : ''
    lines.push(`#${o.id} · ${o.merchant.name} — ${st}${drv}`)
    lines.push(`   ${o.items.map((i) => `${i.qty}× ${i.name}`).join(', ')} · ETB ${o.total}`)
    if (o.status === 'CONFIRMED' || (o.status === 'PREPARING' && !o.driverId)) {
      buttons.push([{ text: `❌ Cancel #${o.id}`, callbackData: `cancel:${o.id}` }])
    }
  }
  buttons.push([{ text: `🔄 Refresh`, callbackData: 'myorders' }, { text: `⬅️ ${t.backHome}`, callbackData: 'home' }])
  return { text: lines.join('\n'), buttons }
}

async function cancelBotOrder(deps: BotDeps, s: BotSession, orderId: number): Promise<BotReply> {
  const t = TXT[s.lang]
  if (!s.phone) return { text: t.loginNeeded }
  const user = await deps.db.user.findUnique({ where: { phone: s.phone } })
  if (!user) return { text: t.cannotCancel }
  const ord = await deps.db.order.findFirst({ where: { id: orderId, userId: user.id } })
  if (!ord || !(ord.status === 'CONFIRMED' || (ord.status === 'PREPARING' && !ord.driverId))) {
    return { text: t.cannotCancel, buttons: [[{ text: `📦 ${t.myOrders}`, callbackData: 'myorders' }]] }
  }
  const hadPin = !!ord.deliveryPin
  const updated = await deps.db.order.update({
    where: { id: ord.id },
    data: { status: 'CANCELLED', cancelledBy: 'CUSTOMER', cancelReason: 'Cancelled via Telegram Bot', deliveryPin: null, pinAttempts: 0 },
  })
  if (hadPin) {
    await deps.db.orderPinHistory.create({
      data: {
        orderId: ord.id,
        action: 'PIN_INVALIDATED',
        actorId: user.id,
        actorRole: 'CUSTOMER',
        actorName: user.name,
        channel: 'TELEGRAM_BOT',
        note: 'Order cancelled via Telegram Bot',
      },
    })
    deps.onPinChanged?.(ord.id)
  }
  deps.onOrderCancelled?.(updated)
  return {
    text: `❌ Order #${orderId}: ${t.cancelled}`,
    buttons: [[{ text: `📦 ${t.myOrders}`, callbackData: 'myorders' }, { text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
  }
}

async function adminHomeReply(deps: BotDeps, s: BotSession): Promise<BotReply> {
  const [openOrders, openInquiries, pendingShops, freeDrivers] = await Promise.all([
    deps.db.order.count({ where: { status: { in: OPEN_STATUSES } } }),
    deps.db.inquiry.count({ where: { status: 'OPEN' } }),
    deps.db.merchant.count({ where: { approved: false } }),
    deps.db.driver.count({ where: { status: 'AVAILABLE' } }),
  ])
  return {
    text: [
      `🛡️ GO DELIVERY Admin Panel (${BOT_ADMIN_PHONE})`,
      '',
      `📥 Open Inbox Requests: ${openInquiries}`,
      `🏪 Pending Shop Approvals: ${pendingShops}`,
      `📦 Active Orders: ${openOrders}`,
      `🛵 Free Drivers: ${freeDrivers}`,
    ].join('\n'),
    buttons: [
      [{ text: `🔐 Generate Delivery PIN`, callbackData: 'adm:pin' }],
      [
        { text: `📥 Inbox (${openInquiries})`, callbackData: 'adm:inbox' },
        { text: `🏪 Approvals (${pendingShops})`, callbackData: 'adm:shops' },
      ],
      [
        { text: `📦 Active Orders (${openOrders})`, callbackData: 'adm:orders' },
        { text: `🔄 Refresh`, callbackData: 'adm:home' },
      ],
      [{ text: `⬅️ ${TXT[s.lang].backHome}`, callbackData: 'home' }],
    ],
  }
}

async function adminInboxReply(deps: BotDeps, s: BotSession, notePrefix?: string): Promise<BotReply> {
  const items = await deps.db.inquiry.findMany({ orderBy: { id: 'desc' }, take: 6 })
  const lines: string[] = []
  if (notePrefix) lines.push(notePrefix, '')
  lines.push(`📥 Customer Feedback, Partner & Driver Requests (${items.length}):`)
  const buttons: BotButton[][] = []
  if (!items.length) {
    lines.push('', 'No requests or feedback yet.')
  } else {
    for (const q of items) {
      lines.push(
        '',
        `#${q.id} · ${q.kind} [${q.status}]`,
        `👤 ${q.name} · 📞 ${q.phone}${q.email ? ` · ✉️ ${q.email}` : ''}`,
        `💬 ${q.message.slice(0, 180)}`
      )
      if (q.status === 'OPEN') {
        buttons.push([
          { text: `✅ Reviewed #${q.id}`, callbackData: `adm:inq:${q.id}:REVIEWED` },
          { text: `✔️ Resolve #${q.id}`, callbackData: `adm:inq:${q.id}:RESOLVED` },
        ])
      } else if (q.status === 'REVIEWED') {
        buttons.push([{ text: `✔️ Resolve #${q.id}`, callbackData: `adm:inq:${q.id}:RESOLVED` }])
      }
    }
  }
  buttons.push([
    { text: `🔄 Refresh`, callbackData: 'adm:inbox' },
    { text: `🛡️ Admin Panel`, callbackData: 'adm:home' },
  ])
  return { text: lines.join('\n'), buttons }
}

async function adminPendingShopsReply(deps: BotDeps, s: BotSession, notePrefix?: string): Promise<BotReply> {
  const shops = await deps.db.merchant.findMany({
    where: { approved: false },
    include: { owner: { select: { phone: true, name: true } } },
    orderBy: { id: 'desc' },
    take: 8,
  })
  const lines: string[] = []
  if (notePrefix) lines.push(notePrefix, '')
  lines.push(`🏪 Pending Partner Shop Approvals (${shops.length}):`)
  const buttons: BotButton[][] = []
  if (!shops.length) {
    lines.push('', 'All partner applications are currently reviewed.')
  } else {
    for (const m of shops) {
      lines.push(
        '',
        `#${m.id} · ${m.name} (${m.vertical})`,
        `📍 ${m.address || 'Durame'} · 👤 ${m.owner?.name || 'Owner'} (${m.owner?.phone || 'no phone'})`
      )
      buttons.push([{ text: `✅ Approve ${m.name.slice(0, 22)}`, callbackData: `adm:approve:${m.id}` }])
    }
  }
  buttons.push([
    { text: `🔄 Refresh`, callbackData: 'adm:shops' },
    { text: `🛡️ Admin Panel`, callbackData: 'adm:home' },
  ])
  return { text: lines.join('\n'), buttons }
}

async function adminActiveOrdersReply(deps: BotDeps): Promise<BotReply> {
  const orders = await deps.db.order.findMany({
    where: { status: { in: OPEN_STATUSES } },
    orderBy: { id: 'desc' },
    take: 8,
    include: {
      merchant: { select: { name: true } },
      user: { select: { name: true, phone: true } },
      driver: { select: { name: true } },
    },
  })
  const lines = [`📦 Active Orders (${orders.length}):`]
  if (!orders.length) {
    lines.push('', 'No open orders right now.')
  } else {
    for (const o of orders) {
      const drv = o.driver ? `🛵 ${o.driver.name}` : '⏳ Unassigned'
      const smsSt = o.pinSmsStatus && PIN_SMS_LABEL[o.pinSmsStatus as PinSmsStatus]
        ? ` · 🔐 ${PIN_SMS_LABEL[o.pinSmsStatus as PinSmsStatus]}`
        : (o.driver ? ' · 🔐 No PIN yet' : '')
      lines.push('', `#${o.id} · ${o.status} · ETB ${o.total}${smsSt}`, `🏪 ${o.merchant.name} · 👤 ${o.user.name} (${o.user.phone}) · ${drv}`)
    }
  }
  return {
    text: lines.join('\n'),
    buttons: [
      [{ text: `🔐 Generate Delivery PIN`, callbackData: 'adm:pin' }],
      [
        { text: `🔄 Refresh`, callbackData: 'adm:orders' },
        { text: `🛡️ Admin Panel`, callbackData: 'adm:home' },
      ],
    ],
  }
}

async function resolveAdminPinOrder(deps: BotDeps, orderId: number) {
  const ord = await deps.db.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { id: true, name: true, phone: true } },
      merchant: { select: { name: true } },
      driver: { select: { id: true, name: true, vehicle: true } },
    },
  })
  if (!ord) {
    return {
      ok: false as const,
      reply: {
        text: `❌ Order #${orderId} was not found.`,
        buttons: [[{ text: '🔍 Try Another Order ID', callbackData: 'adm:pin' }, { text: '🛡️ Admin Panel', callbackData: 'adm:home' }]],
      },
    }
  }
  if (!OPEN_STATUSES.includes(ord.status)) {
    return {
      ok: false as const,
      reply: {
        text: `❌ Order #${orderId} is ${ord.status} and is no longer active.`,
        buttons: [[{ text: '🔍 Try Another Order ID', callbackData: 'adm:pin' }, { text: '🛡️ Admin Panel', callbackData: 'adm:home' }]],
      },
    }
  }
  if (!ord.driverId || !ord.driver) {
    return {
      ok: false as const,
      reply: {
        text: `⚠️ Order #${orderId} does not have an assigned driver yet.\nAssign a driver first before generating a delivery PIN.`,
        buttons: [[{ text: '📦 Active Orders', callbackData: 'adm:orders' }, { text: '🛡️ Admin Panel', callbackData: 'adm:home' }]],
      },
    }
  }
  const smsStatus: PinSmsStatus =
    ord.pinSmsStatus && PIN_SMS_STATUSES.includes(ord.pinSmsStatus as PinSmsStatus)
      ? (ord.pinSmsStatus as PinSmsStatus)
      : 'PIN_GENERATED'
  return { ok: true as const, ord, smsStatus }
}

async function getBotAdminActor(deps: BotDeps, s: BotSession) {
  const adminUser = await deps.db.user.findFirst({ where: { role: 'ADMIN' }, select: { id: true, name: true } })
  return {
    actorId: adminUser?.id ?? null,
    actorName: adminUser?.name || s.contactName || 'Telegram Admin',
  }
}

function adminPinLookupReply(ord: any, smsStatus: PinSmsStatus): BotReply {
  const masked = maskPhone(ord.user?.phone)
  if (ord.deliveryPin) {
    return {
      text: [
        `🔐 Order #${ord.id} Already Has an Active PIN`,
        '',
        `Order Status: ${ord.status}`,
        `Shop: ${ord.merchant.name}`,
        `Driver: ${ord.driver.name} (${ord.driver.vehicle})`,
        `Customer: ${ord.user.name} (${masked})`,
        `Total: ETB ${ord.total}`,
        `SMS Tracking: ${PIN_SMS_LABEL[smsStatus]}`,
        '',
        `Choose whether to view & resend the same SMS or authorize a new PIN:`,
      ].join('\n'),
      buttons: [
        [{ text: '📩 View / Resend Same SMS', callbackData: `adm:pinview:${ord.id}` }],
        [{ text: '♻️ Authorize Regenerate PIN', callbackData: `adm:pinregen:${ord.id}` }],
        [{ text: '🔍 Another Order ID', callbackData: 'adm:pin' }, { text: '🛡️ Admin Panel', callbackData: 'adm:home' }],
      ],
    }
  }
  return {
    text: [
      `🔐 Confirm Delivery PIN Generation`,
      '',
      `Order ID: #${ord.id} (${ord.status})`,
      `Shop: ${ord.merchant.name}`,
      `Driver: ${ord.driver.name} (${ord.driver.vehicle})`,
      `Customer: ${ord.user.name}`,
      `Registered Phone: ${masked}`,
      `Total (COD): ETB ${ord.total}`,
      '',
      `Confirm PIN generation for Order #${ord.id}?`,
    ].join('\n'),
    buttons: [
      [{ text: `✅ Confirm & Generate PIN`, callbackData: `adm:pingen:${ord.id}` }],
      [{ text: '🔍 Another Order ID', callbackData: 'adm:pin' }, { text: '🛡️ Admin Panel', callbackData: 'adm:home' }],
    ],
  }
}

function adminPinResultReply(ord: any, smsStatus: PinSmsStatus, headerNote?: string): BotReply {
  const smsMessage = buildCustomerPinSms(ord.id, ord.deliveryPin)
  const lines: string[] = []
  if (headerNote) lines.push(headerNote, '')
  lines.push(
    `🔐 Delivery PIN — Order #${ord.id} (Admin Only)`,
    `🔑 PIN: ${ord.deliveryPin}`,
    `👤 Customer: ${ord.user.name}`,
    `📱 Customer Phone: ${ord.user.phone}`,
    `🛵 Driver: ${ord.driver.name}`,
    `📌 SMS Status: ${PIN_SMS_LABEL[smsStatus]}`,
    '',
    `✉️ Prepared SMS Message:`,
    smsMessage,
  )
  return {
    text: lines.join('\n'),
    buttons: [
      [{ text: '📋 Copy Message', copyText: smsMessage }],
      [
        { text: smsStatus === 'SMS_PENDING' ? '• SMS Pending •' : '⏳ SMS Pending', callbackData: `adm:pinsms:${ord.id}:SMS_PENDING` },
        { text: smsStatus === 'SMS_SENT' ? '• SMS Sent ✓ •' : '✅ SMS Sent', callbackData: `adm:pinsms:${ord.id}:SMS_SENT` },
      ],
      [
        {
          text: smsStatus === 'CUSTOMER_CONFIRMED' ? '• Customer Confirmed ✓ •' : '👍 Customer Confirmed PIN Received',
          callbackData: `adm:pinsms:${ord.id}:CUSTOMER_CONFIRMED`,
        },
      ],
      [
        { text: '📩 Resend Same Message', callbackData: `adm:pinview:${ord.id}` },
        { text: '♻️ Regenerate PIN', callbackData: `adm:pinregen:${ord.id}` },
      ],
      [{ text: '🔍 Another Order', callbackData: 'adm:pin' }, { text: '🛡️ Admin Panel', callbackData: 'adm:home' }],
    ],
  }
}

export async function handleBotInput(
  deps: BotDeps,
  opts: {
    chatId: string
    text?: string
    callbackData?: string
    location?: { lat: number; lon: number }
    phone?: string | null
    contactName?: string | null
    previewOnly?: boolean
    isAdmin?: boolean
  }
): Promise<BotReply> {
  const s = getOrCreateSession(opts.chatId)
  if (opts.phone) s.phone = opts.phone
  if (opts.contactName) s.contactName = opts.contactName.trim().slice(0, 60)
  if (!s.phone && !opts.previewOnly) {
    const link = await deps.db.telegramLink.findFirst({ where: { chatId: opts.chatId } })
    if (link) s.phone = link.phone
  }

  const previewOnly = !!opts.previewOnly
  const isAdmin = isAdminSession(s, opts.isAdmin)
  const t = TXT[s.lang]

  if (opts.location) {
    s.lat = opts.location.lat
    s.lon = opts.location.lon
    s.awaiting = null
    const st = await resolveZoneStatus(deps.db, s.lat, s.lon)
    if (st.mode === 'LIVE') {
      if (s.cart && s.cart.items.length) {
        return cartReply(deps, s, previewOnly)
      }
      return homeReply(s, previewOnly, `${t.locLive} (${st.cityKm.toFixed(1)} / ${st.maxKm} km)`, isAdmin)
    }
    if (st.mode === 'OBSERVE') {
      return homeReply(s, true, `${t.locObserve} (${st.cityKm.toFixed(1)} km from Durame)`, isAdmin)
    }
    return { text: t.locOutside, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
  }

  if (opts.callbackData) {
    const cb = opts.callbackData
    const prevAwaiting = s.awaiting
    s.awaiting = null
    if (cb.startsWith('adm:')) {
      if (!isAdmin) {
        return {
          text: `⛔ Admin access is restricted to ${BOT_ADMIN_PHONE}. Share your linked phone contact first if you are the admin.`,
          buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
        }
      }
      if (cb === 'adm:home') return adminHomeReply(deps, s)
      if (cb === 'adm:inbox') return adminInboxReply(deps, s)
      if (cb === 'adm:shops') return adminPendingShopsReply(deps, s)
      if (cb === 'adm:orders') return adminActiveOrdersReply(deps)
      if (cb === 'adm:pin') {
        s.awaiting = 'adm_pin_order_id'
        return {
          text: `🔐 Generate Delivery PIN\n\nEnter Order ID.`,
          buttons: [[{ text: '🛡️ Admin Panel', callbackData: 'adm:home' }]],
        }
      }
      if (cb.startsWith('adm:pingen:')) {
        const id = Number(cb.slice(11))
        if (!Number.isInteger(id) || id < 1) return adminHomeReply(deps, s)
        const check = await resolveAdminPinOrder(deps, id)
        if (!check.ok) return check.reply
        if (check.ord.deliveryPin) return adminPinLookupReply(check.ord, check.smsStatus)
        const actor = await getBotAdminActor(deps, s)
        const pin = makePin()
        const updated = await deps.db.order.update({
          where: { id },
          data: {
            deliveryPin: pin,
            pinSmsStatus: 'PIN_GENERATED',
            pinGeneratedAt: new Date(),
            pinGeneratedById: actor.actorId,
            pinGeneratedByName: actor.actorName,
            pinAttempts: 0,
          },
          include: {
            user: { select: { id: true, name: true, phone: true } },
            merchant: { select: { name: true } },
            driver: { select: { id: true, name: true, vehicle: true } },
          },
        })
        await deps.db.orderPinHistory.create({
          data: {
            orderId: id,
            action: 'PIN_GENERATED',
            actorId: actor.actorId,
            actorRole: 'ADMIN',
            actorName: actor.actorName,
            channel: 'TELEGRAM_BOT',
            note: 'Delivery PIN generated via Telegram Admin Bot',
          },
        })
        deps.onPinChanged?.(id)
        return adminPinResultReply(updated, 'PIN_GENERATED', '✅ 4-digit delivery PIN generated.')
      }
      if (cb.startsWith('adm:pinview:')) {
        const id = Number(cb.slice(12))
        if (!Number.isInteger(id) || id < 1) return adminHomeReply(deps, s)
        const check = await resolveAdminPinOrder(deps, id)
        if (!check.ok) return check.reply
        if (!check.ord.deliveryPin) return adminPinLookupReply(check.ord, check.smsStatus)
        const actor = await getBotAdminActor(deps, s)
        await deps.db.orderPinHistory.create({
          data: {
            orderId: id,
            action: 'SMS_RESEND_PREPARED',
            actorId: actor.actorId,
            actorRole: 'ADMIN',
            actorName: actor.actorName,
            channel: 'TELEGRAM_BOT',
            note: 'Admin prepared resend SMS with same active PIN',
          },
        })
        return adminPinResultReply(check.ord, check.smsStatus, '📩 Same active PIN ready to resend.')
      }
      if (cb.startsWith('adm:pinregen:')) {
        const id = Number(cb.slice(13))
        if (!Number.isInteger(id) || id < 1) return adminHomeReply(deps, s)
        const check = await resolveAdminPinOrder(deps, id)
        if (!check.ok) return check.reply
        if (!check.ord.deliveryPin) return adminPinLookupReply(check.ord, check.smsStatus)
        return {
          text: [
            `⚠️ Authorize PIN Regeneration for Order #${id}`,
            '',
            `Order #${id} already has an active PIN (${PIN_SMS_LABEL[check.smsStatus]}).`,
            `Regenerating replaces the old PIN and resets failed verification attempts. Only regenerate if specifically needed.`,
          ].join('\n'),
          buttons: [
            [{ text: `✅ Confirm New PIN for #${id}`, callbackData: `adm:pinregen_ok:${id}` }],
            [{ text: '📩 Keep Current PIN & View SMS', callbackData: `adm:pinview:${id}` }],
            [{ text: '🛡️ Admin Panel', callbackData: 'adm:home' }],
          ],
        }
      }
      if (cb.startsWith('adm:pinregen_ok:')) {
        const id = Number(cb.slice(16))
        if (!Number.isInteger(id) || id < 1) return adminHomeReply(deps, s)
        const check = await resolveAdminPinOrder(deps, id)
        if (!check.ok) return check.reply
        const actor = await getBotAdminActor(deps, s)
        const pin = makePin()
        const updated = await deps.db.order.update({
          where: { id },
          data: {
            deliveryPin: pin,
            pinSmsStatus: 'PIN_GENERATED',
            pinGeneratedAt: new Date(),
            pinGeneratedById: actor.actorId,
            pinGeneratedByName: actor.actorName,
            pinAttempts: 0,
          },
          include: {
            user: { select: { id: true, name: true, phone: true } },
            merchant: { select: { name: true } },
            driver: { select: { id: true, name: true, vehicle: true } },
          },
        })
        await deps.db.orderPinHistory.create({
          data: {
            orderId: id,
            action: 'PIN_REGENERATED',
            actorId: actor.actorId,
            actorRole: 'ADMIN',
            actorName: actor.actorName,
            channel: 'TELEGRAM_BOT',
            note: 'Admin explicitly authorized PIN regeneration via Telegram Bot',
          },
        })
        deps.onPinChanged?.(id)
        return adminPinResultReply(updated, 'PIN_GENERATED', '♻️ New 4-digit PIN generated. Please send updated SMS.')
      }
      if (cb.startsWith('adm:pinsms:')) {
        const [, , idStr, nextSms] = cb.split(':')
        const id = Number(idStr)
        if (!Number.isInteger(id) || id < 1 || !PIN_SMS_STATUSES.includes(nextSms as PinSmsStatus)) {
          return adminHomeReply(deps, s)
        }
        const check = await resolveAdminPinOrder(deps, id)
        if (!check.ok) return check.reply
        if (!check.ord.deliveryPin) return adminPinLookupReply(check.ord, check.smsStatus)
        const actor = await getBotAdminActor(deps, s)
        const updated = await deps.db.order.update({
          where: { id },
          data: { pinSmsStatus: nextSms },
          include: {
            user: { select: { id: true, name: true, phone: true } },
            merchant: { select: { name: true } },
            driver: { select: { id: true, name: true, vehicle: true } },
          },
        })
        await deps.db.orderPinHistory.create({
          data: {
            orderId: id,
            action: `SMS_${nextSms}`,
            actorId: actor.actorId,
            actorRole: 'ADMIN',
            actorName: actor.actorName,
            channel: 'TELEGRAM_BOT',
            note: `Manual SMS status marked ${PIN_SMS_LABEL[nextSms as PinSmsStatus]}`,
          },
        })
        deps.onPinChanged?.(id)
        return adminPinResultReply(updated, nextSms as PinSmsStatus, `✅ SMS status updated to: ${PIN_SMS_LABEL[nextSms as PinSmsStatus]}`)
      }
      if (cb.startsWith('adm:inq:')) {
        const [, , idStr, nextStatus] = cb.split(':')
        const id = Number(idStr)
        if (Number.isInteger(id) && (nextStatus === 'REVIEWED' || nextStatus === 'RESOLVED' || nextStatus === 'OPEN')) {
          await deps.db.inquiry.update({ where: { id }, data: { status: nextStatus } }).catch(() => null)
          return adminInboxReply(deps, s, `✅ Request #${id} marked ${nextStatus}.`)
        }
        return adminInboxReply(deps, s)
      }
      if (cb.startsWith('adm:approve:')) {
        const id = Number(cb.slice(12))
        if (Number.isInteger(id)) {
          const updated = await deps.db.merchant.update({ where: { id }, data: { approved: true } }).catch(() => null)
          if (updated) {
            deps.onMerchantApproved?.()
            return adminPendingShopsReply(deps, s, `✅ Approved shop: ${updated.name}`)
          }
        }
        return adminPendingShopsReply(deps, s)
      }
      return adminHomeReply(deps, s)
    }
    if (cb === 'home') return homeReply(s, previewOnly, undefined, isAdmin)
    if (cb === 'lang:toggle') {
      s.lang = s.lang === 'en' ? 'am' : 'en'
      return homeReply(s, previewOnly, undefined, isAdmin)
    }
    if (cb === 'ask_location') {
      s.awaiting = 'location'
      return {
        text: t.setLocFirst,
        requestLocation: true,
        buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
      }
    }
    if (cb === 'phone_shared') {
      if (prevAwaiting === 'contact_confirm' && s.cart && s.cart.items.length && s.lat != null && s.lon != null) {
        return placeBotOrder(deps, s, previewOnly)
      }
      if (s.cart && s.cart.items.length) return cartReply(deps, s, previewOnly)
      return homeReply(s, previewOnly, s.phone ? `✅ Phone linked: ${s.phone}` : undefined, isAdmin)
    }
    if (cb.startsWith('cat:')) return listShopsReply(deps, s, cb.slice(4))
    if (cb.startsWith('shop:')) {
      const id = Number(cb.slice(5))
      if (!Number.isInteger(id)) return homeReply(s, previewOnly, undefined, isAdmin)
      return shopMenuReply(deps, s, id, previewOnly)
    }
    if (cb.startsWith('add:')) {
      if (previewOnly) return { text: t.observeNotice, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
      const [, midStr, iidStr] = cb.split(':')
      const mid = Number(midStr)
      const iid = Number(iidStr)
      const zStatus = await resolveZoneStatus(deps.db, s.lat, s.lon)
      if (zStatus.mode === 'OBSERVE' || zStatus.mode === 'NOT_AVAILABLE') {
        return { text: t.observeNotice, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
      }
      const m = await deps.db.merchant.findUnique({ where: { id: mid }, include: { items: true } })
      const mi = m?.items.find((x) => x.id === iid && x.available && x.approved)
      if (!m || !mi) return { text: t.shopNotFound, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
      if (!s.cart || s.cart.merchantId !== m.id) {
        s.cart = { merchantId: m.id, merchantName: m.name, items: [] }
      }
      const existing = s.cart.items.find((x) => x.menuItemId === mi.id)
      if (existing) existing.qty = Math.min(20, existing.qty + 1)
      else s.cart.items.push({ menuItemId: mi.id, name: mi.name, priceEtb: mi.priceEtb, qty: 1 })
      const totalItems = s.cart.items.reduce((sum, x) => sum + x.qty, 0)
      return {
        text: `✅ ${t.added}: ${mi.name} (ETB ${mi.priceEtb})\n🛒 ${totalItems} item(s) in cart from ${m.name}.`,
        buttons: [
          [{ text: `🛒 ${t.viewCart}`, callbackData: 'cart' }, { text: `➕ More from ${m.name}`, callbackData: `shop:${m.id}` }],
          [{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }],
        ],
      }
    }
    if (cb === 'cart') return cartReply(deps, s, previewOnly)
    if (cb === 'clearcart') {
      s.cart = null
      s.deliveryNote = null
      return { text: `🗑️ ${t.cleared}`, buttons: [[{ text: `🛍️ ${t.allShops}`, callbackData: 'cat:All' }, { text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
    }
    if (cb === 'ask_note') {
      s.awaiting = 'note'
      return { text: t.askNote }
    }
    if (cb === 'confirm_order') return placeBotOrder(deps, s, previewOnly)
    if (cb === 'myorders') return myOrdersReply(deps, s, previewOnly)
    if (cb.startsWith('cancel:')) {
      const id = Number(cb.slice(7))
      if (!Number.isInteger(id)) return myOrdersReply(deps, s, previewOnly)
      return cancelBotOrder(deps, s, id)
    }
    return homeReply(s, previewOnly, undefined, isAdmin)
  }

  const text = (opts.text || '').trim()
  if (text.startsWith('/')) s.awaiting = null
  if (s.awaiting === 'note' && text && !text.startsWith('/')) {
    s.deliveryNote = text.slice(0, 120)
    s.awaiting = null
    return cartReply(deps, s, previewOnly)
  }
  if (s.awaiting === 'adm_pin_order_id' && text && !text.startsWith('/')) {
    if (!isAdmin) {
      s.awaiting = null
      return {
        text: `⛔ Admin access is restricted to ${BOT_ADMIN_PHONE}.`,
        buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
      }
    }
    const id = Number(text.replace(/^#/, '').trim())
    if (!Number.isInteger(id) || id < 1) {
      return {
        text: 'Enter Order ID. (Please enter a valid numeric Order ID, e.g. 12)',
        buttons: [[{ text: '🛡️ Admin Panel', callbackData: 'adm:home' }]],
      }
    }
    s.awaiting = null
    const check = await resolveAdminPinOrder(deps, id)
    if (!check.ok) return check.reply
    return adminPinLookupReply(check.ord, check.smsStatus)
  }

  const lower = text.toLowerCase()
  if (!text || lower === '/start' || lower.startsWith('/start ') || lower === '/home' || lower === 'menu') {
    return homeReply(s, previewOnly, undefined, isAdmin)
  }
  if (lower === '/admin') {
    if (!isAdmin) {
      return {
        text: `⛔ Admin access is restricted to ${BOT_ADMIN_PHONE}.`,
        buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
      }
    }
    return adminHomeReply(deps, s)
  }
  if (lower === '/report') {
    if (!isAdmin) {
      return {
        text: `⛔ Admin access is restricted to ${BOT_ADMIN_PHONE}.`,
        buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
      }
    }
    const reportText = deps.onRequestDailyReport
      ? await deps.onRequestDailyReport()
      : '📊 Daily report helper not connected.'
    return { text: reportText, buttons: [[{ text: '🛡️ Admin Panel', callbackData: 'adm:home' }]] }
  }
  if (lower === '/menu' || lower === '/shops' || lower === '/browse') return listShopsReply(deps, s, 'All')
  if (lower === '/construction' || lower === '/hardware') return listShopsReply(deps, s, 'Construction Material')
  if (lower === '/food') return listShopsReply(deps, s, 'Food')
  if (lower === '/grocery') return listShopsReply(deps, s, 'Grocery')
  if (lower === '/retail') return listShopsReply(deps, s, 'Local Retail')
  if (lower === '/cart') return cartReply(deps, s, previewOnly)
  if (lower === '/orders' || lower === '/track' || lower.startsWith('/track ')) return myOrdersReply(deps, s, previewOnly)
  if (lower === '/lang') {
    s.lang = s.lang === 'en' ? 'am' : 'en'
    return homeReply(s, previewOnly, undefined, isAdmin)
  }
  if (lower.startsWith('/cancel ')) {
    const id = Number(lower.slice(8).trim())
    if (Number.isInteger(id) && id > 0) return cancelBotOrder(deps, s, id)
  }
  if (lower === '/help') {
    const helpTxt = isAdmin ? `${t.help}\n/admin — Admin panel (Inbox, Approvals, Orders)\n/report — Today's closing financial report` : t.help
    return { text: helpTxt, buttons: [[{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }]] }
  }

  // Fallback keyword search across shops & items
  const matches = await deps.db.merchant.findMany({
    where: { active: true, approved: true },
    include: { items: { where: { available: true, approved: true } } },
  })
  const hitShops = matches.filter(
    (m) =>
      m.name.toLowerCase().includes(lower) ||
      m.vertical.toLowerCase().includes(lower) ||
      m.items.some((i) => i.name.toLowerCase().includes(lower))
  )
  if (hitShops.length) {
    const buttons: BotButton[][] = hitShops.slice(0, 8).map((m) => [
      { text: `🏪 ${m.name} (${m.vertical})`, callbackData: `shop:${m.id}` },
    ])
    buttons.push([{ text: `⬅️ ${t.backHome}`, callbackData: 'home' }])
    return { text: `🔍 Matches for "${text}":`, buttons }
  }

  return {
    text: `${t.help}`,
    buttons: [[{ text: `🛍️ ${t.allShops}`, callbackData: 'cat:All' }, { text: `⬅️ ${t.backHome}`, callbackData: 'home' }]],
  }
}
