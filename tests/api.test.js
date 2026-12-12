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
  const meat = await call(a, f + '/dishes', 'POST', dish)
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
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'member' })
  await call(b, '/join-requests', 'POST', { token: rev.token }, 404)
  await call(a, f + '/invites/' + invite.id, 'DELETE')
  await call(b, '/join-requests', 'POST', { token: invite.token }, 404)
  await call(a, f + '/members/' + uid, 'PATCH', { role: 'remove' })
  await call(b, f, 'GET', {}, 403)
})
