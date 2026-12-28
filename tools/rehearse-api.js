const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { Pool } = require('pg')
const { testDatabase } = require('./test-db')
const { day } = require('../mini/domain/meal')

const root = process.cwd()
const legacy = process.argv.includes('--legacy-006')
const baseline = legacy
  ? '675bd1a944ff6c596525f50191582ed44b1ce902'
  : '65c062a83d593baf1d1a5bab15917cdc579c6477'
const label = legacy ? '006' : '008'

// Extract only the known server files. Never switch branches or load old .env files.
function buildPrevious(dir) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
  const names = git(
    'ls-tree',
    '--full-tree',
    '-r',
    '--name-only',
    baseline,
    '--',
    'server',
    'tsconfig.json'
  )
  for (const file of names.trim().split(/\r?\n/)) {
    if (
      !/^(server\/(src\/[a-z]+\.ts|migrations\/\d+\.sql)|tsconfig\.json)$/.test(
        file
      )
    )
      throw Error('无法识别的旧版文件 ' + file)
    const dest = path.join(dir, file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, git('show', baseline + ':' + file))
  }
  execFileSync(process.execPath, [require.resolve('typescript/bin/tsc')], {
    cwd: dir,
    stdio: 'inherit'
  })
}

async function exercise(dir, schema, verify) {
  const { pool, migrate } = require(path.join(dir, 'dist/db'))
  const { createApi } = require(path.join(dir, 'dist/api'))
  const server = createApi(async (code) => 'rehearsal-' + code)
  try {
    assert.equal(
      (await pool.query('select current_schema() as name')).rows[0].name,
      schema
    )
    process.chdir(dir)
    await migrate()
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    const base = 'http://127.0.0.1:' + server.address().port + '/v1'
    await verify(async (route, method = 'GET', data = {}) => {
      const response = await fetch(base + route, {
        method,
        headers: {
          authorization: 'Bearer ' + token,
          'x-request-id': randomUUID()
        },
        body: method === 'GET' ? undefined : JSON.stringify(data)
      })
      const result = await response.json()
      assert.equal(response.status, 200, route + ' ' + result.message)
      return result.data
    })
  } finally {
    process.chdir(root)
    server.close()
  }
}

let token = ''
async function run() {
  const admin = new Pool({ connectionString: testDatabase() })
  const schema = 'test_' + randomUUID().replaceAll('-', '')
  fs.mkdirSync('work', { recursive: true })
  const old = fs.mkdtempSync(path.join(root, 'work', 'rollback-'))
  let created = false
  try {
    buildPrevious(old)
    await admin.query('create schema ' + schema)
    created = true
    process.env.PGOPTIONS = '-c search_path=' + schema
    let family, dish, meal, view
    await exercise(old, schema, async (call) => {
      token = (await call('/sessions', 'POST', { code: 'cook' })).token
      family =
        '/families/' +
        (await call('/families', 'POST', { name: '回退演练' })).id
      dish = await call(family + '/dishes', 'POST', {
        name: '番茄汤',
        c: 3,
        live: true
      })
      view = family + '/meals/' + day() + '/2'
      meal = family + '/meals/' + (await call(view)).id
      await call(meal + '/orders/me', 'PUT', {
        ids: [dish.id],
        note: '少盐',
        orderVersion: 0
      })
      console.log(label + ': created order PASS')
    })
    await exercise(root, schema, async (call) => {
      const current = await call(view)
      assert.equal(current.orders[0].note, '少盐')
      assert.equal(current.orderVersion, 1)
      await call(meal + '/confirm', 'POST', {
        ids: [dish.id],
        mealVersion: current.version
      })
      const diary = '/me/diary/2024-03-01/'
      for (const slot of [0, 1])
        await call(diary + slot, 'PUT', { foods: ['sample'], version: 0 })
      await call(diary + '1', 'DELETE', { version: 1 })
      console.log('011: old session, order, confirmation and diary PASS')
    })
    await exercise(old, schema, async (call) => {
      const confirmed = await call(view)
      assert.equal(confirmed.status, 'PREPARING')
      assert.equal(confirmed.final[0].name, '番茄汤')
      await call(meal + '/ready', 'POST')
      console.log(label + ' API on 011 schema: read and ready PASS')
    })
    await exercise(root, schema, async (call) => {
      const meal = await call(view)
      assert.equal(meal.status, 'READY')
      assert.equal(meal.orders.length, 1)
      assert.equal(meal.final.length, 1)
      assert.equal(meal.orders[0].note, '少盐')
      const { entries } = await call('/me/diary/2024-03-01/2024-03-01')
      assert.equal(entries.length, 2)
      assert.deepEqual(entries[0].foods, ['sample'])
      assert.deepEqual(entries[1], {
        date: '2024-03-01',
        slot: 1,
        version: 2,
        deleted: true
      })
      console.log('011: re-upgrade, orders, diary and deletion PASS')
    })
  } finally {
    for (const dir of [old, root]) {
      const loaded = require.cache[path.join(dir, 'dist', 'db.js')]
      if (loaded) await loaded.exports.pool.end()
    }
    try {
      if (created) await admin.query('drop schema ' + schema + ' cascade')
    } finally {
      await admin.end()
      fs.rmSync(old, { recursive: true, force: true })
    }
  }
}
run().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
