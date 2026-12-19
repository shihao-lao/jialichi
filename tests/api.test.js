const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { testDatabase } = require('../tools/test-db')
const skip = process.env.TEST_DB !== '1'
test('PostgreSQL 家庭接口', { skip }, async (t) => {
  const schema = 'test_' + randomUUID().replaceAll('-', '')
  const admin = new (require('pg').Pool)({
    connectionString: testDatabase()
  })
  await admin.query('create schema ' + schema)
  process.env.PGOPTIONS = '-c search_path=' + schema
  const { pool, migrate } = require('../dist/db')
  const { createApi } = require('../dist/api')
  const logs = []
  t.mock.method(console, 'info', (line) => logs.push(JSON.parse(line)))
  const prefix = randomUUID()
  const server = createApi(async (code) => prefix + code)
  t.after(async () => {
    server.close()
    await pool.end()
    await admin.query('drop schema ' + schema + ' cascade')
    await admin.end()
  })
  await migrate()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  async function call(
    token,
    path,
    method = 'GET',
    body = {},
    status = 200,
    key = randomUUID(),
    expectedError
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
    assert.equal(result.requestId, key)
    if (status !== 200) {
      assert.equal(result.code, status)
      assert.ok(result.errorCode)
      if (expectedError) assert.equal(result.errorCode, expectedError)
    }
    return result.data
  }
  const auth = async (code) =>
    (await call('', '/sessions', 'POST', { code })).token
  await t.test('并发登录、账号恢复、全端退出与过期清理', async () => {
    const login = () =>
      call('', '/sessions', 'POST', { code: 'same', openid: 'ignored' })
    const [x, y] = await Promise.all([login(), login()])
    assert.equal(x.uid, y.uid)
    assert.notEqual(x.token, y.token)
    assert.equal(x.expiresIn, 604800)
    await call(x.token, '/me', 'PATCH', { name: '小满' })
    const me = await call((await login()).token, '/me')
    assert.equal(me.name, '小满')
    assert.ok(Number.isFinite(me.serverTime))
    assert.ok(!JSON.stringify(me).includes(prefix))
    await call(y.token, '/sessions', 'DELETE')
    await call(x.token, '/me', 'GET', {}, 401)
    await call('', '/sessions', 'POST', { code: 'x'.repeat(4100) }, 413)
    const dead = await login()
    await pool.query(
      "update sessions set expires=now()-interval '1 minute' where uid=$1",
      [dead.uid]
    )
    await require('../dist/db').cleanupSessions()
    assert.equal(
      (await pool.query('select 1 from sessions where uid=$1', [dead.uid]))
        .rowCount,
      0
    )
  })
  await t.test('微信上游错误、限频及敏感字段隔离', async (t) => {
    const { wechat, loginLimiter } = require('../dist/auth')
    const saved = { ...process.env }
    t.after(() => {
      process.env = saved
    })
    delete process.env.WX_SECRET
    await assert.rejects(wechat('fixture'), { errorCode: 'WX_CONFIG' })
    process.env.WX_APP_ID = 'wx0000000000000000'
    process.env.WX_SECRET = 'only-fixture'
    let data
    t.mock.method(global, 'fetch', async () => {
      if (data instanceof Error) throw data
      return Response.json(data)
    })
    for (const [errcode, errorCode] of [
      [40029, 'WX_CODE_INVALID'],
      [40163, 'WX_CODE_USED'],
      [40226, 'WX_BLOCKED'],
      [45011, 'LOGIN_LIMIT'],
      [-1, 'WX_UNAVAILABLE'],
      [0, 'WX_RESPONSE']
    ]) {
      data = { errcode }
      await assert.rejects(wechat('fixture'), { errorCode })
    }
    data = new DOMException('timeout', 'TimeoutError')
    await assert.rejects(wechat('fixture'), { errorCode: 'WX_TIMEOUT' })
    data = { openid: 'sample', session_key: 'private' }
    assert.equal(await wechat('fixture'), 'sample')
    const limit = loginLimiter()
    for (let i = 0; i < 30; i++) limit('test')
    assert.throws(() => limit('test'), { errorCode: 'LOGIN_LIMIT' })
  })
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
  await call(a, '/families', 'POST', { name: '重复' }, 409)
  const owner = await auth('owner')
  const other = await call(owner, '/families', 'POST', { name: '乙' })
  const inviteKey = randomUUID()
  const invite = await call(a, f + '/invites', 'POST', {}, 200, inviteKey)
  await call(a, f + '/invites', 'POST', {}, 409, inviteKey, 'INVITE_CREATED')
  const guest = await auth('guest')
  const inspect = (token, apply = false) =>
    call(guest, '/join-requests', 'POST', { token, apply })
  assert.equal((await inspect(invite.token)).canApply, true)
  await inspect(invite.token, true)
  const [first] = (await call(a, f + '/members')).pending
  await call(a, f + '/join-requests/' + first.id, 'PATCH', {}, 422)
  await call(a, f + '/join-requests/' + first.id, 'PATCH', { approve: false })
  assert.equal((await inspect(invite.token, true)).state, 'rejected')
  const revoked = await call(a, f + '/invites', 'POST')
  await inspect(revoked.token, true)
  await call(a, f + '/invites/' + revoked.id, 'DELETE')
  await call(
    guest,
    '/join-requests',
    'POST',
    { token: revoked.token },
    404,
    undefined,
    'INVITE_REVOKED'
  )
  const profile = await call(guest, '/me')
  assert.equal(profile.hasPending, false)
  assert.deepEqual(profile.applications.map((x) => x.state).sort(), [
    'rejected',
    'revoked'
  ])
  assert.deepEqual((await call(b, '/me')).applications, [])
  await call(guest, f + '/dishes', 'GET', {}, 403, undefined, 'NOT_MEMBER')
  await call(
    guest,
    f + '/join-requests/' + first.id,
    'PATCH',
    { approve: true },
    403
  )
  await call(guest, '/sessions', 'DELETE')
  const otherBase = '/families/' + other.id
  const second = await call(owner, otherBase + '/invites', 'POST')
  const applyOther = (token, status = 200) =>
    call(
      token,
      '/join-requests',
      'POST',
      { token: second.token, apply: true },
      status
    )
  await applyOther(b)
  const [stale] = (await call(owner, otherBase + '/members')).pending
  const apply = () =>
    call(b, '/join-requests', 'POST', { token: invite.token, apply: true })
  const duplicate = await Promise.all([apply(), apply()])
  assert.equal(duplicate.filter((r) => r.alreadyPending).length, 1)
  assert.equal((await call(b, '/me')).hasPending, true)
  assert.equal((await call(b, '/me')).applications.length, 2)
  await call(b, f, 'GET', {}, 403)
  const pending = (await call(a, f + '/members')).pending
  assert.equal(pending.length, 1)
  assert.ok(duplicate.every((r) => r.id === pending[0].id))
  await call(a, f + '/join-requests/' + pending[0].id, 'PATCH', {
    approve: true
  })
  await call(
    a,
    f + '/join-requests/' + pending[0].id,
    'PATCH',
    { approve: true },
    409,
    undefined,
    'APPLICATION_CLOSED'
  )
  const joined = await call(b, '/me')
  assert.ok(Math.abs(joined.serverTime - Date.now()) < 10000)
  assert.equal(joined.hasPending, false)
  assert.equal(joined.homes[0].canInvite, false)
  assert.equal(joined.homes[0].hasOtherMembers, true)
  assert.equal(joined.homes[0].hasDishes, false)
  assert.equal(
    joined.applications.find((x) => x.familyId === home.id).state,
    'approved'
  )
  assert.equal((await call(b, f)).role, 'member')
  assert.equal((await call(owner, '/families/' + other.id)).role, 'admin')
  await applyOther(b, 409)
  await call(b, '/families', 'POST', { name: '重复' }, 409)
  assert.equal((await apply()).joined, true)
  assert.deepEqual((await call(owner, otherBase + '/members')).pending, [])
  await call(
    owner,
    otherBase + '/join-requests/' + stale.id,
    'PATCH',
    { approve: true },
    409
  )
  const racer = await auth('racer')
  await applyOther(racer)
  const [request] = (await call(owner, otherBase + '/members')).pending
  const raceResults = await Promise.all(
    ['甲', '乙'].map((name) =>
      fetch('http://127.0.0.1:' + server.address().port + '/v1/families', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + racer },
        body: JSON.stringify({ name })
      }).then((r) => r.status)
    )
  )
  assert.deepEqual(raceResults.sort(), [200, 409])
  assert.equal((await call(racer, '/me')).homes.length, 1)
  await call(
    owner,
    otherBase + '/join-requests/' + request.id,
    'PATCH',
    { approve: true },
    409
  )
  await call(b, f + '/invites', 'POST', {}, 403)
  const expired = await call(a, f + '/invites', 'POST')
  const late = await auth('late')
  await call(late, '/join-requests', 'POST', {
    token: expired.token,
    apply: true
  })
  const [lateRecord] = (await call(late, '/me')).applications
  await pool.query(
    "update invitations set expires=now()-interval '1 hour' where id=$1",
    [expired.id]
  )
  await call(
    b,
    '/join-requests',
    'POST',
    { token: expired.token },
    404,
    undefined,
    'INVITE_EXPIRED'
  )
  assert.equal((await call(late, '/me')).applications[0].state, 'expired')
  await call(
    a,
    f + '/join-requests/' + lateRecord.id,
    'PATCH',
    { approve: true },
    409,
    undefined,
    'APPLICATION_CLOSED'
  )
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
    owner,
    '/families/' + other.id + '/dishes',
    'POST',
    { ...dish, asset: null, wishId: wish.id },
    409
  )
  assert.equal(
    (await call(owner, '/families/' + other.id + '/dishes')).length,
    0
  )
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
  await call(
    owner,
    '/families/' + other.id + '/assets/' + asset,
    'GET',
    {},
    404
  )
  await call(owner, '/families/' + other.id + '/dishes', 'POST', dish, 404)
  await call(a, f + '/dishes/' + meat.id, 'PATCH', {
    ...dish,
    version: 1,
    live: false
  })
  assert.equal((await call(b, f + '/dishes')).length, 0)
  await call(b, f + '/assets/' + asset, 'GET', {}, 404)
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'chef' })
  const revKey = randomUUID()
  const rev = await call(b, f + '/invites', 'POST', {}, 200, revKey)
  const day = require('../mini/domain/meal').day()
  const view = (token, slot = 2) =>
    call(token, f + '/meals/' + day + '/' + slot)
  const root = f + '/meals/' + (await view(a)).id
  const order = root + '/orders/me',
    cart = { ids: [meat.id], orderVersion: 0, note: '少糖' }
  await call(b, order, 'PUT', cart, 422)
  await call(a, f + '/dishes/' + meat.id, 'PATCH', { ...dish, version: 2 })
  const secondDish = await call(a, f + '/dishes', 'POST', {
    ...dish,
    name: '白菜',
    asset: null
  })
  const req = randomUUID()
  await Promise.all([
    call(a, order, 'PUT', { ...cart, ids: [meat.id, secondDish.id] }),
    call(b, order, 'PUT', cart, 200, req)
  ])
  await call(b, order, 'PUT', cart, 200, req)
  const sameNames = (await view(a)).orders
  assert.equal(sameNames.length, 2)
  assert.equal(sameNames[0].name, sameNames[1].name)
  assert.notEqual(sameNames[0].uid, sameNames[1].uid)
  await call(
    b,
    order,
    'PUT',
    { ...cart, note: '变更' },
    409,
    req,
    'REQUEST_MISMATCH'
  )
  await call(b, order, 'PUT', { ...cart, orderVersion: 1, note: '更新' })
  await call(b, order, 'PUT', cart, 200, req)
  await call(b, order, 'PUT', cart, 409, undefined, 'ORDER_CHANGED')
  await call(
    b,
    order,
    'PUT',
    { ...cart, orderVersion: 2, ids: [randomUUID()] },
    422,
    undefined,
    'DISH_UNAVAILABLE'
  )
  assert.equal((await view(b)).orders.find((o) => o.uid === uid).note, '更新')
  await call(
    owner,
    otherBase + '/meals/' + (await view(a)).id + '/orders/me',
    'PUT',
    cart,
    404
  )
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
  await call(b, order, 'DELETE', { orderVersion: 2 })
  assert.equal((await view(a)).orders.length, 1)
  await call(
    a,
    root + '/confirm',
    'POST',
    { ids: cart.ids, mealVersion: before.version },
    409
  )
  await call(b, order, 'PUT', { ...cart, orderVersion: 3 })
  const version = (await view(a)).version
  const confirm = (who) =>
    call(who, root + '/confirm', 'POST', {
      ids: who === a ? cart.ids : [secondDish.id],
      mealVersion: version
    })
  const race = await Promise.allSettled([confirm(a), confirm(b)])
  assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1)
  assert.match(race.find((x) => x.status === 'rejected').reason.message, /409/)
  const winner = race[0].status === 'fulfilled' ? '红烧肉' : '白菜'
  assert.deepEqual(
    (await view(a)).final.map((x) => x.name),
    [winner]
  )
  await call(b, order, 'PUT', cart, 409, undefined, 'MEAL_CLOSED')
  await call(a, root + '/ready', 'POST')
  const readyVersion = (await view(b)).version
  await call(a, f + '/dishes/' + meat.id, 'PATCH', {
    ...dish,
    name: '换了名字',
    version: 3
  })
  assert.equal((await view(a)).final[0].name, winner)
  assert.ok((await view(b)).version > readyVersion)
  assert.equal((await view(a)).status, 'READY')
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'member' })
  assert.equal((await view(b)).orders.length, 1)
  await call(b, f + '/invites', 'POST', {}, 403, revKey, 'ROLE_FORBIDDEN')
  await call(b, f + '/invites', 'POST', {}, 403, undefined, 'ROLE_FORBIDDEN')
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
    showToast: ({ title }) => {
      app.toast = title
    },
    showModal: ({ success }) => success({ confirm: true }),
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
  assert.equal(page.data.final[0].name, winner)
  const client = require('../mini/services/meals')
  const change = (who, op, mealVersion, status = 200) =>
    call(who, root + '/' + op, 'POST', { mealVersion }, status)
  const v = (await view(a)).version
  await change(b, 'reopen', v, 403)
  await change(b, 'next', v, 403)
  await change(a, 'reopen', v)
  const open = await view(a)
  assert.equal(open.status, 'OPEN')
  const original = open.orders.find((o) => o.uid === uid).items[0]
  assert.equal(original.name, '红烧肉')
  assert.equal(original.currentName, '换了名字')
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
  assert.equal((await view(a)).final[0].name, original.currentName)
  await change(a, 'reopen', (await view(a)).version)
  await reconfirm()
  await call(a, root + '/ready', 'POST')
  const previous = (await view(a)).version
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'chef' })
  await change(a, 'next', previous, 409)
  const latest = (await view(a)).version
  assert.ok(latest > previous)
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
  await call(b, order, 'PUT', cart, 409, undefined, 'ROUND_CHANGED')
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
  await client.sync(page)
  assert.equal(page.data.mine, true)
  await client.handle(page, 'cancel')
  assert.equal(page.data.mine, false)
  assert.equal(page.data.orderVersion, 2)
  const extra = await call(a, f + '/dishes', 'POST', {
    ...dish,
    name: '鸡蛋',
    asset: null
  })
  await client.sync(page)
  assert.ok(page.data.menu.some((d) => d.id === extra.id))
  await client.handle(page, 'pick', meat.id)
  await client.handle(page, 'pick', extra.id)
  page.input({
    currentTarget: { dataset: { k: 'note' } },
    detail: { value: ' 少盐 ' }
  })
  const table = online(1)
  table.query = {}
  table.setData = (patch) => Object.assign(table.data, patch)
  await table.load()
  assert.deepEqual(app.drafts[page.key].cart, [meat.id, extra.id])
  await call(a, f + '/dishes/' + extra.id, 'PATCH', {
    ...dish,
    asset: null,
    live: false,
    version: extra.version
  })
  page.data.modal = 'cart'
  app.redirect = ''
  await client.handle(page, 'submit')
  assert.equal(app.redirect, '')
  assert.equal(page.data.modal, '')
  assert.deepEqual(page.data.cart, [meat.id])
  assert.equal(page.data.note, ' 少盐 ')
  assert.equal((await view(a, 0)).orders.length, 0)
  await client.handle(page, 'submit')
  assert.equal((await view(a, 0)).orders[0].note, '少盐')
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'remove' })
  assert.equal((await view(a, 0)).orders.length, 0)
  await assert.rejects(() => client.sync(page), /家庭权限/)
  await call(b, order, 'PUT', cart, 403, req, 'NOT_MEMBER')
  await call(b, f + '/assets/' + asset, 'GET', {}, 403)
  await call(b, '/families', 'POST', { name: '新家' })
  await call(b, f + '/meals/' + day + '/2', 'GET', {}, 403)
  const past = (
    await pool.query(
      "insert into meals(family_id,meal_date,slot) values($1,(now() at time zone 'Asia/Shanghai')::date-1,0) returning id",
      [home.id]
    )
  ).rows[0]
  await call(
    a,
    f + '/meals/' + past.id + '/orders/me',
    'PUT',
    cart,
    409,
    undefined,
    'DATE_CHANGED'
  )
  await call(b, '/sessions', 'DELETE')
  await call(b, '/me', 'GET', {}, 401, undefined, 'AUTH_REQUIRED')
  const hash = require('../dist/db').hash
  await t.test('T03 先转让再退出，加入另一家后不再具有原厨师权限', async () => {
    const cook = await auth('transfer-cook')
    const successor = await auth('successor')
    const base =
      '/families/' +
      (await call(cook, '/families', 'POST', { name: '旧家' })).id
    const cookId = (await call(cook, '/me')).uid
    const nextId = (await call(successor, '/me')).uid
    const link = await call(cook, base + '/invites', 'POST')
    const join = await call(successor, '/join-requests', 'POST', {
      token: link.token,
      apply: true
    })
    await call(cook, base + '/join-requests/' + join.id, 'PATCH', {
      approve: true
    })
    const leave = (status) =>
      call(
        cook,
        base + '/members/' + cookId,
        'PATCH',
        { role: 'remove' },
        status
      )
    await leave(409)
    await applyOther(cook, 409)
    await call(cook, base + '/members/' + nextId, 'PATCH', {
      role: 'admin'
    })
    assert.equal((await call(successor, base)).role, 'admin')
    assert.equal((await call(cook, base)).role, 'chef')
    await leave(200)
    await call(cook, base + '/dishes', 'GET', {}, 403, undefined, 'NOT_MEMBER')
    await call(
      cook,
      '/join-requests',
      'POST',
      { token: link.token },
      404,
      undefined,
      'INVITE_REVOKED'
    )
    const newRequest = await applyOther(cook)
    await call(owner, otherBase + '/join-requests/' + newRequest.id, 'PATCH', {
      approve: true
    })
    assert.equal((await call(cook, otherBase)).role, 'member')
    await call(
      cook,
      otherBase + '/dishes',
      'POST',
      { name: '汤', c: 3, live: true },
      403
    )
  })
  await pool.query(
    "update sessions set expires=now()-interval '1 second' where hash=$1",
    [hash(late)]
  )
  await call(late, '/me', 'GET', {}, 401, undefined, 'AUTH_REQUIRED')
  await t.test(
    '预览菜单导入后可通过家庭接口逐张读回原图，重复导入不复制',
    async () => {
      const { transaction } = require('../dist/db')
      const { importMenu } = require('../tools/import-menu')
      const { gallery } = require('../mini/services/samples')
      const cook = await auth('photo-gallery')
      const name = '菜图验收'
      const { id } = await call(cook, '/families', 'POST', { name })
      const base = '/families/' + id
      const run = () => transaction((c) => importMenu(c, name))
      assert.equal((await run()).created, gallery.length)
      assert.equal((await run()).skipped, gallery.length)
      const menu = await call(cook, base + '/dishes')
      assert.equal(menu.length, gallery.length)
      for (const sample of gallery) {
        const { asset } = menu.find((d) => d.name === sample.name)
        const { image } = await call(cook, base + '/assets/' + asset)
        assert.ok(
          image ===
            'data:image/jpeg;base64,' +
              require('node:fs').readFileSync('mini' + sample.img, 'base64'),
          sample.name
        )
      }
    }
  )
  const trace = logs.filter((x) => x.requestIdHash === hash(req))
  assert.ok(trace.some((x) => x.event === 'start'))
  assert.ok(trace.some((x) => x.outcome === 'committed' && x.ms >= 0))
  assert.ok(trace.some((x) => x.outcome === 'replay'))
  assert.ok(trace.some((x) => x.errorCode === 'REQUEST_MISMATCH'))
  for (const secret of [a, b, invite.token, '多放葱', '少糖'])
    assert.ok(!JSON.stringify(logs).includes(secret))
})
