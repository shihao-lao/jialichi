// Local simulator only. No test login endpoints or credentials in the app bundle.
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { Pool } = require('pg')
const auto = require('miniprogram-automator')
const { testDatabase } = require('./test-db')
const { day } = require('../mini/domain/meal')

const port = 34179
const address = 'http://127.0.0.1:' + port
const marker = 'jlc-local-trial'

function prepare() {
  const dir = execFileSync(process.execPath, ['tools/release.js'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      WX_APP_ID: 'wx0000000000000000',
      API_URL: 'https://trial.invalid'
    }
  }).trim()
  assert.match(dir, /^work[\\/]release-[a-zA-Z0-9_-]+$/)
  const config = require('../project.config.json')
  const fixture = {
    ...config,
    projectname: marker,
    appid: 'touristappid',
    setting: { ...config.setting, urlCheck: false }
  }
  fs.writeFileSync(
    dir + '/project.config.json',
    JSON.stringify(fixture, null, 2)
  )
  fs.writeFileSync(
    dir + '/mini/config.js',
    'module.exports=' + JSON.stringify({ baseUrl: address })
  )
  fs.appendFileSync(
    dir + '/mini/app.js',
    '\ngetApp().localTrial=' + JSON.stringify(marker)
  )
  console.log(dir)
}

async function waitForPage(app, route, selector, timeout = 10000) {
  const start = Date.now()
  let page
  while (Date.now() - start < timeout) {
    page = await app.currentPage()
    if (page && page.path === 'pages/' + route && (await page.$(selector)))
      return page
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  throw Error(
    '未进入 ' +
      route +
      ' ' +
      selector +
      '，当前页面 ' +
      page?.path +
      ' ' +
      ((await page?.data('error')) || '')
  )
}

async function scenario(app, cookCode) {
  let token = ''
  const call = async (path, method = 'GET', data) => {
    const r = await fetch(address + '/v1' + path, {
      method,
      headers: {
        authorization: 'Bearer ' + token,
        'x-request-id': randomUUID()
      },
      body: JSON.stringify(data)
    })
    const json = await r.json()
    assert.equal(r.status, 200, json.message)
    return json.data
  }
  token = (await call('/sessions', 'POST', { code: cookCode, name: '大厨' }))
    .token
  const family =
    '/families/' + (await call('/families', 'POST', { name: '联调家庭' })).id
  const dish = await call(family + '/dishes', 'POST', {
    name: '番茄炒蛋',
    c: 2,
    live: true
  })
  const card = await call(family + '/invites', 'POST', {})
  await app.reLaunch('/pages/family?invite=' + card.token)
  let p = await waitForPage(app, 'login', '.wx-login')
  assert.equal(await p.data('invited'), true)
  assert.equal(await p.$('.try-demo'), null)
  await (await p.$('.wx-login')).tap()
  p = await waitForPage(app, 'family', '.card .btn')
  assert.equal(await p.data('invite.name'), '联调家庭')
  assert.equal(await p.data('hasFamily'), false)
  await (await p.$('.card .btn')).tap()
  await p.waitFor(600)
  assert.equal(await p.data('invite.state'), 'pending')
  const { pending } = await call(family + '/members')
  assert.equal(pending.length, 1)
  await call(family + '/join-requests/' + pending[0].id, 'PATCH', {
    approve: true
  })
  await (await p.$('.card .btn')).tap()
  p = await waitForPage(app, 'menu', '.plus')
  assert.equal(await p.data('chef'), false)
  assert.equal((await p.$$('.navitem')).length, 3)
  console.log('T01 invitation, test login, approval and member menu PASS')
  await (await p.$('.plus')).tap()
  await p.waitFor('.bar .btn')
  assert.equal(await p.data('dirty'), true)
  await (await p.$('.bar .btn')).tap()
  await p.waitFor('.sheet input')
  await (await p.$('.sheet input')).input('少盐')
  await (await p.$('.sheet .btn')).tap()
  p = await waitForPage(app, 'table', '.card')
  const view = family + '/meals/' + day() + '/2'
  const order = await call(view)
  assert.equal(order.orders.length, 1)
  assert.equal(order.orders[0].note, '少盐')
  const root = family + '/meals/' + order.id
  await call(root + '/confirm', 'POST', {
    ids: [dish.id],
    mealVersion: order.version
  })
  await call(root + '/ready', 'POST', {
    mealVersion: (await call(view)).version
  })
  const start = Date.now()
  while ((await p.data('phase')) !== '开饭啦' && Date.now() - start < 10000)
    await p.waitFor(150)
  assert.equal(await p.data('phase'), '开饭啦')
  assert.equal((await p.data('final'))[0].name, '番茄炒蛋')
  console.log('E5 ready in simulator ms', Date.now() - start)
  await call(family + '/members/' + order.orders[0].uid, 'PATCH', {
    role: 'remove'
  })
  p = await waitForPage(app, 'family', '.card .btn')
  assert.equal(await p.data('hasFamily'), false)
  assert.equal(await p.data('orders.length'), 0)
  console.log('T10 removed member returns to empty family PASS')
}

async function run() {
  const connectionString = testDatabase()
  const app = await auto.connect({
    wsEndpoint: 'ws://127.0.0.1:' + (process.env.WX_AUTO_PORT || 19437)
  })
  const db = new Pool({ connectionString })
  const schema = 'test_' + randomUUID().replaceAll('-', '')
  const mocks = []
  let created = false,
    server,
    pool
  try {
    assert.equal(
      await app.evaluate(() => getApp().localTrial),
      marker,
      '必须打开 prepare 生成的临时联调项目'
    )
    await db.query('create schema ' + schema)
    created = true
    process.env.PGOPTIONS = '-c search_path=' + schema
    const storage = require('../dist/db')
    pool = storage.pool
    assert.equal(
      (await pool.query('select current_schema() as name')).rows[0].name,
      schema
    )
    await storage.migrate()
    const cookCode = randomUUID(),
      guestCode = randomUUID()
    server = require('../dist/api').createApi(async (code) => {
      if (code === cookCode || code === guestCode) return code
      throw new storage.Failure(401, '仅限本机联调')
    })
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, '127.0.0.1', resolve)
    })
    const mock = async (name, handler) => {
      await app.mockWxMethod(name, handler)
      mocks.push(name)
    }
    await mock('getStorageSync', function (key) {
      return getApp().fixtureStorage?.[key] || ''
    })
    await mock('setStorageSync', function (key, value) {
      const app = getApp()
      app.fixtureStorage = app.fixtureStorage || {}
      app.fixtureStorage[key] = value
    })
    await mock('removeStorageSync', function (key) {
      if (getApp().fixtureStorage) delete getApp().fixtureStorage[key]
    })
    await mock('login', { code: guestCode })
    await scenario(app, cookCode)
  } finally {
    try {
      if (mocks.length) {
        await app.evaluate(() => {
          delete getApp().fixtureStorage
        })
        await app.reLaunch('/pages/login')
      }
    } finally {
      for (const key of mocks.reverse())
        await app.restoreWxMethod(key).catch(() => {})
      app.disconnect()
      if (server) server.close()
      if (pool) await pool.end()
      if (created) await db.query('drop schema ' + schema + ' cascade')
      await db.end()
    }
  }
}
if (process.argv[2] === 'prepare') prepare()
else
  run().catch((error) => {
    console.error(error.stack)
    process.exitCode = 1
  })
