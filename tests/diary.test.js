const test = require('node:test')
const assert = require('node:assert/strict')
const { calendarView, ranges, payload } = require('../mini/domain/diary')
const { save } = require('../mini/services/diary')
const date = '2026-01-01',
  slot = 0
test('跨年七天、删除版号和单餐去重', () => {
  assert.deepEqual(ranges(date, date), [
    [date, date],
    ['2025-12-26', '2025-12-31']
  ])
  const view = calendarView(
    [
      { date, slot, deleted: true, version: 3 },
      { date: '2025-12-31', slot, foods: ['饭', '饭'] }
    ],
    date,
    date
  )
  assert.equal(view.total, 1)
  assert.equal(view.rows[0].version, 3)
  assert.equal(view.frequent[0].count, 1)
  assert.ok(view.cells.at(-1).disabled)
  assert.deepEqual(
    payload({ foods: ['饭'], extra: '饭、 汤', feeling: '', version: 3 }).foods,
    ['饭', '汤']
  )
  assert.throws(() => payload({ foods: [], extra: '', feeling: '' }))
})
test('超时重查后原号重试，改内容换号，冲突不覆盖', async () => {
  const editor = { date, slot }
  const ids = []
  let entries = []
  global.wx = {
    getStorageSync: () => 'session',
    request(o) {
      assert.match(o.url, /^\/v1\/me\/diary\//)
      if (o.method === 'GET')
        return o.success({
          statusCode: 200,
          data: { data: { today: date, entries } }
        })
      ids.push(o.header['X-Request-Id'])
      o.fail()
    }
  }
  const body = { foods: ['汤'], feeling: '', version: 0 }
  assert.ok((await save(editor, body, false)).unchanged)
  assert.ok((await save(editor, body, false)).unchanged)
  assert.equal(ids[0], ids[1])
  await save(editor, { ...body, foods: ['饭'] }, false)
  assert.notEqual(ids[1], ids[2])
  entries = [{ date, slot, version: 2, deleted: true }]
  assert.ok((await save(editor, body, false)).conflict.deleted)
  assert.equal(ids.length, 3)
})

test('联网页面无家庭长辈模式，双击只保存一次，删除后重录，冲突保留输入', async () => {
  let p,
    entry,
    writes = 0,
    conflict = false
  global.Page = (page) => {
    p = page
  }
  require('../mini/pages/diary')
  p.setData = (patch) => Object.assign(p.data, patch)
  global.wx = {
    getStorageSync: (k) => (k === 'session' ? 'session' : k === 'elder:u'),
    pageScrollTo() {},
    showModal: (o) => o.success({ confirm: true }),
    request(o) {
      const ok = (data) => o.success({ statusCode: 200, data: { data } })
      if (o.url === '/v1/me')
        return ok({ uid: 'u', homes: [], serverTime: Date.parse(date) })
      if (o.method === 'GET')
        return ok({
          today: date,
          entries: entry && o.url.endsWith(date) ? [entry] : []
        })
      writes++
      assert.equal(o.url, '/v1/me/diary/' + date + '/0')
      assert.equal(o.data.version, entry?.version || 0)
      if (conflict) {
        entry = { ...entry, version: 4, foods: ['面'] }
        return o.success({
          statusCode: 409,
          data: { errorCode: 'DIARY_CONFLICT' }
        })
      }
      const removed = o.method === 'DELETE'
      entry = {
        date,
        slot,
        ...(removed ? { deleted: true } : o.data),
        version: o.data.version + 1,
        updatedAt: Date.now()
      }
      ok({ date, slot, version: entry.version, deleted: removed })
    }
  }
  p.onLoad()
  await p.refresh()
  assert.ok(p.data.elder)
  p.edit(0)
  p.data.form.extra = '米饭'
  await Promise.all([p.write(false), p.write(false)])
  assert.equal(writes, 1)
  assert.equal(p.data.total, 1)
  p.edit(0)
  await p.write(true)
  assert.equal(p.data.total, 0)
  p.edit(0)
  p.data.form.extra = '粥'
  await p.write(false)
  assert.equal(entry.version, 3)
  p.edit(0)
  p.data.form.extra = '鸡蛋'
  conflict = true
  await p.write(false)
  assert.equal(p.data.form.extra, '鸡蛋')
  assert.equal(p.data.conflict.text, '面')
  p.onUnload()
})
