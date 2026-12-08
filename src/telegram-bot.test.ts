import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockPrisma } from './mock-db'
import { clearBotSessions, handleBotInput, isValidWebhookUrl, verifySecretHeader } from './telegram-bot'

async function makeDeps() {
  const db = createMockPrisma()
  const shop1 = await db.merchant.create({
    data: {
      cityId: 1,
      zoneId: 1,
      name: 'Durame Hardware & Building',
      vertical: 'Construction Material',
      lat: 7.236,
      lon: 37.902,
      address: 'Commercial Road',
      approved: true,
    },
  })
  await db.merchant.create({
    data: {
      cityId: 1,
      zoneId: 1,
      name: 'Hambericho Hardware & Tools',
      vertical: 'Construction Material',
      lat: 7.237,
      lon: 37.901,
      address: 'Hospital Road',
      approved: true,
    },
  })
  const hammer = await db.menuItem.create({
    data: {
      merchantId: shop1.id,
      name: 'Claw Hammer',
      priceEtb: 480,
      available: true,
      approved: true,
    },
  })
  return {
    db,
    hwShopId: shop1.id,
    hammerId: hammer.id,
    created: [] as number[],
    cancelled: [] as number[],
    deps: {
      db,
      getFees: async () => ({ feeBase: 30, feeBaseKm: 1, feePerKm: 10, platformCut: 5, autoAccept: 1, askDriverFirst: 1 }),
      etaOf: (km: number) => {
        const a = Math.round(12 + km * 4)
        return { etaMin: a, etaMax: a + 10 }
      },
      emitOrderCreated: (o: { id: number }) => { void o },
      onOrderCancelled: (o: { id: number }) => { void o },
    },
  }
}

test('Telegram Bot browses Construction Material with motorbike notice and blocks Observe Mode ordering', async () => {
  clearBotSessions()
  const { deps, hwShopId, hammerId } = await makeDeps()

  // Welcome menu includes Construction Material
  const start = await handleBotInput(deps, { chatId: 'test-1', text: '/start' })
  assert.match(start.text, /GO DELIVERY/)
  const flatBtns = (start.buttons || []).flat().map((b) => b.callbackData)
  assert.ok(flatBtns.includes('cat:Construction Material'))

  // Browse Construction Material category
  const cm = await handleBotInput(deps, { chatId: 'test-1', callbackData: 'cat:Construction Material' })
  assert.match(cm.text, /Durame Hardware & Building/)
  assert.match(cm.text, /Hambericho Hardware & Tools/)
  assert.match(cm.text, /Motorbike delivery/)

  // Set location to Addis Ababa (Observe Mode) and verify add-to-cart is blocked
  const addis = await handleBotInput(deps, { chatId: 'test-1', location: { lat: 9.03, lon: 38.74 } })
  assert.match(addis.text, /Observe Mode/)
  const blockedAdd = await handleBotInput(deps, { chatId: 'test-1', callbackData: `add:${hwShopId}:${hammerId}` })
  assert.match(blockedAdd.text, /Observe Mode/)
})

test('Telegram Bot places, tracks, and cancels a Construction Material order inside Durame 10 km zone', async () => {
  clearBotSessions()
  const { deps, hwShopId, hammerId } = await makeDeps()

  // Linked customer inside Durame
  await handleBotInput(deps, { chatId: 'test-2', phone: '0911000002', location: { lat: 7.236, lon: 37.902 } })
  const addRes = await handleBotInput(deps, { chatId: 'test-2', phone: '0911000002', callbackData: `add:${hwShopId}:${hammerId}` })
  assert.match(addRes.text, /Claw Hammer/)

  const cartRes = await handleBotInput(deps, { chatId: 'test-2', phone: '0911000002', callbackData: 'cart' })
  assert.match(cartRes.text, /Total \(Cash on Delivery\): ETB 510/)

  const orderRes = await handleBotInput(deps, { chatId: 'test-2', phone: '0911000002', callbackData: 'confirm_order' })
  assert.ok(orderRes.orderCreatedId && orderRes.orderCreatedId > 0)
  assert.match(orderRes.text, /Order confirmed!/)

  const myOrders = await handleBotInput(deps, { chatId: 'test-2', phone: '0911000002', text: '/orders' })
  assert.match(myOrders.text, new RegExp(`#${orderRes.orderCreatedId}`))

  const cancelRes = await handleBotInput(deps, { chatId: 'test-2', phone: '0911000002', callbackData: `cancel:${orderRes.orderCreatedId}` })
  assert.match(cancelRes.text, /Order cancelled/)
})

