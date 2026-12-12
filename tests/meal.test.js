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
