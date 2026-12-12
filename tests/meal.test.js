const test = require('node:test')
const assert = require('node:assert/strict')
const {
  day,
  aggregate,
  toggle,
  replaceOrder,
  canAdvance
} = require('../mini/domain/meal')
test('同名家人和重复提交', () => {
  const o = { uid: 'a', name: '家人', items: [{ id: 1 }] }
  const orders = replaceOrder([o, { ...o, uid: 'b' }], o)
  assert.equal(orders.length, 2)
  assert.equal(aggregate({ orders, status: 0 })[0].names.length, 2)
})
test('北京时间跨日与独立草稿', () => {
  assert.equal(day(new Date('2026-01-01T16:00Z')), '2026-01-02')
  const a = [1]
  assert.deepEqual(toggle(a, 1), [])
  assert.deepEqual(a, [1])
  assert.ok(canAdvance(0, 1) && canAdvance(1, 2) && !canAdvance(2, 1))
})

test('北京时间午夜，明天的预约变为今天，跨年后不跳到后天', () => {
  const { calendar } = require('../mini/domain/meal')
  const before = calendar(null, new Date('2026-12-31T15:59:59Z'))
  const after = calendar(before.tomorrow, new Date('2026-12-31T16:00:00Z'))
  assert.equal(before.tomorrow, '2027-01-01')
  assert.equal(after.future, false)
  assert.equal(after.date, before.tomorrow)
})