test('Telegram Bot auto-creates customer account for new shared phone and requests real GPS location', async () => {
  clearBotSessions()
  const { db, deps, hwShopId, hammerId } = await makeDeps()
  const newCustomers: Array<{ id: number; name: string; phone: string; source: string }> = []
  const depsWithHook = {
    ...deps,
    onCustomerCreated: (user: { id: number; name: string; phone: string }, source: string) => {
      newCustomers.push({ ...user, source })
    },
  }

  const askLoc = await handleBotInput(depsWithHook, { chatId: 'new-tg-user', callbackData: 'ask_location' })
  assert.equal(askLoc.requestLocation, true)

  await handleBotInput(depsWithHook, { chatId: 'new-tg-user', phone: '0911998877', contactName: 'Dawit T.', location: { lat: 7.236, lon: 37.902 } })
  await handleBotInput(depsWithHook, { chatId: 'new-tg-user', callbackData: `add:${hwShopId}:${hammerId}` })
  const orderRes = await handleBotInput(depsWithHook, { chatId: 'new-tg-user', callbackData: 'confirm_order' })
  assert.ok(orderRes.orderCreatedId && orderRes.orderCreatedId > 0)

  const createdOrder = await db.order.findUnique({ where: { id: orderRes.orderCreatedId } })
  assert.ok(createdOrder?.deliveryNote?.startsWith('[Telegram Bot]'))
  const createdUser = await db.user.findUnique({ where: { phone: '0911998877' } })
  assert.equal(createdUser?.name, 'Dawit T.')
  assert.equal(createdUser?.role, 'CUSTOMER')
  assert.equal(newCustomers.length, 1)
  assert.equal(newCustomers[0].phone, '0911998877')
  assert.equal(newCustomers[0].source, 'Telegram Bot')
})

test('Telegram webhook URL & secret header validation rejects unsafe URLs and wrong secrets', () => {
  assert.equal(isValidWebhookUrl('https://duramego.example.com/telegram/webhook'), true)
  assert.equal(isValidWebhookUrl('https://fcm.googleapis.com/fcm/send/abc123'), true)
  assert.equal(isValidWebhookUrl('http://duramego.example.com/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://localhost/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://sub.localhost/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://127.0.0.1/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://127.0.0.2/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://0.0.0.0/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://100.64.0.1/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://169.254.169.254/latest/meta-data/'), false)
  assert.equal(isValidWebhookUrl('https://192.168.1.5/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://[::1]/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://[fe80::1]/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://[fc00::1]/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://[::ffff:127.0.0.1]/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://user:pass@duramego.example.com/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://metadata.google.internal/computeMetadata/v1/'), false)
  assert.equal(isValidWebhookUrl('https://intranet/webhook'), false)

  assert.equal(verifySecretHeader('my-secret-token', 'my-secret-token'), true)
  assert.equal(verifySecretHeader('my-secret-token', 'wrong'), false)
  assert.equal(verifySecretHeader(undefined, 'anything'), false)
})

test('Zero-app Telegram stranger confirms order once, shares contact, and immediately records order in app', async () => {
  clearBotSessions()
  const { db, deps, hwShopId, hammerId } = await makeDeps()
  let emittedCount = 0
  deps.emitOrderCreated = (o) => {
    emittedCount++
    void o
  }

  // Stranger opens bot, browses, adds item, and shares Durame location (never logged into web app)
  await handleBotInput(deps, { chatId: 'stranger-99', text: '/start' })
  await handleBotInput(deps, { chatId: 'stranger-99', callbackData: `add:${hwShopId}:${hammerId}` })
  const locCart = await handleBotInput(deps, { chatId: 'stranger-99', location: { lat: 7.236, lon: 37.902 } })
  assert.match(locCart.text, /Total \(Cash on Delivery\)/)
  assert.ok((locCart.buttons || []).flat().some((b) => b.callbackData === 'confirm_order'))

  // Tap confirm -> prompts for Telegram phone contact sharing
  const askPhone = await handleBotInput(deps, { chatId: 'stranger-99', callbackData: 'confirm_order' })
  assert.equal(askPhone.requestContact, true)
  assert.equal(askPhone.orderCreatedId, undefined)

  // User shares Telegram contact -> order places and records immediately without a second tap
  const placed = await handleBotInput(deps, {
    chatId: 'stranger-99',
    phone: '0911554433',
    contactName: 'Kebede M.',
    callbackData: 'phone_shared',
  })
  assert.ok(placed.orderCreatedId && placed.orderCreatedId > 0)
  assert.match(placed.text, /Order confirmed!/)
  assert.equal(emittedCount, 1)

  const ord = await db.order.findUnique({ where: { id: placed.orderCreatedId } })
  assert.ok(ord?.deliveryNote?.startsWith('[Telegram Bot]'))
  const cust = await db.user.findUnique({ where: { phone: '0911554433' } })
  assert.equal(cust?.name, 'Kebede M.')
  assert.equal(cust?.role, 'CUSTOMER')
})

