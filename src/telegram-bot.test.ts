import test from 'node:test'
import assert from 'node:assert/strict'
import { createMockPrisma } from './mock-db'
import { clearBotSessions, handleBotInput, isValidWebhookUrl, verifySecretHeader } from './telegram-bot'

function makeDeps() {
  const db = createMockPrisma()
  return {
    db,
    created: [] as number[],
    cancelled: [] as number[],
    deps: {
      db,
      getFees: async () => ({ feeBase: 25, feeBaseKm: 1, feePerKm: 10, platformCut: 5, autoAccept: 1, askDriverFirst: 1 }),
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
  const { deps } = makeDeps()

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
  const blockedAdd = await handleBotInput(deps, { chatId: 'test-1', callbackData: 'add:4:11' })
  assert.match(blockedAdd.text, /Observe Mode/)
})

test('Telegram Bot places, tracks, and cancels a Construction Material order inside Durame 10 km zone', async () => {
  clearBotSessions()
  const { deps } = makeDeps()

  // Linked customer inside Durame
  await handleBotInput(deps, { chatId: 'test-2', phone: '0911000002', location: { lat: 7.236, lon: 37.902 } })
  const addRes = await handleBotInput(deps, { chatId: 'test-2', phone: '0911000002', callbackData: 'add:4:11' })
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
  const { db, deps } = makeDeps()

  const askLoc = await handleBotInput(deps, { chatId: 'new-tg-user', callbackData: 'ask_location' })
  assert.equal(askLoc.requestLocation, true)

  await handleBotInput(deps, { chatId: 'new-tg-user', phone: '0911998877', contactName: 'Dawit T.', location: { lat: 7.236, lon: 37.902 } })
  await handleBotInput(deps, { chatId: 'new-tg-user', callbackData: 'add:4:11' })
  const orderRes = await handleBotInput(deps, { chatId: 'new-tg-user', callbackData: 'confirm_order' })
  assert.ok(orderRes.orderCreatedId && orderRes.orderCreatedId > 0)

  const createdOrder = await db.order.findUnique({ where: { id: orderRes.orderCreatedId } })
  assert.ok(createdOrder?.deliveryNote?.startsWith('[Telegram Bot]'))
  const createdUser = await db.user.findUnique({ where: { phone: '0911998877' } })
  assert.equal(createdUser?.name, 'Dawit T.')
  assert.equal(createdUser?.role, 'CUSTOMER')
})

test('Telegram webhook URL & secret header validation rejects unsafe URLs and wrong secrets', () => {
  assert.equal(isValidWebhookUrl('https://duramego.example.com/telegram/webhook'), true)
  assert.equal(isValidWebhookUrl('http://duramego.example.com/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://localhost/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://127.0.0.1/telegram/webhook'), false)
  assert.equal(isValidWebhookUrl('https://192.168.1.5/telegram/webhook'), false)

  assert.equal(verifySecretHeader('my-secret-token', 'my-secret-token'), true)
  assert.equal(verifySecretHeader('my-secret-token', 'wrong'), false)
  assert.equal(verifySecretHeader(undefined, 'anything'), false)
})

test('Zero-app Telegram stranger confirms order once, shares contact, and immediately records order in app', async () => {
  clearBotSessions()
  const { db, deps } = makeDeps()
  let emittedCount = 0
  deps.emitOrderCreated = (o) => {
    emittedCount++
    void o
  }

  // Stranger opens bot, browses, adds item, and shares Durame location (never logged into web app)
  await handleBotInput(deps, { chatId: 'stranger-99', text: '/start' })
  await handleBotInput(deps, { chatId: 'stranger-99', callbackData: 'add:4:11' })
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
  const { db, deps } = makeDeps()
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


