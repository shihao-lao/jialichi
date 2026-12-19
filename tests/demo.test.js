const test = require('node:test')
const assert = require('node:assert/strict')
const demo = require('../mini/pages/demo')

test('演示版确认时冻结实际菜名，之后改名不影响最终菜单及历史', () => {
  const p = demo()
  global.wx = {
    getStorageSync: () => ({
      active: 0,
      homes: [
        {
          ...require('../mini/services/local').family('测试家庭'),
          samplesInstalled: true
        }
      ]
    }),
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

test('小程序与网页初次启动共用九张菜图，旧缓存升级保留自选照片和订单', () => {
  const fs = require('node:fs')
  const { family, load } = require('../mini/services/local')
  const { dishes } = require('../mini/services/samples')
  let db
  global.wx = {
    getStorageSync: () => db,
    setStorageSync: (_, value) => {
      db = value
    }
  }
  const p = demo()
  p.setData = (patch) => Object.assign(p.data, patch)
  p.onLoad()
  assert.equal(p.data.list.length, 4)
  assert.equal(p.data.menu.length, 9)
  assert.deepEqual(
    p.data.menu.map((d) => d.img),
    dishes.map((d) => d.img)
  )
  for (const d of [...p.data.menu, ...p.data.list]) {
    assert.match(d.img, /^\/assets\/dishes\/[0-8]\.jpg$/)
    assert.equal(fs.readFileSync('mini' + d.img).readUInt16BE(0), 0xffd8)
  }
  const home = family('已有菜单')
  home.dishes = [
    { id: 1, name: '私房菜', img: 'saved.jpg' },
    { ...dishes[1], img: '/sample/1' },
    { ...dishes[3], img: 'mine.jpg' }
  ]
  home.dishes.push({ id: 42, name: '清蒸鲈鱼', img: '' })
  home.meals.yesterday = { orders: [] }
  db = { active: 0, homes: [home] }
  load(p.data.people)
  assert.equal(home.dishes.length, 11)
  assert.equal(new Set(home.dishes.map((d) => d.id)).size, 11)
  assert.deepEqual(Object.keys(home.meals), ['yesterday'])
  assert.equal(home.dishes[1].img, dishes[1].img)
  assert.equal(home.dishes[2].img, 'mine.jpg')
  assert.equal(home.dishes[3].img, '/assets/dishes/10.jpg')
  home.dishes[1].img = ''
  load(p.data.people)
  assert.equal(home.dishes[1].img, '')
})
