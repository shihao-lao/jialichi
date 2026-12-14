const { test } = require('node:test')
const assert = require('node:assert/strict')
const online = require('../mini/pages/online')
const meals = require('../mini/services/meals')
const { calendar } = require('../mini/domain/meal')
function fixture(tab = 0) {
  const f = {
    profile: {
      uid: 'u',
      name: '小满',
      homes: [{ id: 'f', role: 'member', name: '家' }]
    },
    app: {},
    calls: [],
    paths: [],
    meal: {
      id: 'm',
      version: 1,
      orderVersion: 0,
      orders: [],
      final: [],
      round: 1,
      status: 'OPEN',
      chef: false
    },
    dishes: [{ id: 'd', name: '汤', live: true, c: 3 }]
  }
  global.getApp = () => f.app
  const go = ({ url }) => f.paths.push(url)
  global.wx = {
    getStorageSync: () => 'session',
    removeStorageSync: () => {},
    showToast: () => {},
    redirectTo: go,
    reLaunch: go,
    request(o) {
      f.calls.push(o)
      if (f.respond?.(o)) return
      const data = o.url.endsWith('/me')
        ? f.profile
        : o.url.endsWith('/dishes')
          ? f.dishes
          : o.url.endsWith('/wishes')
            ? []
            : f.meal
      o.success({ statusCode: 200, data: { data: structuredClone(data) } })
    }
  }
  f.page = (index = tab) => {
    const p = online(index)
    p.setData = (patch) => Object.assign(p.data, patch)
    p.click = (a, v) => p.tap({ currentTarget: { dataset: { a, v } } })
    return p
  }
  f.p = f.page()
  return f
}
test('无家庭、邀请申请、重新进入恢复待审，批准后进入点菜', async () => {
  const f = fixture(3)
  f.profile.homes = []
  await f.p.onLoad()
  assert.equal(f.p.data.hasFamily, false)
  f.respond = (o) => {
    if (!o.url.endsWith('/join-requests')) return false
    assert.equal(o.data.token, 'card')
    o.success({
      statusCode: 200,
      data: { data: { name: '家', state: o.data.apply ? 'pending' : 'new' } }
    })
    return true
  }
  const invite = f.page()
  await invite.onLoad({ invite: 'card' })
  assert.equal(invite.data.invite.state, 'new')
  await invite.click('apply')
  assert.equal(invite.data.invite.state, 'pending')
  f.profile.applications = [{ id: 'r', name: '家', state: 'pending' }]
  const back = f.page()
  await back.onLoad()
  assert.equal(back.data.invite.id, 'r')
  f.profile.homes = [{ id: 'f', role: 'member' }]
  await back.refresh()
  assert.deepEqual(f.paths, ['/pages/menu'])
})
test('同名家庭分别申请，刷新仍展示当前邀请的审批结果', async () => {
  const f = fixture(3)
  f.profile.homes = []
  const request = { id: 'r1', name: '家', state: 'pending' }
  f.profile.applications = [request]
  await f.p.onLoad()
  f.profile.applications = [
    { id: 'r2', name: '家', state: 'pending' },
    { ...request, state: 'rejected' }
  ]
  await f.p.refresh()
  assert.equal(f.p.data.invite.id, 'r1')
  assert.equal(f.p.data.invite.state, 'rejected')
})
test('新家庭空菜单、引导关闭、切换家庭清理草稿', async () => {
  const f = fixture()
  f.app.guide = 'f'
  f.profile.homes[0].role = 'admin'
  f.meal.chef = true
  f.dishes = []
  f.respond = (o) => {
    if (!o.url.endsWith('/members')) return false
    o.success({
      statusCode: 200,
      data: { data: { members: [], invites: [], pending: [] } }
    })
    return true
  }
  await f.p.onLoad()
  assert.equal(f.p.data.menuCount, 0)
  assert.equal(f.p.data.guide, true)
  await f.p.click('dismissGuide')
  await f.p.refresh(true)
  assert.equal(f.p.data.guide, false)
  meals.draft(f.p, { note: '旧家庭', cart: [] })
  f.profile.homes[0].id = 'second'
  await f.p.refresh(true)
  assert.equal(f.p.fid, 'second')
  assert.equal(f.p.data.note, '')
  assert.deepEqual(f.app.drafts, {})
})
test('轮询慢时点击仍执行，弹窗保留，明天和新轮草稿隔离', async () => {
  const f = fixture(),
    p = f.p
  await p.onLoad()
  let resume
  f.respond = (o) => {
    resume = () => o.success({ statusCode: 200, data: { data: f.meal } })
    return true
  }
  const sync = p.refresh()
  await Promise.resolve()
  const pick = p.click('pick', 'd')
  await p.refresh()
  f.respond = null
  resume()
  await Promise.all([sync, pick])
  assert.equal(p.data.pickedCount, 1)
  await p.click('open', 'cart')
  p.input({
    currentTarget: { dataset: { k: 'note' } },
    detail: { value: '少盐' }
  })
  await p.refresh()
  assert.equal(p.data.modal, 'cart')
  await p.click('open', '')
  await p.busy
  await p.click('date', calendar().tomorrow)
  assert.equal(p.data.pickedCount, 0)
  await p.click('date', calendar().today)
  assert.equal(p.data.note, '少盐')
  f.meal.id = 'm2'
  f.meal.round = 2
  await p.refresh()
  assert.equal(p.data.pickedCount, 0)
  assert.equal(p.data.note, '')
})
test('提交断网，保留选择，恢复后先查再重试，双击只发一次且复用请求号', async () => {
  const f = fixture(),
    p = f.p
  await p.onLoad()
  await p.click('pick', 'd')
  await p.click('open', 'cart')
  const stamp = p.data.stamp
  f.respond = (o) => {
    o.fail()
    return true
  }
  await p.click('submit')
  assert.equal(p.data.stamp, stamp)
  assert.equal(p.data.pickedCount, 1)
  assert.match(p.data.error, /网络/)
  f.respond = null
  p.network({ isConnected: true })
  await p.busy
  assert.equal(p.data.modal, 'cart')
  await Promise.all([p.click('submit'), p.click('submit')])
  const puts = f.calls.filter((o) => o.method === 'PUT')
  assert.equal(puts.length, 2)
  assert.equal(puts[0].header['X-Request-Id'], puts[1].header['X-Request-Id'])
  assert.deepEqual(f.paths, ['/pages/table'])
})
test('提交成功但响应丢失，查到本人订单后直接进入餐桌', async () => {
  const f = fixture(),
    p = f.p
  await p.onLoad()
  await p.click('pick', 'd')
  f.respond = (o) => {
    if (o.method !== 'PUT') return false
    f.meal.orders = [{ uid: 'u', items: f.dishes, note: '' }]
    f.meal.orderVersion = 1
    o.fail()
    return true
  }
  await p.click('submit')
  assert.deepEqual(f.paths, ['/pages/table'])
  assert.equal(f.calls.filter((o) => o.method === 'PUT').length, 1)
})
test('大厨选择保留，降级刷新，移除才退出', async () => {
  const f = fixture(1),
    p = f.p
  f.meal.chef = true
  f.meal.orders = [{ uid: 'u', items: f.dishes, name: '小满', note: '' }]
  await p.onLoad()
  await p.click('choose', 'd')
  f.meal.version++
  await p.refresh()
  assert.equal(p.data.list[0].selected, false)
  f.meal.chef = false
  await p.refresh()
  assert.equal(p.data.chef, false)
  await p.run(() => {
    throw Object.assign(new Error('无权操作'), { status: 403 })
  })
  await p.busy
  assert.equal(p.fid, 'f')
  f.respond = (o) => {
    o.success({ statusCode: 403, data: { errorCode: 'NOT_MEMBER' } })
    return true
  }
  await p.refresh()
  assert.deepEqual(p.data.orders, [])
  assert.deepEqual(f.paths, ['/pages/family'])
})