test('Telegram Bot restricts /admin to 0974550540 and lets admin inspect inbox and approve shops', async () => {
  clearBotSessions()
  let approvedNotified = 0
  const { db, deps } = await makeDeps()
  ;(deps as any).onMerchantApproved = () => { approvedNotified++ }

  await db.inquiry.create({
    data: {
      kind: 'Become a Rider',
      name: 'Dawit Bekele',
      phone: '0912345678',
      email: 'dawit@example.com',
      message: 'I have a motorbike in Durame and want to deliver.',
    },
  })
  const z = await db.zone.findFirst({ where: { cityId: 1 } })
  const pendingShop = await db.merchant.create({
    data: {
      cityId: 1,
      zoneId: z!.id,
      name: 'Selam Pastry House',
      vertical: 'Food',
      lat: 7.236,
      lon: 37.902,
      address: 'Stadium Road',
      approved: false,
    },
  })

  // Regular user cannot open /admin or click adm:inbox
  const custAdmin = await handleBotInput(deps, { chatId: 'cust-1', phone: '0911000002', text: '/admin' })
  assert.match(custAdmin.text, /Admin access is restricted/)
  const custCb = await handleBotInput(deps, { chatId: 'cust-1', callbackData: 'adm:inbox' })
  assert.match(custCb.text, /Admin access is restricted/)

  // Admin 0974550540 gets Admin Panel button on /start
  const admStart = await handleBotInput(deps, { chatId: 'adm-1', phone: '0974550540', text: '/start' })
  assert.ok((admStart.buttons || []).flat().some((b) => b.callbackData === 'adm:home'))

  const admHome = await handleBotInput(deps, { chatId: 'adm-1', text: '/admin' })
  assert.match(admHome.text, /Open Inbox Requests: 1/)
  assert.match(admHome.text, /Pending Shop Approvals: 1/)

  const admInbox = await handleBotInput(deps, { chatId: 'adm-1', callbackData: 'adm:inbox' })
  assert.match(admInbox.text, /Dawit Bekele/)
  const markRev = await handleBotInput(deps, { chatId: 'adm-1', callbackData: 'adm:inq:1:REVIEWED' })
  assert.match(markRev.text, /marked REVIEWED/)
  const revRow = await db.inquiry.findUnique({ where: { id: 1 } })
  assert.equal(revRow?.status, 'REVIEWED')

  const admApprove = await handleBotInput(deps, { chatId: 'adm-1', callbackData: `adm:approve:${pendingShop.id}` })
  assert.match(admApprove.text, /Approved shop: Selam Pastry House/)
  assert.equal(approvedNotified, 1)
  const shopRow = await db.merchant.findUnique({ where: { id: pendingShop.id } })
  assert.equal(shopRow?.approved, true)
})

