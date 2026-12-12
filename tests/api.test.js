const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
test('PostgreSQL 家庭接口', { skip: !process.env.TEST_DB }, async (t) => {
  const schema = 'test_' + randomUUID().replaceAll('-', '')
  const admin = new (require('pg').Pool)({
    connectionString: process.env.DATABASE_URL
  })
  await admin.query('create schema ' + schema)
  process.env.PGOPTIONS = '-c search_path=' + schema
  const { pool, migrate } = require('../dist/db')
  const { createApi } = require('../dist/api')
  await migrate()
  const prefix = randomUUID()
  const server = createApi(async (code) => prefix + code)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    server.close()
    await pool.end()
    await admin.query('drop schema ' + schema + ' cascade')
    await admin.end()
  })
  async function call(
    token,
    path,
    method = 'GET',
    body = {},
    status = 200,
    key = randomUUID()
  ) {
    const r = await fetch(
      'http://127.0.0.1:' + server.address().port + '/v1' + path,
      {
        method,
        headers: { authorization: 'Bearer ' + token, 'x-request-id': key },
        body: method === 'GET' ? undefined : JSON.stringify(body)
      }
    )
    const result = await r.json()
    assert.equal(r.status, status, path + JSON.stringify(result))
    return result.data
  }
  const auth = async (code) =>
    (await call('', '/sessions', 'POST', { code })).token
  const a = await auth('a'),
    b = await auth('b')
  await call('', '/me', 'GET', {}, 401)
  const id = randomUUID()
  const make = () => call(a, '/families', 'POST', { name: '甲' }, 200, id)
  const home = await make(),
    f = '/families/' + home.id
  assert.equal((await make()).id, home.id)
  assert.equal((await call(a, f)).role, 'admin')
  await call(b, f, 'GET', {}, 403)
  assert.deepEqual((await call(b, '/me')).homes, [])
  const other = await call(b, '/families', 'POST', { name: '乙' })
  const invite = await call(a, f + '/invites', 'POST')
  const apply = () =>
    call(b, '/join-requests', 'POST', { token: invite.token, apply: true })
  await apply()
  await apply()
  await call(b, f, 'GET', {}, 403)
  const pending = (await call(a, f + '/members')).pending
  assert.equal(pending.length, 1)
  await call(a, f + '/join-requests/' + pending[0].id, 'PATCH', {
    approve: true
  })
  assert.equal((await call(b, f)).role, 'member')
  assert.equal((await call(b, '/families/' + other.id)).role, 'admin')
  await call(b, f + '/invites', 'POST', {}, 403)
  const expired = await call(a, f + '/invites', 'POST')
  await pool.query(
    "update invitations set expires=now()-interval '1 hour' where id=$1",
    [expired.id]
  )
  await call(b, '/join-requests', 'POST', { token: expired.token }, 404)
  const uid = (await call(b, '/me')).uid
  const pic = await require('sharp')({
    create: { width: 8, height: 8, channels: 3, background: 'red' }
  })
    .png()
    .toBuffer()
  const asset = (
    await call(a, f + '/assets', 'POST', { image: pic.toString('base64') })
  ).id
  const dish = { name: '红烧肉', c: 1, asset, live: true }
  await call(b, f + '/dishes', 'POST', dish, 403)
  const wish = await call(b, f + '/wishes', 'POST', {
    name: dish.name,
    note: '少糖',
    state: 'published'
  })
  assert.equal((await call(b, f + '/dishes')).length, 0)
  assert.equal((await call(a, f + '/wishes'))[0].state, 'pending')
  await call(b, f + '/wishes/' + wish.id + '/decline', 'POST', {}, 403)
  await call(b, f + '/wishes', 'POST', { name: dish.name }, 409)
  await call(
    b,
    '/families/' + other.id + '/dishes',
    'POST',
    { ...dish, asset: null, wishId: wish.id },
    409
  )
  assert.equal((await call(b, '/families/' + other.id + '/dishes')).length, 0)
  const meat = await call(a, f + '/dishes', 'POST', {
    ...dish,
    wishId: wish.id
  })
  await call(a, f + '/dishes', 'POST', { ...dish, wishId: wish.id }, 409)
  assert.equal((await call(b, f + '/wishes'))[0].state, 'published')
  const suggestion = await call(b, f + '/wishes', 'POST', { name: '蒸蛋' })
  await call(a, f + '/wishes/' + suggestion.id + '/decline', 'POST')
  assert.equal(
    (await call(b, f + '/wishes')).find((x) => x.id === suggestion.id).state,
    'declined'
  )
  assert.equal((await call(b, f + '/dishes')).length, 1)
  assert.ok((await call(b, f + '/assets/' + asset)).image)
  await call(b, '/families/' + other.id + '/assets/' + asset, 'GET', {}, 404)
  await call(b, '/families/' + other.id + '/dishes', 'POST', dish, 404)
  await call(a, f + '/dishes/' + meat.id, 'PATCH', {
    ...dish,
    version: 1,
    live: false
  })
  assert.equal((await call(b, f + '/dishes')).length, 0)
  await call(b, f + '/assets/' + asset, 'GET', {}, 404)
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'chef' })
  const rev = await call(b, f + '/invites', 'POST')
  const day = require('../mini/domain/meal').day()
  const view = (token, slot = 2) =>
    call(token, f + '/meals/' + day + '/' + slot)
  const root = f + '/meals/' + (await view(a)).id
  const order = root + '/orders/me',
    cart = { ids: [meat.id], orderVersion: 0, note: '少糖' }
  await call(b, order, 'PUT', cart, 422)
  await call(a, f + '/dishes/' + meat.id, 'PATCH', { ...dish, version: 2 })
  const req = randomUUID()
  await Promise.all([
    call(a, order, 'PUT', cart),
    call(b, order, 'PUT', cart, 200, req)
  ])
  await call(b, order, 'PUT', cart, 200, req)
  assert.equal((await view(a)).orders.length, 2)
  assert.equal((await view(b, 1)).orders.length, 0)
  const lunch = await view(a, 1)
  const lunchPath = f + '/meals/' + lunch.id
  await call(a, lunchPath + '/orders/me', 'PUT', cart)
  const concurrent = await Promise.allSettled([
    call(b, lunchPath + '/orders/me', 'PUT', cart),
    call(a, lunchPath + '/confirm', 'POST', { ids: cart.ids, mealVersion: 1 })
  ])
  assert.equal(concurrent.filter((x) => x.status === 'fulfilled').length, 1)
  assert.match(
    concurrent.find((x) => x.status === 'rejected').reason.message,
    /409/
  )
  const after = await view(a, 1)
  assert.equal(after.orders.length, after.status === 'OPEN' ? 2 : 1)
  const before = await view(a)
  await call(b, order, 'DELETE', { orderVersion: 1 })
  assert.equal((await view(a)).orders.length, 1)
  await call(
    a,
    root + '/confirm',
    'POST',
    { ids: cart.ids, mealVersion: before.version },
    409
  )
  await call(b, order, 'PUT', { ...cart, orderVersion: 2 })
  const version = (await view(a)).version
  const confirm = (who) =>
    call(who, root + '/confirm', 'POST', {
      ids: cart.ids,
      mealVersion: version
    })
  const race = await Promise.allSettled([confirm(a), confirm(b)])
  assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1)
  assert.match(race.find((x) => x.status === 'rejected').reason.message, /409/)
  await call(b, order, 'PUT', cart, 409)
  await call(a, root + '/ready', 'POST')
  await call(a, f + '/dishes/' + meat.id, 'PATCH', {
    ...dish,
    name: '换了名字',
    version: 3
  })
  assert.equal((await view(a)).final[0].name, '红烧肉')
  assert.equal((await view(a)).status, 'READY')
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'member' })
  assert.equal((await view(b)).orders.length, 1)
  await call(b, '/join-requests', 'POST', { token: rev.token }, 404)
  await call(a, f + '/invites/' + invite.id, 'DELETE')
  await call(b, '/join-requests', 'POST', { token: invite.token }, 404)
  const settings = { active: home.id, session: b },
    app = {}
  global.getApp = () => app
  global.wx = {
    getStorageSync: (k) => settings[k],
    request: async (options) => {
      const response = await fetch(
        'http://127.0.0.1:' + server.address().port + options.url,
        {
          method: options.method,
          headers: options.header,
          body:
            options.method === 'GET' ? undefined : JSON.stringify(options.data)
        }
      )
      options.success({
        statusCode: response.status,
        data: await response.json()
      })
    },
    redirectTo: ({ url }) => {
      app.redirect = url
    }
  }
  const online = require('../mini/pages/online')
  const page = online(0)
  page.query = {}
  page.setData = (patch) => Object.assign(page.data, patch)
  await page.load()
  assert.equal(page.data.phase, '开饭啦')
  assert.equal(page.data.final[0].name, '红烧肉')
  const client = require('../mini/services/meals')
  const change = (who, op, mealVersion, status = 200) =>
    call(who, root + '/' + op, 'POST', { mealVersion }, status)
  const v = (await view(a)).version
  await change(b, 'reopen', v, 403)
  await change(b, 'next', v, 403)
  await change(a, 'reopen', v)
  const open = await view(a)
  assert.equal(open.status, 'OPEN')
  assert.equal(open.orders.length, 2)
  assert.equal(open.final.length, 0)
  await change(a, 'next', open.version, 409)
  await call(b, order, 'PUT', {
    ...cart,
    note: '多放葱',
    orderVersion: (await view(b)).orderVersion
  })
  const reconfirm = async () =>
    call(a, root + '/confirm', 'POST', {
      mealVersion: (await view(a)).version,
      ids: cart.ids
    })
  await reconfirm()
  await change(a, 'reopen', (await view(a)).version)
  await reconfirm()
  await call(a, root + '/ready', 'POST')
  const latest = (await view(a)).version
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'chef' })
  const competing = await Promise.allSettled([
    change(a, 'next', latest),
    change(b, 'next', latest)
  ])
  assert.equal(competing.filter((r) => r.status === 'fulfilled').length, 1)
  assert.match(
    competing.find((r) => r.status === 'rejected').reason.message,
    /409/
  )
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'member' })
  const next = await view(b)
  assert.equal(next.round, 2)
  assert.notEqual(next.id, open.id)
  assert.deepEqual(next.orders, [])
  assert.match(next.history[0].details, /多放葱/)
  assert.doesNotMatch(next.history[0].details, /少糖/)
  assert.match((await view(a)).history[0].details, /少糖/)
  await change(a, 'reopen', latest, 409)
  await call(b, order, 'PUT', cart, 409)
  const tomorrow = require('../mini/domain/meal').calendar().tomorrow
  await client.handle(page, 'date', tomorrow)
  assert.equal(page.data.future, true)
  await client.handle(page, 'pick', meat.id)
  await client.handle(page, 'submit')
  const future = await call(a, f + '/meals/' + tomorrow + '/2')
  assert.equal(future.orders.length, 1)
  assert.equal((await view(a)).orders.length, 0)
  await call(a, f + '/meals/' + future.id + '/confirm', 'POST', {
    mealVersion: future.version,
    ids: cart.ids
  })
  await call(a, f + '/meals/' + future.id + '/ready', 'POST', {}, 409)
  await call(a, f + '/meals/2099-01-01/2', 'GET', {}, 409)
  await client.handle(page, 'date', day)
  assert.equal(page.data.round, 2)
  assert.equal(page.data.pickedCount, 0)
  await client.handle(page, 'slot', 0)
  await client.handle(page, 'pick', meat.id)
  await client.handle(page, 'submit')
  assert.equal(app.redirect, '/pages/table')
  assert.equal((await view(a, 0)).orders.length, 1)
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'remove' })
  assert.equal((await view(a, 0)).orders.length, 0)
  await assert.rejects(() => client.sync(page), /家庭权限/)
  await call(b, '/sessions', 'DELETE')
  await call(b, '/me', 'GET', {}, 401)
})