test('较晚返回的旧餐次和销毁后的请求不能更新页面', async () => {
  const f = fixture(1),
    p = f.p
  await p.onLoad()
  let resume
  f.respond = (o) => {
    if (!o.url.endsWith('/0')) return false
    resume = () =>
      o.success({ statusCode: 200, data: { data: { ...f.meal, id: 'old' } } })
    return true
  }
  const slow = meals.sync(p, 0)
  await meals.sync(p, 1)
  resume()
  await slow
  assert.equal(p.data.slot, 1)
  const late = meals.sync(p, 0)
  p.onUnload()
  resume()
  await late
  assert.equal(p.data.slot, 1)
})
test('前台只保留一个五秒计时器，隐藏与销毁后停止', async (t) => {
  const f = fixture(),
    p = f.p
  await p.onLoad()
  const timers = new Set()
  t.mock.method(global, 'setInterval', (fn, ms) => {
    assert.equal(ms, 5000)
    timers.add(fn)
    return fn
  })
  t.mock.method(global, 'clearInterval', (fn) => timers.delete(fn))
  p.onShow()
  p.onShow()
  await p.busy
  assert.equal(timers.size, 1)
  p.onHide()
  assert.equal(timers.size, 0)
  const before = f.calls.length
  p.onShow()
  await p.busy
  assert.ok(f.calls.length > before)
  p.onUnload()
  assert.equal(timers.size, 0)
})
