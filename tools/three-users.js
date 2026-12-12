const assert = require('node:assert/strict'),
  { randomUUID } = require('node:crypto')
;(async () => {
  assert.ok(
    process.env.TEST_DB === '1' && process.env.DATABASE_URL,
    '需要独立测试库和 TEST_DB=1'
  )
  const schema = 'test_' + randomUUID().replaceAll('-', '')
  const db = new (require('pg').Pool)({
    connectionString: process.env.DATABASE_URL
  })
  await db.query('create schema ' + schema)
  process.env.PGOPTIONS = '-c search_path=' + schema
  const { pool, migrate } = require('../dist/db')
  const server = require('../dist/api').createApi(async (code) => code)
  try {
    await migrate()
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    const url = 'http://127.0.0.1:' + server.address().port + '/v1'
    async function call(user, path, method = 'GET', data = {}, status = 200) {
      const r = await fetch(url + path, {
        method,
        headers: { Authorization: 'Bearer ' + user },
        body: method === 'GET' ? undefined : JSON.stringify(data)
      })
      const json = await r.json()
      assert.equal(r.status, status, path + ' ' + json.message)
      return json.data
    }
    const [chef, a, b] = await Promise.all(
      ['大厨', '小满', '阿禾'].map(
        async (name) =>
          (await call('', '/sessions', 'POST', { code: name, name })).token
      )
    )
    const home = await call(chef, '/families', 'POST', { name: '三人测试' }),
      base = '/families/' + home.id
    const { token } = await call(chef, base + '/invites', 'POST')
    for (const u of [a, b]) {
      await call(u, '/join-requests', 'POST', { token, apply: true })
      const j = (await call(chef, base + '/members')).pending[0]
      await call(chef, base + '/join-requests/' + j.id, 'PATCH', {
        approve: true
      })
      assert.equal((await call(u, base)).role, 'member')
    }
    const dish = await call(chef, base + '/dishes', 'POST', {
      name: '红烧肉',
      live: true,
      c: 1
    })
    const menu = await call(a, base + '/dishes')
    assert.equal(menu[0].id, dish.id)
    const app = {},
      storage = { active: home.id, session: chef }
    global.getApp = () => app
    global.wx = {
      getStorageSync: (k) => storage[k],
      showToast: () => {},
      request: async (o) => {
        const r = await fetch(
          'http://127.0.0.1:' + server.address().port + o.url,
          { headers: o.header, method: o.method }
        )
        o.success({ statusCode: r.status, data: await r.json() })
      }
    }
    const p = require('../mini/pages/online')(1)
    p.query = {}
    p.setData = (patch) => Object.assign(p.data, patch)
    await p.load()
    const root = base + '/meals/' + p.data.mealId,
      order = root + '/orders/me'
    const view = (u) =>
      call(u, base + '/meals/' + require('../mini/domain/meal').day() + '/2')
    p.onShow()
    try {
      await Promise.all(
        [a, b].map((u, i) =>
          call(u, order, 'PUT', {
            orderVersion: 0,
            ids: [dish.id],
            note: i ? '少糖' : '少盐'
          })
        )
      )
      const start = Date.now()
      while (p.data.orders.length !== 2 && Date.now() - start < 10500)
        await new Promise((r) => setTimeout(r, 80))
      console.log('poll ms', Date.now() - start)
      assert.equal(p.data.list.length, 1)
      assert.equal(p.data.list[0].names.length, 2)
      assert.deepEqual(
        p.data.notes.map((x) => x.note).sort(),
        ['少糖', '少盐'].sort()
      )
    } finally {
      p.onHide()
    }
    assert.deepEqual(
      (await view(a)).orders.map((x) => x.note),
      ['少盐']
    )
    assert.deepEqual(
      (await view(b)).orders.map((x) => x.note),
      ['少糖']
    )
    const confirm = { mealVersion: p.data.version, ids: [dish.id] }
    await call(a, root + '/confirm', 'POST', confirm, 403)
    await call(chef, root + '/confirm', 'POST', confirm)
    await call(b, order, 'PUT', { orderVersion: 1, ids: [dish.id] }, 409)
    await call(b, root + '/ready', 'POST', {}, 403)
    await call(chef, root + '/ready', 'POST')
    for (const u of [chef, a, b]) {
      const v = await view(u)
      assert.equal(v.status, 'READY')
      assert.equal(v.final[0].name, '红烧肉')
    }
    const stats = (
      await pool.query(
        "select (select count(*) from orders) as orders,(select count(*) from meal_dishes) as final,(select count(*) from meals where status='READY') as ready"
      )
    ).rows[0]
    assert.deepEqual(stats, { orders: '2', final: '1', ready: '1' })
    console.log('3 identities PASS', stats)
  } finally {
    server.close()
    await pool.end()
    await db.query('drop schema ' + schema + ' cascade')
    await db.end()
  }
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
