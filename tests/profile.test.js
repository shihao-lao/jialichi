const { test } = require('node:test')
const assert = require('node:assert/strict')
const page = require('../mini/pages/page')
const { execFileSync } = require('node:child_process')

test('我的页面和图标与网页模板一致', () => {
  execFileSync(process.execPath, ['tools/profile/native.js', '--check'])
})

function setup() {
  let storage
  const app = {}
  global.getApp = () => app
  global.wx = {
    getStorageSync: () => structuredClone(storage),
    setStorageSync: (k, value) => {
      storage = structuredClone(value)
    },
    redirectTo: () => {},
    showToast: () => {}
  }
  return (tab) => {
    const p = page(tab)
    p.setData = (patch) => Object.assign(p.data, patch)
    p.onLoad()
    p.onShow()
    p.click = (a, v) => p.tap({ currentTarget: { dataset: { a, v } } })
    return p
  }
}
test('跨页保留日期、餐次和主动清空的购物车，原点单不变', () => {
  const open = setup()
  const first = open(1)
  assert.equal(first.data.list.length, 4)
  first.click('tab', 0)
  const menu = open(0)
  assert.equal(menu.data.menuCount, 9)
  menu.click('slot', 0)
  menu.click('date', menu.data.tomorrow)
  menu.click('pick', menu.data.menu[0].id)
  menu.setData({ note: '少糖' })
  menu.click('submit')
  const table = open(1)
  assert.equal(table.data.future, true)
  assert.equal(table.data.slot, 0)
  assert.equal(table.data.note, '少糖')
  assert.equal(table.data.pickedCount, 1)
  table.click('tab', 0)
  const change = open(0)
  change.click('pick', change.data.cart[0])
  change.click('tab', 3)
  const profile = open(3)
  profile.click('tab', 0)
  const back = open(0)
  assert.equal(back.data.pickedCount, 0)
  assert.equal(back.data.orders[0].items.length, 1)
  assert.equal(back.data.dirty, true)
})
test('本机记录和设置按身份分开，跨页保留，记录不写入点单', () => {
  const open = setup()
  const p = open(3)
  const before = structuredClone(p.h.meals)
  p.click('month', 0)
  assert.ok(p.data.monthDays.length >= 28)
  p.click('logDay', p.data.today)
  p.click('logMeal', 2)
  p.click('addFood', '豆腐')
  p.click('saveLog')
  p.click('taste')
  p.setData({ draftAvoid: '香菜' })
  p.click('saveTaste')
  p.click('preferences')
  p.click('defaultSlot', 0)
  p.click('samples', 0)
  p.click('savePreferences')
  assert.equal(p.data.entries[2].text, '豆腐')
  assert.equal(p.data.defaultMeal, 0)
  assert.equal(p.data.showExamples, false)
  assert.equal(
    p.data.entries.some((x) => x.sample),
    false
  )
  p.click('who', 0)
  assert.equal(p.data.display, p.data.people[0])
  assert.equal(p.data.defaultMeal, 2)
  assert.equal(p.data.showExamples, true)
  assert.equal(p.data.tasteSummary, '')
  assert.equal(p.data.entries[2].text, '')
  p.click('who', 2)
  assert.equal(p.data.display, p.data.people[2])
  assert.equal(p.data.defaultMeal, 0)
  assert.equal(p.data.showExamples, false)
  assert.equal(p.data.slot, 0)
  assert.equal(p.data.tasteSummary, '香菜')
  assert.deepEqual(p.h.meals, before)
  const reopened = open(3)
  assert.equal(reopened.data.entries[2].text, '豆腐')
  reopened.click('logMeal', 2)
  reopened.click('clearLog')
  assert.equal(reopened.data.entries[2].text, '')
})

test('修改昵称后，页头和家庭成员一起更新，切换身份不串名', () => {
  const p = setup()(3)
  p.click('profile')
  p.setData({ draftName: '  小橘  ' })
  p.click('saveProfile')
  assert.equal(p.data.display, '小橘')
  assert.equal(p.data.people[2], '小橘')
  p.click('who', 0)
  assert.notEqual(p.data.display, '小橘')
  p.click('who', 2)
  assert.equal(p.data.display, '小橘')
})

test('头像从本地相册预览，取消或拒绝保持原图，保存后按身份隔离并允许恢复默认', () => {
  const open = setup()
  const p = open(3)
  global.wx.requirePrivacyAuthorize = ({ success }) => success()
  global.wx.chooseMedia = ({ success }) =>
    success({ tempFiles: [{ tempFilePath: 'tmp' }] })
  global.wx.compressImage = ({ success }) => success({ tempFilePath: 'small' })
  global.wx.getFileSystemManager = () => ({
    readFile: ({ success }) => success({ data: '/9j/AA==' })
  })
  p.click('profile')
  p.click('avatar')
  assert.equal(p.data.avatar, '')
  const photo = 'data:image/jpeg;base64,/9j/AA=='
  assert.equal(p.data.draftAvatar, photo)
  p.click('saveProfile')
  assert.equal(open(3).data.avatar, photo)
  p.click('who', 0)
  assert.equal(p.data.avatar, '')
  p.click('who', 2)
  p.click('profile')
  global.wx.chooseMedia = ({ fail }) => fail({ errMsg: 'cancel' })
  p.click('avatar')
  assert.equal(p.data.draftAvatar, photo)
  global.wx.requirePrivacyAuthorize = ({ fail }) => fail()
  p.click('avatar')
  assert.match(p.data.avatarError, /授权/)
  p.click('resetAvatar')
  p.click('saveProfile')
  assert.equal(open(3).data.avatar, '')
})
