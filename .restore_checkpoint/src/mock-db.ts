import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'

type Row = Record<string, any>

function matchWhere(row: Row, where: Row | undefined): boolean {
  if (!where) return true
  for (const [k, cond] of Object.entries(where)) {
    if (k === 'OR' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchWhere(row, sub))) return false
      continue
    }
    if (k === 'AND' && Array.isArray(cond)) {
      if (!cond.every((sub) => matchWhere(row, sub))) return false
      continue
    }
    const val = row[k]
    if (cond !== null && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
      if ('in' in cond) {
        if (!Array.isArray(cond.in) || !cond.in.includes(val)) return false
      }
      if ('notIn' in cond) {
        if (Array.isArray(cond.notIn) && cond.notIn.includes(val)) return false
      }
      if ('not' in cond) {
        if (cond.not === null ? val === null || val === undefined : val === cond.not) return false
      }
      if ('gt' in cond) {
        const t = cond.gt instanceof Date ? cond.gt.getTime() : cond.gt
        const v = val instanceof Date ? val.getTime() : val
        if (!(v > t)) return false
      }
      if ('gte' in cond) {
        const t = cond.gte instanceof Date ? cond.gte.getTime() : cond.gte
        const v = val instanceof Date ? val.getTime() : val
        if (!(v >= t)) return false
      }
      if ('lt' in cond) {
        const t = cond.lt instanceof Date ? cond.lt.getTime() : cond.lt
        const v = val instanceof Date ? val.getTime() : val
        if (!(v < t)) return false
      }
      if ('lte' in cond) {
        const t = cond.lte instanceof Date ? cond.lte.getTime() : cond.lte
        const v = val instanceof Date ? val.getTime() : val
        if (!(v <= t)) return false
      }
    } else if (cond === null) {
      if (val !== null && val !== undefined) return false
    } else {
      if (val !== cond) return false
    }
  }
  return true
}

function sortRows(rows: Row[], orderBy: any): Row[] {
  if (!orderBy) return rows
  const specs = Array.isArray(orderBy) ? orderBy : [orderBy]
  return [...rows].sort((a, b) => {
    for (const s of specs) {
      for (const [k, dir] of Object.entries(s)) {
        const av = a[k] instanceof Date ? a[k].getTime() : a[k]
        const bv = b[k] instanceof Date ? b[k].getTime() : b[k]
        if (av === bv) continue
        if (av === null || av === undefined) return dir === 'asc' ? -1 : 1
        if (bv === null || bv === undefined) return dir === 'asc' ? 1 : -1
        return (av < bv ? -1 : 1) * (dir === 'desc' ? -1 : 1)
      }
    }
    return 0
  })
}

