const test = require('node:test')
const assert = require('node:assert/strict')
const demo = require('../mini/pages/demo')

test('演示版确认时冻结实际菜名，之后改名不影响最终菜单及历史', () => {
  const p = demo()
  global.wx = {
    getStorageSync: () => null,
    setStorageSync: () => {},
    showToast: () => {}
  }
  p.setData = (patch) => Object.assign(p.data, patch)
  const tap = (a, v) => p.tap({ currentTarget: { dataset: { a, v } } })
  const store = (name, id) => {
    tap('edit', id)
    p.data.form.name = name
    tap('store')
    return p.data.dishes[0].id
  }
  p.onLoad()
  const id = store('豆腐')
  tap('pick', id)
  tap('submit')
  store('煎豆腐', id)
  assert.equal(p.data.list[0].name, '煎豆腐')
  tap('open', 'confirm')
  tap('confirm')
  store('麻婆豆腐', id)
  assert.equal(p.data.final[0].name, '煎豆腐')
  assert.equal(p.data.orders[0].items[0].name, '豆腐')
  tap('done')
  tap('next')
  assert.equal(p.data.history[0].menu, '煎豆腐')
})
