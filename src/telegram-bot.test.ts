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
  assert.match(start.text, /DURAMEGO/)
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