export function createMockPrisma() {
  const demoHash = bcrypt.hashSync('demo1234', 10)
  const adminEnvPw = (process.env.ADMIN_INIT_PASSWORD || '').trim()
  const adminHash = adminEnvPw ? bcrypt.hashSync(adminEnvPw, 10) : ''
  const now = new Date()

  const store = {
    city: [
      { id: 1, name: 'Durame', brand: 'DURAMEGO', live: true, lat: 7.236, lon: 37.902 },
    ] as Row[],
    zone: [
      { id: 1, cityId: 1, name: 'Durame Central', maxRadiusKm: 10, baseFee: 25 },
      { id: 2, cityId: 1, name: 'Durame North', maxRadiusKm: 10, baseFee: 30 },
    ] as Row[],
    user: [
      { id: 1, name: 'Durame Admin', phone: '0974550540', passwordHash: adminHash, role: 'ADMIN', referralCode: 'GO-ADMIN1', referredById: null, points: 0, createdAt: now },
      { id: 2, name: 'Selamawit K.', phone: '0911000002', passwordHash: demoHash, role: 'CUSTOMER', referralCode: 'GO-SELA2', referredById: null, points: 0, createdAt: now },
      { id: 3, name: 'Kambata Owner', phone: '0911000003', passwordHash: demoHash, role: 'MERCHANT', referralCode: 'GO-KAMB3', referredById: null, points: 0, createdAt: now },
      { id: 4, name: 'Abebe T.', phone: '0911000004', passwordHash: demoHash, role: 'DRIVER', referralCode: 'GO-ABEB4', referredById: null, points: 0, createdAt: now },
    ] as Row[],
    merchant: [
      { id: 1, cityId: 1, zoneId: 1, name: 'Kambata Kitchen', vertical: 'Food', lat: 7.2355, lon: 37.9015, commissionPct: 8, active: true, approved: true, address: 'Main Square, Durame', ownerId: 3 },
      { id: 2, cityId: 1, zoneId: 1, name: 'Durame Burger & Grill', vertical: 'Food', lat: 7.237, lon: 37.903, commissionPct: 8, active: true, approved: true, address: 'Stadium Road, Durame', ownerId: null },
      { id: 3, cityId: 1, zoneId: 1, name: 'Green Valley Grocer', vertical: 'Grocery', lat: 7.2348, lon: 37.9008, commissionPct: 8, active: true, approved: true, address: 'Market Street, Durame', ownerId: null },
      { id: 4, cityId: 1, zoneId: 2, name: 'Durame Hardware & Building', vertical: 'Construction Material', lat: 7.2382, lon: 37.9045, commissionPct: 8, active: true, approved: true, address: 'Market Road, Durame', ownerId: null },
      { id: 5, cityId: 1, zoneId: 1, name: 'Buna & Bake Cafe', vertical: 'Food', lat: 7.2363, lon: 37.9024, commissionPct: 8, active: true, approved: true, address: 'Unity Square, Durame', ownerId: null },
      { id: 6, cityId: 1, zoneId: 1, name: 'Durame Pizza House', vertical: 'Food', lat: 7.2342, lon: 37.9035, commissionPct: 8, active: true, approved: true, address: 'College Road, Durame', ownerId: null },
      { id: 7, cityId: 1, zoneId: 2, name: 'Kambata Fresh Mart', vertical: 'Grocery', lat: 7.2389, lon: 37.9012, commissionPct: 8, active: true, approved: true, address: 'Bus Station Road, Durame', ownerId: null },
      { id: 8, cityId: 1, zoneId: 1, name: 'Abay Super Market', vertical: 'Grocery', lat: 7.2351, lon: 37.9041, commissionPct: 8, active: true, approved: true, address: 'Commercial Street, Durame', ownerId: null },
      { id: 9, cityId: 1, zoneId: 1, name: 'Hambericho Hardware & Tools', vertical: 'Construction Material', lat: 7.2335, lon: 37.9005, commissionPct: 8, active: true, approved: true, address: 'Commercial Street, Durame', ownerId: null },
      { id: 10, cityId: 1, zoneId: 1, name: 'Durame Electronics & Gifts', vertical: 'Local Retail', lat: 7.2368, lon: 37.9009, commissionPct: 8, active: true, approved: true, address: 'Main Square, Durame', ownerId: null },
      { id: 11, cityId: 1, zoneId: 2, name: 'Zema Fashion & Home', vertical: 'Local Retail', lat: 7.2377, lon: 37.9039, commissionPct: 8, active: true, approved: true, address: 'Stadium Road, Durame', ownerId: null },
    ] as Row[],
    menuItem: [
      { id: 1, merchantId: 1, name: 'Special Kitfo', priceEtb: 450, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 2, merchantId: 1, name: 'Doro Wot', priceEtb: 420, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 3, merchantId: 1, name: 'Shiro Tegamino', priceEtb: 180, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 4, merchantId: 1, name: 'Beyaynetu', priceEtb: 200, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 5, merchantId: 2, name: 'Classic Beef Burger', priceEtb: 320, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 6, merchantId: 2, name: 'Cheese Burger', priceEtb: 360, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 7, merchantId: 2, name: 'Fresh Mango Juice', priceEtb: 110, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 8, merchantId: 3, name: 'Fresh Tomatoes (1kg)', priceEtb: 90, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 9, merchantId: 3, name: 'Red Onions (1kg)', priceEtb: 110, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 10, merchantId: 3, name: 'Teff Flour (5kg)', priceEtb: 650, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 11, merchantId: 4, name: 'Claw Hammer (16oz)', priceEtb: 480, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 12, merchantId: 4, name: 'Screwdriver Set (6 pcs)', priceEtb: 550, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 13, merchantId: 1, name: 'Tibs Firfir', priceEtb: 380, available: true, approved: false, pendingName: null, pendingPrice: null },
      { id: 14, merchantId: 2, name: 'Crispy Fries', priceEtb: 140, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 15, merchantId: 3, name: 'Fresh Avocado (1kg)', priceEtb: 120, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 16, merchantId: 4, name: 'Measuring Tape (5m)', priceEtb: 220, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 17, merchantId: 5, name: 'Macchiato', priceEtb: 75, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 18, merchantId: 5, name: 'Ethiopian Buna (Pot)', priceEtb: 120, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 19, merchantId: 5, name: 'Chocolate Croissant', priceEtb: 145, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 20, merchantId: 5, name: 'Fresh Mango Smoothie', priceEtb: 135, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 21, merchantId: 6, name: 'Margherita Pizza', priceEtb: 390, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 22, merchantId: 6, name: 'Beef Special Pizza', priceEtb: 480, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 23, merchantId: 6, name: 'Chicken Shawarma Wrap', priceEtb: 310, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 24, merchantId: 6, name: 'Spaghetti Bolognese', priceEtb: 320, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 25, merchantId: 7, name: 'Sweet Bananas (1kg)', priceEtb: 95, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 26, merchantId: 7, name: 'Sunflower Cooking Oil (1L)', priceEtb: 320, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 27, merchantId: 7, name: 'Farm Fresh Eggs (12 pcs)', priceEtb: 180, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 28, merchantId: 7, name: 'Mineral Water (6 Pack)', priceEtb: 150, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 29, merchantId: 8, name: 'Whole Wheat Bread', priceEtb: 75, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 30, merchantId: 8, name: 'Fresh Milk (1L)', priceEtb: 110, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 31, merchantId: 8, name: 'Organic Honey (500g)', priceEtb: 550, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 32, merchantId: 9, name: 'Heavy-Duty Padlock & Keys', priceEtb: 420, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 33, merchantId: 9, name: 'PVC Pipe Glue (250ml)', priceEtb: 290, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 34, merchantId: 9, name: 'Insulated Electrical Tape (3x)', priceEtb: 165, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 35, merchantId: 10, name: 'USB-C Fast Charger', priceEtb: 450, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 36, merchantId: 10, name: 'Wireless Earbuds', priceEtb: 1200, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 37, merchantId: 10, name: 'Power Bank 10000mAh', priceEtb: 1450, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 38, merchantId: 10, name: 'Gift Box & Card Set', priceEtb: 650, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 39, merchantId: 11, name: 'Handwoven Cotton Scarf (Netela)', priceEtb: 750, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 40, merchantId: 11, name: 'Stainless Thermos Flask', priceEtb: 680, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 41, merchantId: 11, name: 'Scented Soy Candle Gift', priceEtb: 340, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 42, merchantId: 4, name: 'Silicone Sealant Tube (280ml)', priceEtb: 360, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 43, merchantId: 9, name: 'Paint Brush & Roller Set', priceEtb: 380, available: true, approved: true, pendingName: null, pendingPrice: null },
      { id: 44, merchantId: 9, name: 'Work Gloves & Safety Glasses', priceEtb: 310, available: true, approved: true, pendingName: null, pendingPrice: null },
    ] as Row[],
    driver: [
      { id: 1, cityId: 1, zoneId: 1, name: 'Abebe T.', vehicle: 'Motorbike', status: 'AVAILABLE', lat: 7.236, lon: 37.902, lastSeen: now, userId: 4 },
      { id: 2, cityId: 1, zoneId: 1, name: 'Dawit M.', vehicle: 'Bicycle', status: 'AVAILABLE', lat: 7.235, lon: 37.901, lastSeen: now, userId: null },
    ] as Row[],
    order: [
      {
        id: 1, userId: 2, merchantId: 1, zoneId: 1, driverId: 1, orderType: 'SHOP', status: 'DELIVERED',
        subtotal: 630, deliveryFee: 25, surgeFee: 0, tip: 20, pointsUsed: 0, pointsDiscount: 0, total: 675,
        custLat: 7.236, custLon: 37.902, pickupLat: null, pickupLon: null, pickupAddress: null,
        errandTitle: null, errandDetails: null, receiverName: null, receiverPhone: null, scheduledFor: null,
        paymentMethod: 'CASH', paymentStatus: 'PAID', paymentRef: null, paymentProof: null, paymentVerifiedAt: null, paymentVerifiedById: null,
        refunded: false, deliveryNote: 'Blue gate near Main Square',
        deliveredAt: new Date(now.getTime() - 2 * 3600000), deliveryPin: null,
        pinSmsStatus: 'CUSTOMER_CONFIRMED', pinGeneratedAt: new Date(now.getTime() - 2.5 * 3600000),
        pinGeneratedById: 1, pinGeneratedByName: 'Durame Admin', pinAttempts: 0,
        cancelReason: null, cancelledBy: null, platformCut: 5, refundReason: null, refundedAt: null,
        prepMinutes: null, prepReadyAt: null,
        createdAt: new Date(now.getTime() - 3 * 3600000),
      },
      {
        id: 2, userId: 2, merchantId: 1, zoneId: 1, driverId: null, orderType: 'SHOP', status: 'CONFIRMED',
        subtotal: 420, deliveryFee: 25, surgeFee: 0, tip: 10, pointsUsed: 0, pointsDiscount: 0, total: 455,
        custLat: 7.236, custLon: 37.902, pickupLat: null, pickupLon: null, pickupAddress: null,
        errandTitle: null, errandDetails: null, receiverName: null, receiverPhone: null, scheduledFor: null,
        paymentMethod: 'CASH', paymentStatus: 'UNPAID', paymentRef: null, paymentProof: null, paymentVerifiedAt: null, paymentVerifiedById: null,
        refunded: false, deliveryNote: 'Call on arrival',
        deliveredAt: null, deliveryPin: null,
        pinSmsStatus: null, pinGeneratedAt: null, pinGeneratedById: null, pinGeneratedByName: null, pinAttempts: 0,
        cancelReason: null, cancelledBy: null, platformCut: 5, refundReason: null, refundedAt: null,
        prepMinutes: null, prepReadyAt: null,
        createdAt: new Date(now.getTime() - 8 * 60000),
      },
      {
        id: 3, userId: 2, merchantId: 2, zoneId: 1, driverId: null, orderType: 'SHOP', status: 'PREPARING',
        subtotal: 430, deliveryFee: 25, surgeFee: 0, tip: 10, pointsUsed: 0, pointsDiscount: 0, total: 465,
        custLat: 7.236, custLon: 37.902, pickupLat: null, pickupLon: null, pickupAddress: null,
        errandTitle: null, errandDetails: null, receiverName: null, receiverPhone: null, scheduledFor: null,
        paymentMethod: 'CASH', paymentStatus: 'UNPAID', paymentRef: null, paymentProof: null, paymentVerifiedAt: null, paymentVerifiedById: null,
        refunded: false, deliveryNote: null,
        deliveredAt: null, deliveryPin: null,
        pinSmsStatus: null, pinGeneratedAt: null, pinGeneratedById: null, pinGeneratedByName: null, pinAttempts: 0,
        cancelReason: null, cancelledBy: null, platformCut: 5, refundReason: null, refundedAt: null,
        prepMinutes: 15, prepReadyAt: new Date(now.getTime() + 11 * 60000),
        createdAt: new Date(now.getTime() - 4 * 60000),
      },
    ] as Row[],
    orderItem: [
      { id: 1, orderId: 1, name: 'Special Kitfo', qty: 1, price: 450 },
      { id: 2, orderId: 1, name: 'Shiro Tegamino', qty: 1, price: 180 },
      { id: 3, orderId: 2, name: 'Doro Wot', qty: 1, price: 420 },
      { id: 4, orderId: 3, name: 'Classic Beef Burger', qty: 1, price: 320 },
      { id: 5, orderId: 3, name: 'Fresh Mango Juice', qty: 1, price: 110 },
    ] as Row[],
    setting: [
      { key: 'feeBase', value: 25 },
      { key: 'feeBaseKm', value: 1 },
      { key: 'feePerKm', value: 10 },
      { key: 'platformCut', value: 5 },
      { key: 'autoAccept', value: 1 },
      { key: 'askDriverFirst', value: 1 },
      { key: 'surgeActive', value: 0 },
      { key: 'surgeFee', value: 15 },
    ] as Row[],
    savedAddress: [
      { id: 1, userId: 2, label: 'Home', note: 'Blue gate near Main Square', lat: 7.236, lon: 37.902, createdAt: now },
    ] as Row[],
    pushSub: [] as Row[],
    otpRequest: [] as Row[],
    telegramLink: [] as Row[],
    payout: [] as Row[],
    review: [
      { id: 1, orderId: 1, userId: 2, merchantId: 1, driverId: 1, shopStars: 5, driverStars: 5, comment: 'Hot food and fast delivery!', createdAt: new Date(now.getTime() - 90 * 60000) },
    ] as Row[],
    notice: [
      { id: 1, userId: 2, en: 'Delivered! Enjoy 🎉', am: 'ደርሷል! መልካም ምግብ 🎉', orderId: 1, read: true, createdAt: new Date(now.getTime() - 2 * 3600000) },
      { id: 2, userId: 2, en: 'The restaurant is preparing your order 👨‍🍳', am: 'ምግብ ቤቱ ትዕዛዝዎን እያዘጋጀ ነው 👨‍🍳', orderId: 3, read: false, createdAt: new Date(now.getTime() - 3 * 60000) },
    ] as Row[],
    dispatchOffer: [] as Row[],
    appConfig: [] as Row[],
    inquiry: [] as Row[],
    orderPinHistory: [] as Row[],
    referral: [] as Row[],
    pointTx: [] as Row[],
  }

  const nextId: Record<string, number> = {
    city: 2, zone: 3, user: 5, merchant: 12, menuItem: 45, driver: 3,
    order: 4, orderItem: 6, savedAddress: 2, pushSub: 1, otpRequest: 1,
    payout: 1, review: 2, notice: 3, dispatchOffer: 1, inquiry: 1, orderPinHistory: 1,
    referral: 1, pointTx: 1,
  }

  function applySelect(obj: Row, select?: Row): Row {
    if (!select) return { ...obj }
    const out: Row = {}
    for (const [k, v] of Object.entries(select)) {
      if (v) out[k] = obj[k]
    }
    return out
  }

  function hydrate(model: keyof typeof store, row: Row, args?: any): Row {
    const inc = args?.include
    const sel = args?.select
    let base: Row = sel ? {} : { ...row }

    const resolveRel = (relName: string, spec: any): any => {
      if (!spec) return undefined
      const subArgs = typeof spec === 'object' ? spec : {}
      if (model === 'merchant') {
        if (relName === 'zone') {
          const z = store.zone.find((z) => z.id === row.zoneId)
          return z ? hydrate('zone', z, subArgs) : null
        }
        if (relName === 'city') {
          const c = store.city.find((c) => c.id === row.cityId)
          return c ? hydrate('city', c, subArgs) : null
        }
        if (relName === 'owner') {
          const u = row.ownerId ? store.user.find((x) => x.id === row.ownerId) : null
          return u ? hydrate('user', u, subArgs) : null
        }
        if (relName === 'items') {
          let list = store.menuItem.filter((i) => i.merchantId === row.id && matchWhere(i, subArgs.where))
          list = sortRows(list, subArgs.orderBy)
          return list.map((i) => hydrate('menuItem', i, subArgs))
        }
      }
      if (model === 'menuItem' && relName === 'merchant') {
        const m = store.merchant.find((x) => x.id === row.merchantId)
        return m ? hydrate('merchant', m, subArgs) : null
      }
      if (model === 'driver') {
        if (relName === 'zone') {
          const z = store.zone.find((z) => z.id === row.zoneId)
          return z ? hydrate('zone', z, subArgs) : null
        }
        if (relName === 'user') {
          const u = row.userId ? store.user.find((x) => x.id === row.userId) : null
          return u ? hydrate('user', u, subArgs) : null
        }
      }
      if (model === 'order') {
        if (relName === 'items') return store.orderItem.filter((i) => i.orderId === row.id).map((i) => applySelect(i, subArgs.select))
        if (relName === 'user') {
          const u = store.user.find((x) => x.id === row.userId)
          return u ? hydrate('user', u, subArgs) : null
        }
        if (relName === 'merchant') {
          const m = store.merchant.find((x) => x.id === row.merchantId)
          return m ? hydrate('merchant', m, subArgs) : null
        }
        if (relName === 'zone') {
          const z = store.zone.find((x) => x.id === row.zoneId)
          return z ? hydrate('zone', z, subArgs) : null
        }
        if (relName === 'driver') {
          const d = row.driverId ? store.driver.find((x) => x.id === row.driverId) : null
          return d ? hydrate('driver', d, subArgs) : null
        }
        if (relName === 'review') {
          const r = store.review.find((x) => x.orderId === row.id)
          return r ? hydrate('review', r, subArgs) : null
        }
        if (relName === 'offers') {
          let list = store.dispatchOffer.filter((o) => o.orderId === row.id && matchWhere(o, subArgs.where))
          list = sortRows(list, subArgs.orderBy)
          return list.map((o) => hydrate('dispatchOffer', o, subArgs))
        }
        if (relName === 'pinHistory') {
          let list = store.orderPinHistory.filter((h) => h.orderId === row.id && matchWhere(h, subArgs.where))
          list = sortRows(list, subArgs.orderBy)
          if (subArgs.take != null) list = list.slice(0, subArgs.take)
          return list.map((h) => hydrate('orderPinHistory', h, subArgs))
        }
      }
      if (model === 'orderPinHistory' && relName === 'order') {
        const o = store.order.find((x) => x.id === row.orderId)
        return o ? hydrate('order', o, subArgs) : null
      }
      if (model === 'dispatchOffer') {
        if (relName === 'order') {
          const o = store.order.find((x) => x.id === row.orderId)
          return o ? hydrate('order', o, subArgs) : null
        }
        if (relName === 'driver') {
          const d = store.driver.find((x) => x.id === row.driverId)
          return d ? hydrate('driver', d, subArgs) : null
        }
      }
      if (model === 'referral') {
        if (relName === 'referrer') {
          const u = store.user.find((x) => x.id === row.referrerId)
          return u ? hydrate('user', u, subArgs) : null
        }
        if (relName === 'referee') {
          const u = store.user.find((x) => x.id === row.refereeId)
          return u ? hydrate('user', u, subArgs) : null
        }
      }
      if (model === 'pointTx' && relName === 'user') {
        const u = store.user.find((x) => x.id === row.userId)
        return u ? hydrate('user', u, subArgs) : null
      }
      return null
    }

    if (sel) {
      for (const [k, v] of Object.entries(sel)) {
        if (!v) continue
        if (['zone', 'city', 'owner', 'items', 'merchant', 'user', 'driver', 'review', 'order', 'offers', 'pinHistory', 'referrer', 'referee'].includes(k) && !(k in row)) {
          base[k] = resolveRel(k, v)
        } else {
          base[k] = row[k]
        }
      }
    }
    if (inc) {
      for (const [k, v] of Object.entries(inc)) {
        if (v) base[k] = resolveRel(k, v)
      }
    }
    return base
  }

  function makeRepo(model: keyof typeof store, uniqueKeys: string[] = ['id']) {
    const rows = () => store[model]
    const findRow = (where: Row) => rows().find((r) => matchWhere(r, where)) || null

    return {
      async findMany(args: any = {}) {
        let list = rows().filter((r) => matchWhere(r, args.where))
        list = sortRows(list, args.orderBy)
        if (args.take != null) list = list.slice(0, args.take)
        return list.map((r) => hydrate(model, r, args))
      },
      async findFirst(args: any = {}) {
        let list = rows().filter((r) => matchWhere(r, args.where))
        list = sortRows(list, args.orderBy)
        return list[0] ? hydrate(model, list[0], args) : null
      },
      async findUnique(args: any) {
        const r = findRow(args.where)
        return r ? hydrate(model, r, args) : null
      },
      async findUniqueOrThrow(args: any) {
        const r = findRow(args.where)
        if (!r) throw Object.assign(new Error('NOT_FOUND'), { status: 404 })
        return hydrate(model, r, args)
      },
      async create(args: any) {
        const d = { ...args.data }
        if (model !== 'setting' && model !== 'telegramLink' && model !== 'appConfig' && d.id === undefined) {
          d.id = nextId[model]++
        }
        if (d.createdAt === undefined && ['user', 'order', 'savedAddress', 'pushSub', 'otpRequest', 'telegramLink', 'payout', 'review', 'notice', 'dispatchOffer', 'inquiry', 'orderPinHistory', 'referral', 'pointTx'].includes(model)) {
          d.createdAt = new Date()
        }
        if (model === 'appConfig') d.updatedAt = new Date()
        if (model === 'inquiry') {
          d.status = d.status ?? 'OPEN'
          d.emailed = d.emailed ?? false
          d.telegramSent = d.telegramSent ?? false
          d.email = d.email ?? null
          d.adminNote = d.adminNote ?? null
        }
        // defaults
        if (model === 'user') {
          if (!d.role) d.role = 'CUSTOMER'
          d.points = d.points ?? 0
          d.referralCode = d.referralCode ?? null
          d.referredById = d.referredById ?? null
        }
        if (model === 'referral') {
          d.status = d.status ?? 'SIGNED_UP'
          d.batchNo = d.batchNo ?? null
          d.qualifiedAt = d.qualifiedAt ?? null
          d.rewardedAt = d.rewardedAt ?? null
        }
        if (model === 'pointTx') {
          d.orderId = d.orderId ?? null
          d.note = d.note ?? null
        }
        if (model === 'dispatchOffer') {
          d.status = d.status ?? 'PENDING'
          d.wave = d.wave ?? 1
        }
        if (model === 'order') {
          d.orderType = d.orderType ?? 'SHOP'
          d.status = d.status ?? 'CONFIRMED'
          d.driverId = d.driverId ?? null
          d.surgeFee = d.surgeFee ?? 0
          d.pointsUsed = d.pointsUsed ?? 0
          d.pointsDiscount = d.pointsDiscount ?? 0
          d.pickupLat = d.pickupLat ?? null
          d.pickupLon = d.pickupLon ?? null
          d.pickupAddress = d.pickupAddress ?? null
          d.errandTitle = d.errandTitle ?? null
          d.errandDetails = d.errandDetails ?? null
          d.receiverName = d.receiverName ?? null
          d.receiverPhone = d.receiverPhone ?? null
          d.scheduledFor = d.scheduledFor ?? null
          d.paymentMethod = d.paymentMethod ?? 'CASH'
          d.paymentStatus = d.paymentStatus ?? 'UNPAID'
          d.paymentRef = d.paymentRef ?? null
          d.paymentProof = d.paymentProof ?? null
          d.paymentVerifiedAt = d.paymentVerifiedAt ?? null
          d.paymentVerifiedById = d.paymentVerifiedById ?? null
          d.refunded = d.refunded ?? false
          d.tip = d.tip ?? 0
          d.platformCut = d.platformCut ?? 0
          d.deliveryPin = d.deliveryPin ?? null
          d.pinSmsStatus = d.pinSmsStatus ?? null
          d.pinGeneratedAt = d.pinGeneratedAt ?? null
          d.pinGeneratedById = d.pinGeneratedById ?? null
          d.pinGeneratedByName = d.pinGeneratedByName ?? null
          d.pinAttempts = d.pinAttempts ?? 0
          d.prepMinutes = d.prepMinutes ?? null
          d.prepReadyAt = d.prepReadyAt ?? null
          if (d.items?.create) {
            for (const item of d.items.create) {
              store.orderItem.push({ id: nextId.orderItem++, orderId: d.id, name: item.name, qty: item.qty, price: item.price })
            }
            delete d.items
          }
        }
        if (model === 'merchant') {
          d.commissionPct = d.commissionPct ?? 8
          d.active = d.active ?? true
          d.approved = d.approved ?? true
          d.pausedUntil = d.pausedUntil ?? null
        }
        if (model === 'menuItem') {
          d.available = d.available ?? true
          d.approved = d.approved ?? true
          d.pendingName = d.pendingName ?? null
          d.pendingPrice = d.pendingPrice ?? null
          d.optionsJson = d.optionsJson ?? null
        }
        if (model === 'otpRequest') d.attempts = d.attempts ?? 0
        if (model === 'notice') d.read = d.read ?? false
        if (model === 'review') {
          if (store.review.some((x) => x.orderId === d.orderId)) {
            throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
          }
        }
        rows().push(d)
        return hydrate(model, d, args)
      },
      async update(args: any) {
        const r = findRow(args.where)
        if (!r) throw Object.assign(new Error('NOT_FOUND'), { status: 404 })
        for (const [k, v] of Object.entries(args.data)) {
          if (v && typeof v === 'object' && !(v instanceof Date) && 'increment' in v) {
            r[k] = (r[k] ?? 0) + (v as any).increment
          } else if (v && typeof v === 'object' && !(v instanceof Date) && 'decrement' in v) {
            r[k] = (r[k] ?? 0) - (v as any).decrement
          } else {
            r[k] = v
          }
        }
        return hydrate(model, r, args)
      },
      async updateMany(args: any) {
        const list = rows().filter((r) => matchWhere(r, args.where))
        for (const r of list) Object.assign(r, args.data)
        return { count: list.length }
      },
      async upsert(args: any) {
        const r = findRow(args.where)
        if (r) {
          Object.assign(r, args.update)
          if (model === 'appConfig') r.updatedAt = new Date()
          return hydrate(model, r, args)
        }
        return this.create({ data: args.create, ...args })
      },
      async delete(args: any) {
        const idx = rows().findIndex((r) => matchWhere(r, args.where))
        if (idx < 0) throw Object.assign(new Error('NOT_FOUND'), { status: 404 })
        const [removed] = rows().splice(idx, 1)
        return removed
      },
      async deleteMany(args: any = {}) {
        const before = rows().length
        store[model] = rows().filter((r) => !matchWhere(r, args.where)) as any
        return { count: before - store[model].length }
      },
      async count(args: any = {}) {
        return rows().filter((r) => matchWhere(r, args.where)).length
      },
      async aggregate(args: any = {}) {
        const list = rows().filter((r) => matchWhere(r, args.where))
        const out: any = {}
        if (args._count) out._count = typeof args._count === 'object' ? { _all: list.length } : list.length
        if (args._sum) {
          out._sum = {}
          for (const k of Object.keys(args._sum)) {
            out._sum[k] = list.length ? list.reduce((s, r) => s + (Number(r[k]) || 0), 0) : null
          }
        }
        if (args._avg) {
          out._avg = {}
          for (const k of Object.keys(args._avg)) {
            const vals = list.map((r) => r[k]).filter((v) => typeof v === 'number')
            out._avg[k] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
          }
        }
        return out
      },
      async groupBy(args: any) {
        const list = rows().filter((r) => matchWhere(r, args.where))
        const groups = new Map<string, Row[]>()
        for (const r of list) {
          const key = JSON.stringify(args.by.map((f: string) => r[f]))
          const arr = groups.get(key) || []
          arr.push(r)
          groups.set(key, arr)
        }
        const res: any[] = []
        for (const arr of groups.values()) {
          const g: any = {}
          for (const f of args.by) g[f] = arr[0][f]
          if (args._count) g._count = { _all: arr.length }
          if (args._sum) {
            g._sum = {}
            for (const k of Object.keys(args._sum)) g._sum[k] = arr.reduce((s, r) => s + (Number(r[k]) || 0), 0)
          }
          if (args._avg) {
            g._avg = {}
            for (const k of Object.keys(args._avg)) {
              const vals = arr.map((r) => r[k]).filter((v) => typeof v === 'number')
              g._avg[k] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
            }
          }
          res.push(g)
        }
        return res
      },
    }
  }

  const client: any = {
    city: makeRepo('city'),
    zone: makeRepo('zone'),
    user: makeRepo('user'),
    merchant: makeRepo('merchant'),
    menuItem: makeRepo('menuItem'),
    driver: makeRepo('driver'),
    order: makeRepo('order'),
    orderItem: makeRepo('orderItem'),
    setting: makeRepo('setting', ['key']),
    savedAddress: makeRepo('savedAddress'),
    pushSub: makeRepo('pushSub'),
    otpRequest: makeRepo('otpRequest'),
    telegramLink: makeRepo('telegramLink', ['phone']),
    payout: makeRepo('payout'),
    review: makeRepo('review'),
    notice: makeRepo('notice'),
    dispatchOffer: makeRepo('dispatchOffer'),
    appConfig: makeRepo('appConfig', ['key']),
    inquiry: makeRepo('inquiry'),
    orderPinHistory: makeRepo('orderPinHistory'),
    referral: makeRepo('referral'),
    pointTx: makeRepo('pointTx'),
    async $transaction(fn: (tx: any) => Promise<any>) {
      return fn(client)
    },
    async $queryRaw() {
      return [1]
    },
    async $disconnect() {},
  }
  return client as unknown as PrismaClient
}

