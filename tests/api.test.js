const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { testDatabase } = require('../tools/test-db')
const skip = process.env.TEST_DB !== '1'
test('PostgreSQL 家庭接口', { skip }, async (t) => {
  // Keep the disposable schema independent from any developer AppID.
  delete process.env.WX_APP_ID
  delete process.env.WX_SECRET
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
  await migrate()
  assert.equal(
    (
      await pool.query(
        "select count(*)::int n from migrations where name='010.sql'"
      )
    ).rows[0].n,
    1
  )
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  await t.test('发布就绪检查要求迁移 011 已登记，头像字段存在', async () => {
    const ready = () =>
      fetch('http://127.0.0.1:' + server.address().port + '/ready')
    assert.equal((await ready()).status, 200)
    await pool.query("delete from migrations where name='011.sql'")
    try {
      assert.equal((await ready()).status, 503)
    } finally {
      await pool.query("insert into migrations(name) values('011.sql')")
    }
    assert.equal((await ready()).status, 200)
  })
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
    assert.ok(
      [].concat(status).includes(r.status),
      path + ' HTTP ' + r.status + ' ' + (result.errorCode || '')
    )
    assert.equal(result.requestId, key)
    if (r.status !== 200) {
      assert.equal(result.code, r.status)
      assert.ok(result.errorCode)
      if (expectedError) assert.equal(result.errorCode, expectedError)
    }
    return result.data
  }
  const auth = async (code) =>
    (await call('', '/sessions', 'POST', { code })).token
  await t.test('账号头像可独立更换和清除，仅当前同家成员可读取', async () => {
    const sharp = require('sharp')
    const avatar = (
      await sharp({
        create: { width: 320, height: 160, channels: 3, background: '#98af31' }
      })
        .png()
        .toBuffer()
    ).toString('base64')
    const user = await auth('portrait-owner')
    const cook = await auth('portrait-cook')
    const other = await auth('portrait-other')
    const id = randomUUID()
    const save = () =>
      call(user, '/me', 'PATCH', { avatar, name: '小禾' }, 200, id)
    const { avatarKey } = await save()
    assert.ok(avatarKey)
    assert.equal((await save()).avatarKey, avatarKey)
    const again = await auth('portrait-owner')
    const profile = await call(again, '/me')
    assert.equal(profile.avatarKey, avatarKey)
    assert.equal(profile.name, '小禾')
    assert.equal(profile.avatar, undefined)
    const photo = await call(again, '/me/avatar')
    const meta = await sharp(
      Buffer.from(photo.image.split(',')[1], 'base64')
    ).metadata()
    assert.deepEqual([meta.format, meta.width, meta.height], ['jpeg', 256, 256])
    await call(user, '/me', 'PATCH', { avatar: '/9j/AAAA', name: '错误' }, 422)
    assert.equal((await call(user, '/me')).name, '小禾')
    await call(user, '/me', 'PATCH', { name: '小米' })
    assert.equal((await call(user, '/me')).avatarKey, avatarKey)
    const base =
      '/families/' +
      (await call(cook, '/families', 'POST', { name: '试用' })).id
    const read = base + '/avatars/' + avatarKey
    await call(cook, read, 'GET', {}, 404)
    const { token } = await call(cook, base + '/invites', 'POST')
    await call(user, '/join-requests', 'POST', { token, apply: true })
    const [wait] = (await call(cook, base + '/members')).pending
    assert.equal(wait.avatarKey, undefined)
    await call(cook, base + '/join-requests/' + wait.id, 'PATCH', {
      approve: true
    })
    const group = await call(cook, base + '/members')
    assert.equal(
      group.members.find((m) => m.uid === profile.uid).avatarKey,
      avatarKey
    )
    assert.deepEqual(await call(cook, read), photo)
    await call(other, read, 'GET', {}, 403)
    await call(cook, base + '/members/' + profile.uid, 'PATCH', {
      role: 'remove'
    })
    await call(cook, read, 'GET', {}, 404)
    assert.deepEqual(await call(user, '/me/avatar'), photo)
    const changed = await call(user, '/me', 'PATCH', { avatar })
    assert.notEqual(changed.avatarKey, avatarKey)
    await call(user, '/me', 'PATCH', { avatar: null })
    await save()
    assert.equal((await call(user, '/me')).avatarKey, null)
    await call(user, '/me/avatar', 'GET', {}, 404)
    const receipt = (
      await pool.query('select result from requests where request_id=$1', [id])
    ).rows[0]
    assert.deepEqual(receipt.result, { ok: true, avatarKey })
  })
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
  const personal = '/me/diary/'
  const prior = personal + '2024-02-29/1'
  const priorRange = personal + '2024-02-29/2024-03-01'
  const privateMeal = { foods: ['合成甲'], feeling: '合成乙', version: 0 }
  await call(b, prior, 'PUT', privateMeal)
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
  await call(b, prior, 'PUT', { ...privateMeal, version: 1 })
  assert.deepEqual((await call(a, priorRange)).entries, [])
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
  assert.equal((await call(b, f + '/wishes'))[0].dishId, null)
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
  const linked = async () =>
    (await call(b, f + '/wishes')).find((x) => x.id === wish.id).dishId
  assert.equal(await linked(), meat.id)
  assert.deepEqual(await call(owner, otherBase + '/wishes'), [])
  await call(owner, f + '/wishes', 'GET', {}, 403)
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
  assert.equal(await linked(), null)
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'chef' })
  await call(
    b,
    f + '/close-empty',
    'POST',
    {},
    403,
    undefined,
    'ROLE_FORBIDDEN'
  )
  await call(
    a,
    f + '/close-empty',
    'POST',
    {},
    409,
    undefined,
    'FAMILY_NOT_EMPTY'
  )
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
  const dinner = personal + day + '/2'
  const daily = personal + day + '/' + day
  assert.deepEqual((await call(b, daily)).entries, [])
  const chosen = [winner, '米饭']
  await call(b, dinner, 'PUT', {
    foods: chosen,
    version: 0,
    feeling: privateMeal.feeling
  })
  assert.deepEqual((await call(a, daily)).entries, [])
  for (const route of [
    '/me',
    f + '/members',
    f + '/wishes',
    f + '/meals/' + day + '/2'
  ]) {
    assert.doesNotMatch(
      JSON.stringify(await call(a, route)),
      /合成甲|合成乙|米饭/
    )
  }
  const readyVersion = (await view(b)).version
  await call(a, f + '/dishes/' + meat.id, 'PATCH', {
    ...dish,
    name: '换了名字',
    version: 3
  })
  assert.equal((await view(a)).final[0].name, winner)
  assert.equal(await linked(), meat.id)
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
  assert.deepEqual((await call(b, daily)).entries[0].foods, chosen)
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
  const sameName = await call(a, f + '/dishes', 'POST', {
    ...dish,
    name: '换了名字'
  })
  assert.notEqual(sameName.id, meat.id)
  assert.equal(await linked(), meat.id)
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'remove' })
  assert.equal((await view(a, 0)).orders.length, 0)
  await assert.rejects(() => client.sync(page), /家庭权限/)
  await call(b, order, 'PUT', cart, 403, req, 'NOT_MEMBER')
  await call(b, f + '/assets/' + asset, 'GET', {}, 403)
  await call(b, prior, 'PUT', { ...privateMeal, version: 2 })
  await call(b, '/families', 'POST', { name: '新家' })
  await call(b, prior, 'PUT', { ...privateMeal, version: 3 })
  assert.deepEqual((await call(b, daily)).entries[0].foods, chosen)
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
  await t.test('008 模拟绑定重复启动和不同 AppID 拦截', async () => {
    const saved = process.env.WX_APP_ID
    try {
      process.env.WX_APP_ID = 'wx0000000000000001'
      await migrate()
      await migrate()
      process.env.WX_APP_ID = 'wx0000000000000002'
      await assert.rejects(migrate(), /different WX_APP_ID/)
    } finally {
      if (saved === undefined) delete process.env.WX_APP_ID
      else process.env.WX_APP_ID = saved
    }
  })
  await t.test(
    'T16 北京跨年午夜前拒绝明日，午夜后可记，昨天仍可补记',
    async () => {
      const { diary } = require('../dist/diary')
      const c = await pool.connect()
      try {
        // Override only this connection's clock inside a rolled-back test schema.
        await c.query('begin')
        await c.query('set local search_path=' + schema + ',pg_catalog')
        await c.query(
          "create function clock_timestamp() returns timestamptz language sql as $$ select current_setting('test.clock')::timestamptz $$"
        )
        await c.query("set local test.clock='2030-12-31 15:59:59+00'")
        const write = (date) =>
          diary({
            c,
            uid,
            path: '/v1' + personal + date + '/2',
            method: 'PUT',
            b: privateMeal
          })
        await assert.rejects(write('2031-01-01'), { status: 422 })
        await c.query("set local test.clock='2030-12-31 16:00:00+00'")
        await write('2031-01-01')
        await write('2030-12-31')
        const { today, entries } = await diary({
          c,
          uid,
          path: '/v1' + personal + '2030-12-31/2031-01-01',
          method: 'GET',
          b: {}
        })
        assert.equal(today, '2031-01-01')
        assert.deepEqual(
          entries.map((e) => e.date),
          ['2030-12-31', '2031-01-01']
        )
      } finally {
        await c.query('rollback')
        c.release()
      }
    }
  )
  await t.test(
    'T14–T18 日记跨账号、校验日期和内容、并发首写、编辑、删除与回执',
    async () => {
      const user = await auth('b')
      const device = await auth('b')
      const record = (await call(user, priorRange)).entries[0]
      assert.equal(record.version, 4)
      assert.equal(record.feeling, privateMeal.feeling)
      assert.deepEqual((await call(a, priorRange)).entries, [])
      await call('', priorRange, 'GET', {}, 401)
      await call(a, priorRange + '?uid=' + uid, 'GET', {}, 422)
      await call(a, prior, 'DELETE', { uid, version: 4 }, 422)
      await call(
        a,
        prior,
        'DELETE',
        { version: 4 },
        409,
        undefined,
        'DIARY_CONFLICT'
      )
      for (const bad of [
        '2024-01-01/2024-02-01',
        '2023-02-29/2023-03-01',
        '2024-03-01/2024-02-29',
        '2024-01-01/9999-12-31',
        '2024-02-30/2024-03-01',
        '2024-1-01/2024-01-02'
      ]) {
        await call(user, personal + bad, 'GET', {}, 422)
      }
      assert.equal(
        (await call(user, personal + '2024-01-01/2024-01-31')).today,
        day
      )
      for (const bad of [
        '9999-12-31/0',
        '0000-01-01/0',
        '2024-02-30/1',
        '2024-02-29/3',
        '2024-02-29/01'
      ]) {
        await call(user, personal + bad, 'PUT', privateMeal, 422)
      }
      const target = personal + '2024-03-01/0'
      for (const bad of [
        { foods: [] },
        { foods: [' '] },
        { foods: '饭' },
        { foods: [1] },
        { foods: ['x'.repeat(33)] },
        { foods: Array(21).fill('x') },
        { feeling: null },
        { feeling: 'x'.repeat(201) },
        { version: '0' },
        { version: -1 },
        { uid },
        { familyId: home.id }
      ]) {
        await call(user, target, 'PUT', { ...privateMeal, ...bad }, 422)
      }
      const save = (who, body, key, status = 200, code = 'DIARY_CONFLICT') =>
        call(who, target, 'PUT', body, status, key, code)
      const first = await Promise.all(
        [user, device].map((who) =>
          save(who, privateMeal, undefined, [200, 409])
        )
      )
      assert.equal(first.filter(Boolean).length, 1)
      const key = randomUUID()
      const edit = { foods: [' 合成甲 ', '白粥', '合成甲'], version: 1 }
      const [x, y] = await Promise.all(
        [user, device].map((who) => save(who, edit, key))
      )
      assert.deepEqual(x, y)
      assert.deepEqual(Object.keys(x).sort(), [
        'date',
        'slot',
        'updatedAt',
        'version'
      ])
      assert.ok(Number.isSafeInteger(x.updatedAt))
      await save(user, privateMeal, key, 409, 'REQUEST_MISMATCH')
      await save(user, edit, undefined, 409)
      const entry = (await call(device, priorRange)).entries[1]
      assert.deepEqual(entry, { ...x, foods: ['合成甲', '白粥'], feeling: '' })
      const changes = await Promise.all([
        save(device, { ...privateMeal, version: 2 }, undefined, [200, 409]),
        call(
          user,
          target,
          'DELETE',
          { version: 2 },
          [200, 409],
          undefined,
          'DIARY_CONFLICT'
        )
      ])
      assert.equal(changes.filter(Boolean).length, 1)
      if (changes[1]) await save(device, { ...privateMeal, version: 3 })
      const version = changes[1] ? 4 : 3
      const deleteKey = randomUUID()
      const remove = () =>
        call(user, target, 'DELETE', { version }, 200, deleteKey)
      const tomb = await remove()
      assert.deepEqual(tomb, {
        date: '2024-03-01',
        slot: 0,
        version: version + 1,
        deleted: true
      })
      assert.deepEqual(await save(device, edit, key), x)
      assert.deepEqual((await call(user, priorRange)).entries[1], tomb)
      await save(user, privateMeal, undefined, 409)
      assert.equal(
        (
          await pool.query(
            "select 1 from diary_entries where uid=$1 and entry_date='2024-03-01' and foods is null and feeling is null and updated_at is null",
            [uid]
          )
        ).rowCount,
        1
      )
      await save(device, { ...privateMeal, version: tomb.version })
      assert.deepEqual(await remove(), tomb)
      assert.equal(
        (await call(user, priorRange)).entries[1].version,
        version + 2
      )
      assert.equal(
        (
          await pool.query(
            "select 1 from requests where result::text ~ '合成甲|合成乙|foods|feeling'"
          )
        ).rowCount,
        0
      )
      assert.doesNotMatch(JSON.stringify(logs), /合成甲|合成乙|白粥/)
    }
  )
  await t.test(
    'T15、T18 开饭后只记录本人勾选的两项和外食，不向其他角色返回',
    async () => {
      const cook = await auth('snapshot-cook')
      const person = await auth('snapshot-person')
      const chef = await auth('snapshot-chef')
      const member = await auth('snapshot-member')
      const base =
        '/families/' +
        (await call(cook, '/families', 'POST', { name: '选餐' })).id
      const { token } = await call(cook, base + '/invites', 'POST')
      for (const who of [person, chef, member]) {
        const { id } = await call(who, '/join-requests', 'POST', {
          token,
          apply: true
        })
        await call(cook, base + '/join-requests/' + id, 'PATCH', {
          approve: true
        })
      }
      await call(
        cook,
        base + '/members/' + (await call(chef, '/me')).uid,
        'PATCH',
        { role: 'chef' }
      )
      const ids = []
      for (const name of ['甲菜', '乙菜', '丙菜'])
        ids.push(
          (
            await call(cook, base + '/dishes', 'POST', {
              name,
              live: true,
              c: 1
            })
          ).id
        )
      const view = (who) => call(who, base + '/meals/' + day + '/2')
      const root = base + '/meals/' + (await view(person)).id
      await call(person, root + '/orders/me', 'PUT', { ids, orderVersion: 0 })
      await call(chef, root + '/confirm', 'POST', {
        ids,
        mealVersion: (await view(chef)).version
      })
      await call(chef, root + '/ready', 'POST', {
        mealVersion: (await view(chef)).version
      })
      assert.deepEqual((await call(person, daily)).entries, [])
      const foods = (await view(person)).final
        .filter((d) => d.id !== ids[1])
        .map((d) => d.name)
      assert.equal(foods.length, 2)
      foods.push('合成外食')
      await call(person, dinner, 'PUT', { ...privateMeal, foods })
      await call(chef, root + '/next', 'POST', {
        mealVersion: (await view(chef)).version
      })
      await call(cook, base + '/dishes/' + ids[0], 'PATCH', {
        name: '改名',
        live: false,
        c: 1,
        version: 1
      })
      for (const who of [cook, chef, member]) {
        assert.deepEqual((await call(who, daily)).entries, [])
        assert.doesNotMatch(JSON.stringify(await view(who)), /合成外食|合成乙/)
      }
      assert.deepEqual((await call(person, daily)).entries[0].foods, foods)
    }
  )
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
  await t.test(
    '家庭限十人，最后一个名额只能批准一次，退出后可补位',
    async () => {
      const admin = await auth('limit-admin')
      const { id } = await call(admin, '/families', 'POST', {
        name: '十人之家'
      })
      const base = '/families/' + id
      const members = () => call(admin, base + '/members')
      const profile = async () => (await call(admin, '/me')).homes[0]
      // One admin, one chef and seven ordinary members.
      await pool.query(
        `with added as (
         insert into users(open_id,name)
         select 'fixture-'||i, '家人'||i from generate_series(1,8) i
         returning id,open_id
       )
       insert into family_members(family_id,uid,role)
       select $1,id,case when open_id='fixture-1' then 'chef' else 'member' end from added`,
        [id]
      )
      assert.equal((await profile()).memberCount, 9)
      assert.equal((await profile()).canInvite, true)
      const { token } = await call(admin, base + '/invites', 'POST')
      const apply = (user, apply = true, status = 200) =>
        call(
          user,
          '/join-requests',
          'POST',
          { token, apply },
          status,
          undefined,
          'FAMILY_FULL'
        )
      const users = await Promise.all([auth('limit-a'), auth('limit-b')])
      const requests = await Promise.all(users.map((user) => apply(user)))
      const approve = (i, status) =>
        call(
          admin,
          base + '/join-requests/' + requests[i].id,
          'PATCH',
          { approve: true },
          status,
          undefined,
          'FAMILY_FULL'
        )
      const results = await Promise.all([
        approve(0, [200, 409]),
        approve(1, [200, 409])
      ])
      assert.equal(results.filter((r) => r?.ok).length, 1)
      const winner = results.findIndex((r) => r?.ok)
      const waiting = 1 - winner
      const full = await members()
      assert.equal(full.memberLimit, 10)
      assert.equal(full.members.length, 10)
      assert.equal(full.canInvite, false)
      assert.equal((await profile()).canInvite, false)
      assert.deepEqual(
        full.pending.map((r) => r.id),
        [requests[waiting].id]
      )
      assert.equal((await apply(users[winner], false)).joined, true)
      assert.equal((await apply(users[waiting])).alreadyPending, true)
      await call(
        admin,
        base + '/invites',
        'POST',
        {},
        409,
        undefined,
        'FAMILY_FULL'
      )
      const outsider = await auth('limit-outsider')
      await apply(outsider, false, 409)
      await apply(outsider, true, 409)
      const outsiderMe = await call(outsider, '/me')
      assert.deepEqual(outsiderMe.applications, [])
      await assert.rejects(
        pool.query(
          "insert into family_members(family_id,uid,role) values($1,$2,'member')",
          [id, outsiderMe.uid]
        ),
        { code: '23514', constraint: 'family_member_limit' }
      )
      const uid = (await call(users[winner], '/me')).uid
      await call(users[winner], base + '/members/' + uid, 'PATCH', {
        role: 'remove'
      })
      assert.equal((await members()).canInvite, true)
      assert.equal((await apply(outsider, false)).canApply, true)
      await approve(waiting, 200)
      assert.equal((await members()).members.length, 10)
      assert.equal((await call(users[waiting], '/me')).homes[0].id, id)
    }
  )
  await t.test(
    'T21 空家关闭、旧邀请及旧请求、审批竞态，保留日记和有数据的家庭',
    async () => {
      const cook = await auth('empty-owner')
      const guest = await auth('empty-guest')
      const create = async () =>
        '/families/' +
        (await call(cook, '/families', 'POST', { name: '空家' })).id
      const base = await create()
      await call(cook, prior, 'PUT', privateMeal)
      await call(cook, base + '/meals/' + day + '/0')
      const link = await call(cook, base + '/invites', 'POST')
      const request = randomUUID()
      const apply = (status, key) =>
        call(
          guest,
          '/join-requests',
          'POST',
          { token: link.token, apply: true },
          status,
          key,
          'INVITE_INVALID'
        )
      await apply(200, request)
      const key = randomUUID()
      const close = (status) =>
        call(cook, base + '/close-empty', 'POST', {}, status, key)
      assert.deepEqual(await close(200), { closed: true })
      assert.equal((await call(guest, '/me')).hasPending, false)
      await apply(404, request)
      await apply(404)
      assert.deepEqual((await call(cook, '/me')).homes, [])
      assert.equal((await call(cook, priorRange)).entries.length, 1)
      const second = await create()
      await close(404)
      assert.equal((await call(cook, second)).role, 'admin')
      const join = await call(guest, '/join-requests', 'POST', {
        token: (await call(cook, second + '/invites', 'POST')).token,
        apply: true
      })
      const race = await Promise.all([
        call(
          cook,
          second + '/join-requests/' + join.id,
          'PATCH',
          { approve: true },
          [200, 404]
        ),
        call(
          cook,
          second + '/close-empty',
          'POST',
          {},
          [200, 409],
          undefined,
          'FAMILY_NOT_EMPTY'
        )
      ])
      assert.equal(race.filter(Boolean).length, 1)
      assert.equal((await call(guest, '/me')).homes.length, race[0] ? 1 : 0)
      if (race[0]) {
        await call(
          guest,
          second + '/members/' + (await call(guest, '/me')).uid,
          'PATCH',
          { role: 'remove' }
        )
        await call(cook, second + '/close-empty', 'POST')
      }
      for (const seed of [
        "insert into assets(family_id,image) values($1,'x')",
        "insert into dishes(family_id,name,c,description,live) values($1,'x',1,'',false)",
        "insert into wishes(family_id,uid,name,note) select family_id,uid,'x','' from family_members where family_id=$1",
        "insert into meals(family_id,meal_date,slot,status) values($1,current_date,1,'READY')",
        'with m as (insert into meals(family_id,meal_date,slot) values($1,current_date,1) returning *) insert into orders(family_id,meal_id,uid,active) select family_id,id,uid,false from m join family_members using(family_id)'
      ]) {
        const id = (
          await pool.query(
            "insert into families(name) values('test') returning id"
          )
        ).rows[0].id
        const u = (
          await pool.query(
            "insert into users(open_id,name) values($1,'test') returning id",
            [randomUUID()]
          )
        ).rows[0].id
        await pool.query(
          "insert into family_members(family_id,uid,role) values($1,$2,'admin')",
          [id, u]
        )
        const session = randomUUID()
        await pool.query(
          "insert into sessions values($1,$2,now()+interval '1 hour')",
          [hash(session), u]
        )
        await pool.query(seed, [id])
        await call(
          session,
          '/families/' + id + '/close-empty',
          'POST',
          {},
          409,
          undefined,
          'FAMILY_NOT_EMPTY'
        )
        assert.equal((await call(session, '/me')).homes.length, 1)
      }
      const target = await call(a, f + '/invites', 'POST')
      const approved = await call(cook, '/join-requests', 'POST', {
        token: target.token,
        apply: true
      })
      await call(a, f + '/join-requests/' + approved.id, 'PATCH', {
        approve: true
      })
      assert.equal((await call(cook, priorRange)).entries.length, 1)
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
