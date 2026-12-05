import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'

process.env.GO_DELIVERY_NO_LISTEN = '1'
delete process.env.DATABASE_URL

test('SEO endpoints, visitor analytics, active order tracking map payload, and formatted backup work', async () => {
  const { app, ensureDurameDatabase } = await import('./server')
  await ensureDurameDatabase()

  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address() as { port: number }
  const baseUrl = `http://127.0.0.1:${addr.port}`

  try {
    // 1. SEO & AI discovery endpoints
    const robots = await fetch(baseUrl + '/robots.txt')
    assert.equal(robots.status, 200)
    const robotsTxt = await robots.text()
    assert.match(robotsTxt, /Allow:\s*\//)
    assert.match(robotsTxt, /Sitemap:.*\/sitemap\.xml/)

    const sitemap = await fetch(baseUrl + '/sitemap.xml')
    assert.equal(sitemap.status, 200)
    const sitemapXml = await sitemap.text()
    assert.match(sitemapXml, /<loc>.*\/<\/loc>/)
    assert.match(sitemapXml, /<loc>.*\/llms\.txt<\/loc>/)

    const llms = await fetch(baseUrl + '/llms.txt')
    assert.equal(llms.status, 200)
    const llmsTxt = await llms.text()
    assert.match(llmsTxt, /GO DELIVERY/)
    assert.match(llmsTxt, /no subscription plans/i)
    assert.equal(llmsTxt.includes('adikafx6'), false)

    // 2. Visitor counter cookie & daily unique tracking
    const v1 = await fetch(baseUrl + '/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
      body: JSON.stringify({ mode: 'web' }),
    })
    assert.equal(v1.status, 200)
    const v1Json = await v1.json()
    assert.equal(v1Json.totalUnique >= 1, true)
    assert.equal(v1Json.todayUnique >= 1, true)
    const setCookie = v1.headers.get('set-cookie') || ''
    assert.match(setCookie, /gd_vid=/)
    const cookiePair = setCookie.split(';')[0]

    const v2 = await fetch(baseUrl + '/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch', Cookie: cookiePair },
      body: JSON.stringify({ mode: 'app' }),
    })
    assert.equal(v2.status, 200)
    const v2Json = await v2.json()
    assert.equal(v2Json.totalVisits, v1Json.totalVisits + 1)
    assert.equal(v2Json.totalUnique, v1Json.totalUnique)
    assert.equal(v2Json.todayUnique, v1Json.todayUnique)

    // 3. Admin stats & formatted organized backup
    const admSetup = await fetch(baseUrl + '/auth/admin-setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'adminpass123' }),
    })
    const admJson = await admSetup.json()
    const adminTok = admJson.token as string
    assert.ok(adminTok)

    const statsRes = await fetch(baseUrl + '/admin/stats', {
      headers: { Authorization: 'Bearer ' + adminTok },
    })
    assert.equal(statsRes.status, 200)
    const stats = await statsRes.json()
    assert.ok(stats.visitors)
    assert.equal(stats.visitors.totalVisits >= 2, true)
    assert.equal(stats.visitors.webVisits >= 1, true)
    assert.equal(stats.visitors.appVisits >= 1, true)

    const backupRes = await fetch(baseUrl + '/admin/backup', {
      headers: { Authorization: 'Bearer ' + adminTok },
    })
    assert.equal(backupRes.status, 200)
    const rawBackup = await backupRes.text()
    assert.equal(rawBackup.includes('\n  "summary":'), true)
    const parsedBackup = JSON.parse(rawBackup)
    assert.ok(parsedBackup.summary)
    assert.ok(parsedBackup.summary.visitors)
    assert.ok(Array.isArray(parsedBackup.orders))
    assert.ok(parsedBackup.orders[0].merchantName)

    // 4. Customer active order tracking before rider is assigned (CONFIRMED/PREPARING)
    const signupRes = await fetch(baseUrl + '/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Track Tester', phone: '0911998877', password: 'testpass123' }),
    })
    const signup = await signupRes.json()
    const custTok = signup.token as string
    const mersRes = await fetch(baseUrl + '/merchants?cityId=1')
    const mers = await mersRes.json()
    const ordRes = await fetch(baseUrl + '/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + custTok },
      body: JSON.stringify({
        merchantId: mers[0].id,
        items: [{ menuItemId: mers[0].items[0].id, qty: 1 }],
        lat: 7.236,
        lon: 37.902,
        tip: 0,
      }),
    })
    assert.equal(ordRes.status, 201)
    const createdOrd = await ordRes.json()

    const trackRes = await fetch(baseUrl + `/orders/${createdOrd.id}/track`, {
      headers: { Authorization: 'Bearer ' + custTok },
    })
    assert.equal(trackRes.status, 200)
    const track = await trackRes.json()
    assert.equal(track.id, createdOrd.id)
    assert.ok(track.merchant?.lat && track.merchant?.lon)
    assert.ok(track.cust?.lat && track.cust?.lon)
    assert.equal(track.driver, null)

    // 5. Security regression checks: push endpoint SSRF rejection, merchant category enum validation, Host header safety
    const badPush = await fetch(baseUrl + '/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + custTok },
      body: JSON.stringify({
        endpoint: 'https://[::1]:8080/internal-hook',
        keys: { p256dh: 'test-p256dh-key', auth: 'test-auth-key' },
        lang: 'en',
      }),
    })
    assert.equal(badPush.status, 400)

    const badVert = await fetch(baseUrl + '/merchants?cityId=1&vertical=' + encodeURIComponent('ArbitraryCategory123'))
    assert.equal(badVert.status, 400)

    const forgedRobots = await fetch(baseUrl + '/robots.txt', {
      headers: { 'X-Forwarded-Host': 'evil.com/path?x=1' },
    })
    assert.equal(forgedRobots.status, 200)
    const forgedRobotsTxt = await forgedRobots.text()
    assert.match(forgedRobotsTxt, /Sitemap: https?:\/\/godelivery\.et\/sitemap\.xml/)
  } finally {
    server.closeAllConnections?.()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