function normalizeDatabaseUrl(raw: string): string {
  let s = raw.trim()
  if (/^psql\s+/i.test(s)) s = s.replace(/^psql\s+/i, '').trim()
  s = s.replace(/^['"]|['"]$/g, '').trim()
  const m = s.match(/^(postgres(?:ql)?:\/\/)(.+)@([^@/?#]+(?:[/?#].*)?)$/i)
  if (m) {
    const [, proto, creds, hostAndRest] = m
    const colon = creds.indexOf(':')
    if (colon > 0) {
      const user = creds.slice(0, colon)
      const passRaw = creds.slice(colon + 1)
      let decoded = passRaw
      try { decoded = decodeURIComponent(passRaw) } catch { /* keep raw */ }
      s = `${proto}${user}:${encodeURIComponent(decoded)}@${hostAndRest}`
    }
  }
  try {
    const u = new URL(s)
    const isLocal = u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '::1'
    if (/^postgres(ql)?:$/i.test(u.protocol) && !isLocal) {
      const curCt = Number(u.searchParams.get('connect_timeout') || '0')
      if (!curCt || curCt < 15) u.searchParams.set('connect_timeout', '15')
      if (u.hostname.includes('neon.tech')) {
        const curPt = Number(u.searchParams.get('pool_timeout') || '0')
        if (!curPt || curPt < 15) u.searchParams.set('pool_timeout', '15')
      }
      s = u.toString()
    }
  } catch { /* validated below */ }
  return s
}

export function isDbConnectivityError(err: unknown): boolean {
  const code = String((err as any)?.code || '')
  const msg = String((err as any)?.message || err || '')
  if (code === 'P1001' || code === 'P1002' || code === 'P1017') return true
  return /Can't reach database server|Connection terminated|Server has closed the connection|DB_CONNECT_TIMEOUT|ECONNRESET|ETIMEDOUT|EAI_AGAIN/i.test(msg)
}

function isPreConnectDbError(err: unknown): boolean {
  const code = String((err as any)?.code || '')
  const msg = String((err as any)?.message || err || '')
  if (code === 'P1001' || code === 'P1002') return true
  return /Can't reach database server|DB_CONNECT_TIMEOUT|ETIMEDOUT|EAI_AGAIN/i.test(msg)
}

const READ_METHODS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  '$queryRaw',
  '$queryRawUnsafe',
])

const dbHolder: { client: PrismaClient | null; isMock: boolean } = { client: null, isMock: false }

export function isMockDatabase(): boolean {
  return dbHolder.isMock
}

export function fallbackToMockDatabase(reason: string): void {
  const prev = dbHolder.client
  if (prev && !dbHolder.isMock) {
    prev.$disconnect().catch(() => {})
  }
  dbHolder.client = createMockPrisma()
  dbHolder.isMock = true
  console.warn(`[AI Studio] ${reason} — using in-memory mock database seeded for Durame`)
}

async function runWithDbRetry<T>(method: string, invoke: () => Promise<T>): Promise<T> {
  const isRead = READ_METHODS.has(method)
  const delays = [350, 900]
  let attempt = 0
  while (true) {
    try {
      return await invoke()
    } catch (err) {
      const retryable = isRead ? isDbConnectivityError(err) : isPreConnectDbError(err)
      if (!retryable || dbHolder.isMock || attempt >= delays.length) throw err
      const waitMs = delays[attempt++]
      await new Promise((r) => setTimeout(r, waitMs))
    }
  }
}

export function initDatabase(): PrismaClient {
  if (!process.env.DATABASE_URL) {
    dbHolder.client = createMockPrisma()
    dbHolder.isMock = true
    console.warn('[AI Studio] DATABASE_URL not set — using in-memory mock database seeded for Durame')
  } else {
    const normalized = normalizeDatabaseUrl(process.env.DATABASE_URL)
    process.env.DATABASE_URL = normalized
    try {
      new URL(normalized)
    } catch {
      console.error('[AI Studio] DATABASE_URL is not a valid URL (check port number, quotes, or special characters in password)')
    }
    try {
      dbHolder.client = new PrismaClient()
      dbHolder.isMock = false
    } catch (err) {
      dbHolder.client = createMockPrisma()
      dbHolder.isMock = true
      console.warn('[AI Studio] PrismaClient failed to initialize — using in-memory mock database', err)
    }
  }
  const delegateCache = new Map<string | symbol, any>()
  return new Proxy({} as PrismaClient, {
    get(_target, prop) {
      const target = dbHolder.client as any
      const val = target?.[prop]
      if (typeof val === 'function') {
        const key = String(prop)
        if (key === '$queryRaw' || key === '$queryRawUnsafe' || key === '$transaction') {
          return (...args: any[]) => runWithDbRetry(key, () => (dbHolder.client as any)[prop](...args))
        }
        return val.bind(target)
      }
      if (val && typeof val === 'object') {
        if (!delegateCache.has(prop)) {
          delegateCache.set(
            prop,
            new Proxy({}, {
              get(_dt, method) {
                const curDelegate = (dbHolder.client as any)?.[prop]
                const fn = curDelegate?.[method]
                if (typeof fn !== 'function') return fn
                const methodKey = String(method)
                return (...args: any[]) =>
                  runWithDbRetry(methodKey, () => {
                    const liveDelegate = (dbHolder.client as any)[prop]
                    return liveDelegate[method](...args)
                  })
              },
            })
          )
        }
        return delegateCache.get(prop)
      }
      return val
    },
  })
}