test('Telegram customer checkout does not generate or expose a PIN, and Admin Bot manages manual PIN & SMS', async () => {
  clearBotSessions()
  let pinChangedCount = 0
  const { db, deps, hwShopId, hammerId } = await makeDeps()
  ;(deps as any).onPinChanged = () => { pinChangedCount++ }

  // Customer places order via Telegram -> deliveryPin stays null and no PIN appears in customer reply
  await handleBotInput(deps, { chatId: 'tg-cust-1', phone: '0911778899', contactName: 'Hanna K.', location: { lat: 7.236, lon: 37.902 } })
  await handleBotInput(deps, { chatId: 'tg-cust-1', callbackData: `add:${hwShopId}:${hammerId}` })
  const custConfirm = await handleBotInput(deps, { chatId: 'tg-cust-1', callbackData: 'confirm_order' })
  assert.ok(custConfirm.orderCreatedId && custConfirm.orderCreatedId > 0)
  assert.doesNotMatch(custConfirm.text, /Delivery PIN:/i)

  const ordId = custConfirm.orderCreatedId
  const created = await db.order.findUnique({ where: { id: ordId } })
  assert.equal(created?.deliveryPin, null)
  assert.equal(created?.pinSmsStatus, null)

  // Non-admin blocked from adm:pin and adm:pingen
  const nonAdmPin = await handleBotInput(deps, { chatId: 'tg-cust-1', callbackData: 'adm:pin' })
  assert.match(nonAdmPin.text, /Admin access is restricted/)
  const nonAdmGen = await handleBotInput(deps, { chatId: 'tg-cust-1', callbackData: `adm:pingen:${ordId}` })
  assert.match(nonAdmGen.text, /Admin access is restricted/)

  // Admin 0974550540 opens /admin -> sees Generate Delivery PIN button
  const admHome = await handleBotInput(deps, { chatId: 'adm-pin-1', phone: '0974550540', text: '/admin' })
  assert.ok((admHome.buttons || []).flat().some((b) => b.callbackData === 'adm:pin'))

  // Tap adm:pin -> prompts Enter Order ID
  const askOrd = await handleBotInput(deps, { chatId: 'adm-pin-1', callbackData: 'adm:pin' })
  assert.match(askOrd.text, /Enter Order ID\./)

  // Enter order ID BEFORE driver is assigned -> rejected cleanly
  const noDrv = await handleBotInput(deps, { chatId: 'adm-pin-1', text: String(ordId) })
  assert.match(noDrv.text, /does not have an assigned driver yet/)

  // Assign a driver, then admin enters Order ID -> shows masked phone + confirm button
  const drv = await db.driver.findFirst({ where: { status: 'AVAILABLE' } })
  assert.ok(drv)
  await db.order.update({ where: { id: ordId }, data: { driverId: drv.id, status: 'ASSIGNED', assignedAt: new Date() } })

  await handleBotInput(deps, { chatId: 'adm-pin-1', callbackData: 'adm:pin' })
  const confirmPrompt = await handleBotInput(deps, { chatId: 'adm-pin-1', text: String(ordId) })
  assert.match(confirmPrompt.text, /0911\*\*\*899/)
  assert.doesNotMatch(confirmPrompt.text, /0911778899/)
  assert.ok((confirmPrompt.buttons || []).flat().some((b) => b.callbackData === `adm:pingen:${ordId}`))

  // Confirm Generate PIN -> shows PIN ONLY to admin, full customer phone, exact SMS, and Copy Message button
  const generated = await handleBotInput(deps, { chatId: 'adm-pin-1', callbackData: `adm:pingen:${ordId}` })
  assert.match(generated.text, /🔑 PIN: \d{4}/)
  assert.match(generated.text, /\(Admin Only\)/)
  assert.match(generated.text, /0911778899/)
  assert.match(generated.text, new RegExp(`Your driver has been assigned for order ${ordId}\\.`))
  const copyBtn = (generated.buttons || []).flat().find((b) => !!b.copyText)
  assert.ok(copyBtn && copyBtn.copyText?.includes(`Your delivery verification PIN is `))
  assert.equal(pinChangedCount, 1)

  const ordAfterGen = await db.order.findUnique({ where: { id: ordId } })
  const firstPin = ordAfterGen?.deliveryPin
  assert.ok(firstPin && /^\d{4}$/.test(firstPin))
  assert.equal(ordAfterGen?.pinSmsStatus, 'PIN_GENERATED')

  // Resend / View Same Message reuses the exact same PIN (never regenerates)
  const resent = await handleBotInput(deps, { chatId: 'adm-pin-1', callbackData: `adm:pinview:${ordId}` })
  assert.match(resent.text, new RegExp(`🔑 PIN: ${firstPin}`))
  assert.equal((await db.order.findUnique({ where: { id: ordId } }))?.deliveryPin, firstPin)

  // Manual SMS status tracking -> mark SMS_SENT
  const marked = await handleBotInput(deps, { chatId: 'adm-pin-1', callbackData: `adm:pinsms:${ordId}:SMS_SENT` })
  assert.match(marked.text, /SMS Status: SMS Sent/)
  assert.equal((await db.order.findUnique({ where: { id: ordId } }))?.pinSmsStatus, 'SMS_SENT')

  // Regenerate requires two-step explicit authorization
  const regenPrompt = await handleBotInput(deps, { chatId: 'adm-pin-1', callbackData: `adm:pinregen:${ordId}` })
  assert.match(regenPrompt.text, /Authorize PIN Regeneration/)
  assert.equal((await db.order.findUnique({ where: { id: ordId } }))?.deliveryPin, firstPin)

  const regenDone = await handleBotInput(deps, { chatId: 'adm-pin-1', callbackData: `adm:pinregen_ok:${ordId}` })
  assert.match(regenDone.text, /🔑 PIN: \d{4}/)
  assert.equal((await db.order.findUnique({ where: { id: ordId } }))?.pinSmsStatus, 'PIN_GENERATED')

  // Customer cannot self-cancel once a driver is already assigned (PIN remains intact)
  const cancelBlocked = await handleBotInput(deps, { chatId: 'tg-cust-1', callbackData: `cancel:${ordId}` })
  assert.match(cancelBlocked.text, /This order can no longer be cancelled\./)
  const stillAssigned = await db.order.findUnique({ where: { id: ordId } })
  assert.ok(stillAssigned?.deliveryPin && /^\d{4}$/.test(stillAssigned.deliveryPin))

  const hist = await db.orderPinHistory.findMany({ where: { orderId: ordId }, orderBy: { id: 'desc' } })
  assert.ok(hist.some((h) => h.action === 'PIN_GENERATED'))
  assert.ok(hist.some((h) => h.action === 'SMS_SMS_SENT'))
  assert.ok(hist.some((h) => h.action === 'SMS_RESEND_PREPARED'))
  assert.ok(hist.some((h) => h.action === 'PIN_REGENERATED'))
})



