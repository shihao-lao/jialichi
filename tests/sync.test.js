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
    p.setData = (patch) => {
      for (const [key, value] of Object.entries(patch)) {
        if (key.startsWith('photos.')) p.data.photos[key.slice(7)] = value
        else p.data[key] = value
      }
    }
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
function familyFixture(role = 'chef') {
  const f = fixture(3)
  f.profile.homes[0].role = role
  f.group = {
    members: [
      { uid: 'u', name: f.profile.name, role },
      { uid: 'b', name: '小米', role: 'member' }
    ],
    pending: [],
    invites: [],
    canInvite: role !== 'member'
  }
  f.respond = (o) => {
    let data
    if (o.url.endsWith('/members')) data = f.group
    else if (o.url.endsWith('/invites')) {
      f.group.invites = [{ id: 'i', until: '05-01 13:15' }]
      data = { id: 'i', token: 'secret-card' }
    } else if (o.method === 'DELETE' && o.url.endsWith('/invites/i')) {
      f.group.invites = []
      data = { ok: true }
    } else return false
    o.success({ statusCode: 200, data: { data: structuredClone(data) } })
    return true
  }
  f.share = (id = 'share-family') =>
    f.p.onShareAppMessage({ from: 'button', target: { id } }).path
  return f
}
test('C1 仅点击邀请按钮才分享邀请，取消撤销保留卡片，确认后失效', async () => {
  const { p, calls, share } = familyFixture()
  await p.onLoad()
  assert.equal(share(), '/pages/menu')
  assert.ok(!calls.some((o) => o.method === 'POST'))
  await Promise.all([p.click('invite'), p.click('invite')])
  assert.equal(share(), '/pages/family?invite=secret-card')
  for (const origin of [
    { from: 'menu' },
    { from: 'button', target: { id: 'share-family' } }
  ])
    assert.equal(p.onShareAppMessage(origin).imageUrl, '/assets/share.png')
  assert.equal(p.data.shareUntil, '05-01 13:15')
  assert.equal(p.data.inviteCount, 1)
  assert.ok(!JSON.stringify(p.data).includes('secret-card'))
  assert.equal(share('other'), '/pages/menu')
  assert.equal(p.onShareAppMessage({ from: 'menu' }).path, '/pages/menu')
  await p.click('hideInvite')
  assert.equal(share(), '/pages/menu')
  await p.click('invite')
  assert.equal(calls.filter((o) => o.method === 'POST').length, 1)
  let confirm = false
  wx.showModal = ({ success }) => success({ confirm })
  await p.click('revoke', 'i')
  assert.equal(share(), '/pages/family?invite=secret-card')
  assert.ok(!calls.some((o) => o.method === 'DELETE'))
  confirm = true
  await p.click('revoke', 'i')
  assert.equal(calls.filter((o) => o.method === 'DELETE').length, 1)
  assert.equal(share(), '/pages/menu')
})
test('C1 远端撤销邀请后刷新失效，家庭满员不再生成邀请', async () => {
  const { p, calls, share, group } = familyFixture()
  await p.onLoad()
  await p.click('invite')
  group.invites = []
  await p.refresh()
  assert.equal(share(), '/pages/menu')
  assert.equal(p.data.shareId, '')
  assert.equal(p.data.inviteCount, 0)
  group.canInvite = false
  await p.refresh()
  await p.click('invite')
  assert.equal(p.data.canInvite, false)
  assert.equal(calls.filter((o) => o.method === 'POST').length, 1)
})
test('C1 邀请断网时只提示当前操作，重试沿用请求号', async () => {
  const f = familyFixture()
  const { p, share, calls } = f
  await p.onLoad()
  const respond = f.respond
  f.respond = (o) => {
    if (!o.url.endsWith('/invites')) return respond(o)
    o.fail()
    return true
  }
  const pending = p.click('invite')
  assert.equal(p.data.pendingAction, 'invite')
  await pending
  assert.equal(p.data.pendingAction, '')
  assert.match(p.data.shareError, /网络/)
  assert.equal(p.data.error, '')
  assert.equal(share(), '/pages/menu')
  f.respond = respond
  await p.click('invite')
  const posts = calls.filter((o) => o.method === 'POST')
  assert.equal(posts.length, 2)
  assert.equal(posts[0].header['X-Request-Id'], posts[1].header['X-Request-Id'])
  assert.equal(p.data.shareError, '')
  assert.equal(share(), '/pages/family?invite=secret-card')
})
test('我的页面自动同步静默，编辑昵称保留输入，保存时只提交修剪后的昵称', async () => {
  const f = familyFixture('member')
  const { p, calls } = f
  await p.onLoad()
  const poll = p.refresh()
  assert.equal(p.data.ready, true)
  assert.equal(p.data.pendingAction, '')
  assert.ok(!p.data.progress)
  await poll
  await p.click('profile')
  assert.equal(p.data.nickname, f.profile.name)
  p.input({
    currentTarget: { dataset: { k: 'nickname' } },
    detail: { value: '  小米粒  ' }
  })
  await p.refresh()
  assert.equal(p.data.nickname, '  小米粒  ')
  const respond = f.respond
  f.respond = (o) => {
    if (o.header['X-Jlc-Action'] !== 'update') return respond(o)
    f.profile.name = o.data.name
    o.success({ statusCode: 200, data: { data: { ok: true } } })
    return true
  }
  const save = p.click('nickname')
  assert.equal(p.data.pendingAction, 'nickname')
  await save
  await p.busy
  const edits = calls.filter((o) => o.header['X-Jlc-Action'] === 'update')
  assert.equal(edits.length, 1)
  assert.ok(edits[0].url.endsWith('/me'))
  assert.deepEqual(edits[0].data, { name: '小米粒' })
  assert.equal(p.data.display, '小米粒')
  assert.equal(p.data.modal, '')
  assert.equal(p.data.pendingAction, '')
})
test('联网头像仅保存时上传，重试复用请求号，轮询复用图片，移除和退出清除缓存', async () => {
  const f = familyFixture('member')
  const { p, calls, profile, group, respond } = f
  await p.onLoad()
  let fail = true
  f.respond = (o) => {
    if (o.header['X-Jlc-Action'] === 'update') {
      if (fail) {
        fail = false
        o.fail()
        return true
      }
      profile.avatarKey = o.data.avatar ? 'revision' : null
      group.members[0].avatarKey = profile.avatarKey
      o.success({
        statusCode: 200,
        data: { data: { ok: true, avatarKey: profile.avatarKey } }
      })
      return true
    }
    if (o.url.endsWith('/me/avatar')) {
      o.success({
        statusCode: 200,
        data: { data: { avatarKey: 'revision', image: 'photo' } }
      })
      return true
    }
    return respond(o)
  }
  global.wx.requirePrivacyAuthorize = ({ success }) => success()
  global.wx.chooseMedia = ({ success }) =>
    success({
      tempFiles: [{ tempFilePath: 'data:image/jpeg;base64,/9j/AA==' }]
    })
  await p.click('profile')
  await p.click('avatar')
  const edits = () => calls.filter((o) => o.header['X-Jlc-Action'] === 'update')
  assert.equal(edits().length, 0)
  await p.click('nickname')
  assert.equal(p.data.modal, 'nickname')
  assert.match(p.data.draftAvatar, /base64/)
  await p.click('nickname')
  assert.equal(
    edits()[0].header['X-Request-Id'],
    edits()[1].header['X-Request-Id']
  )
  assert.deepEqual(edits()[1].data, { avatar: '/9j/AA==' })
  await p.refresh()
  assert.equal(p.data.avatar, 'photo')
  assert.equal(calls.filter((o) => o.url.endsWith('/me/avatar')).length, 1)
  await p.click('profile')
  await p.click('resetAvatar')
  await p.click('open', '')
  await p.busy
  assert.equal(p.data.avatar, 'photo')
  await p.click('profile')
  await p.click('resetAvatar')
  await p.click('nickname')
  assert.equal(edits()[2].data.avatar, null)
  assert.equal(p.data.avatar, '')
  let late
  f.group.members[1].avatarKey = 'late'
  f.respond = (o) => {
    if (!o.url.endsWith('/avatars/late')) return respond(o)
    late = () =>
      o.success({
        statusCode: 200,
        data: { data: { avatarKey: 'late', image: 'old' } }
      })
    return true
  }
  await p.refresh()
  p.clearFamily()
  late()
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(p.data.avatarPhotos, {})
})
test('我的家庭展示准确人数和申请数，家庭满员时保留申请，空出名额后才能批准', async () => {
  const f = familyFixture('admin')
  const { p, group, calls } = f
  group.pending = [{ id: 'req', name: '小橘' }]
  group.canInvite = false
  await p.onLoad()
  assert.equal(p.data.memberCount, 2)
  assert.equal(p.data.requestCount, 1)
  await p.click('approve', 'req')
  assert.ok(!calls.some((o) => o.url.endsWith('/join-requests/req')))
  group.canInvite = true
  await p.refresh()
  const respond = f.respond
  f.respond = (o) => {
    if (!o.url.endsWith('/join-requests/req')) return respond(o)
    assert.equal(o.data.approve, true)
    group.members.push({ uid: 'new', name: '小橘', role: 'member' })
    group.pending = []
    o.success({ statusCode: 200, data: { data: { ok: true } } })
    return true
  }
  await p.click('approve', 'req')
  assert.equal(p.data.memberCount, 3)
  assert.equal(p.data.requestCount, 0)
})
test('仅管理员能展开其他成员的管理操作，成员离开或管理员降级时收起', async () => {
  const { p, group, profile } = familyFixture('admin')
  await p.onLoad()
  await p.click('manageMember', 'u')
  assert.ok(!p.data.managingUid)
  await p.click('manageMember', 'b')
  assert.equal(p.data.managingUid, 'b')
  await p.click('manageMember', 'b')
  assert.ok(!p.data.managingUid)
  await p.click('manageMember', 'b')
  const member = group.members.pop()
  await p.refresh()
  assert.ok(!p.data.managingUid)
  group.members.push(member)
  await p.refresh()
  await p.click('manageMember', 'b')
  assert.equal(p.data.managingUid, 'b')
  profile.homes[0].role = group.members[0].role = 'chef'
  await p.refresh()
  assert.ok(!p.data.managingUid)
  await p.click('manageMember', 'b')
  assert.ok(!p.data.managingUid)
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
test('D2 单张菜图读取失败显示默认图，仍能点菜，刷新时重试', async () => {
  const f = fixture()
  f.dishes[0].asset = 'photo'
  let requests = 0
  f.respond = (o) => {
    if (!o.url.endsWith('/assets/photo')) return false
    if (++requests === 1) o.success({ statusCode: 404, data: {} })
    else o.success({ statusCode: 200, data: { data: { image: 'photo-data' } } })
    return true
  }
  await f.p.onLoad()
  assert.equal(f.p.data.ready, true)
  assert.ok(!f.p.data.photos[f.p.data.menu[0].photoKey])
  await f.p.click('pick', 'd')
  assert.equal(f.p.data.pickedCount, 1)
  await f.p.refresh(true)
  assert.equal(f.p.data.photos[f.p.data.menu[0].photoKey], 'photo-data')
  assert.ok(!JSON.stringify(f.p.data.picked).includes('photo-data'))
  await f.p.refresh(true)
  assert.equal(requests, 2)
  assert.equal(f.p.data.pickedCount, 1)
})
test('D2 大厨保存菜品响应丢失，重试沿用图片和菜品请求号', async () => {
  const f = fixture(2)
  const { p } = f
  f.profile.homes[0].role = 'admin'
  wx.getFileSystemManager = () => ({
    readFile: ({ success }) => success({ data: 'jpeg' })
  })
  const uploads = [],
    saves = []
  f.respond = (o) => {
    if (o.method !== 'POST') return false
    const requestId = o.header['X-Request-Id']
    if (o.url.endsWith('/assets')) {
      uploads.push(requestId)
      o.success({ statusCode: 200, data: { data: { id: 'photo' } } })
    } else if (o.url.endsWith('/dishes')) {
      saves.push(requestId)
      if (saves.length === 1) o.fail()
      else o.success({ statusCode: 200, data: { data: { id: 'soup' } } })
    }
    return true
  }
  await p.onLoad()
  await p.click('edit')
  Object.assign(p.data.form, { name: '汤', temp: '/tmp/photo.jpg' })
  await p.click('store')
  assert.equal(p.data.modal, 'dish')
  assert.equal(p.data.form.name, '汤')
  await p.click('store')
  assert.equal(p.data.modal, '')
  assert.equal(saves.length, 2)
  assert.equal(new Set(saves).size, 1)
  assert.equal(uploads.length, 1)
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
test('E1 已提交、修改留言和恢复原选择时草稿标记一致', async () => {
  const f = fixture()
  const { p } = f
  f.meal.orders = [{ uid: 'u', name: '小满', note: '少糖', items: f.dishes }]
  f.meal.orderVersion = 1
  await p.onLoad()
  assert.equal(p.data.dirty, false)
  await p.click('open', 'cart')
  const type = (value) =>
    p.input({ currentTarget: { dataset: { k: 'note' } }, detail: { value } })
  type('少盐')
  assert.equal(p.data.dirty, true)
  await p.refresh(true)
  assert.equal(p.data.dirty, true)
  type('少糖')
  assert.equal(p.data.dirty, false)
  await p.click('pick', 'd')
  assert.equal(p.data.dirty, true)
  assert.equal(p.data.mine, true)
  await p.click('pick', 'd')
  assert.equal(p.data.dirty, false)
})
test('E2 轮询中点击撤单，如果另一端已改过本人订单，需要重新核对', async () => {
  const f = fixture(1)
  const { p, meal, dishes } = f
  meal.orders = [{ uid: 'u', name: '小满', items: dishes, note: '少糖' }]
  meal.orderVersion = 1
  wx.showModal = ({ success }) => success({ confirm: true })
  await p.onLoad()
  let resume
  f.respond = (o) => {
    resume = () =>
      o.success({ statusCode: 200, data: { data: structuredClone(meal) } })
    return true
  }
  const refreshing = p.refresh()
  await Promise.resolve()
  const cancel = p.click('cancel')
  meal.version++
  meal.orderVersion++
  meal.orders[0].note = '另一端刚改成少盐'
  f.respond = null
  resume()
  await Promise.all([refreshing, cancel])
  assert.equal(p.data.note, '另一端刚改成少盐')
  assert.equal(
    f.calls.some((o) => o.method === 'DELETE'),
    false
  )
})
for (const unavailable of [true, false]) {
  test(
    unavailable
      ? 'E2 轮询期间下架部分菜品，不能静默提交剩余菜品'
      : 'E2 其他人提交不阻止本人点单',
    async () => {
      const f = fixture()
      const { p, meal, dishes } = f
      dishes.push({ id: 's', name: '豆腐', live: true, c: 2 })
      await p.onLoad()
      await p.click('pick', 'd')
      await p.click('pick', 's')
      await p.click('open', 'cart')
      let resume
      f.respond = (o) => {
        resume = () =>
          o.success({ statusCode: 200, data: { data: structuredClone(meal) } })
        return true
      }
      const polling = p.refresh()
      await Promise.resolve()
      const submit = p.click('submit')
      meal.version++
      if (unavailable) dishes.pop()
      else
        meal.orders.push({
          uid: 'other',
          name: '阿禾',
          items: [dishes[0]],
          note: ''
        })
      f.respond = null
      resume()
      await Promise.all([polling, submit])
      const puts = f.calls.filter((o) => o.method === 'PUT')
      if (unavailable) {
        assert.equal(puts.length, 0)
        assert.equal(p.data.pickedCount, 1)
        assert.equal(p.data.modal, 'cart')
      } else {
        assert.equal(puts.length, 1)
        assert.deepEqual(puts[0].data.ids, ['d', 's'])
      }
    }
  )
}
test('T12 打开购物车时断网，恢复后立刻显示开饭并停止提交', async () => {
  const { p, meal, dishes, calls } = fixture()
  await p.onLoad()
  await p.click('pick', 'd')
  await p.click('open', 'cart')
  p.network({ isConnected: false })
  assert.match(p.data.error, /网络/)
  Object.assign(meal, { status: 'READY', version: 3, final: dishes })
  p.network({ isConnected: true })
  await p.busy
  assert.equal(p.data.phase, '开饭啦')
  assert.equal(p.data.modal, '')
  assert.equal(p.data.error, '')
  assert.equal(p.data.pickedCount, 0)
  await p.click('submit')
  assert.equal(
    calls.some((o) => o.method === 'PUT'),
    false
  )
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
test('T06 断网中提交未送达，恢复时若已截止不再提示重试点单', async () => {
  const f = fixture()
  const { p } = f
  await p.onLoad()
  await p.click('pick', 'd')
  await p.click('open', 'cart')
  f.respond = (o) => {
    o.fail()
    return true
  }
  await p.click('submit')
  f.respond = null
  Object.assign(f.meal, { status: 'PREPARING', version: 2 })
  await p.refresh(true)
  assert.equal(p.data.phase, '准备中')
  assert.equal(p.data.modal, '')
  assert.deepEqual(f.app.attempts, {})
  assert.equal(p.data.error, '')
})
test('T11 手机时钟不准时以服务端北京时间加载并切换预约，跨日保持实际日期', async () => {
  const { p, profile, calls } = fixture()
  profile.serverTime = Date.parse('2030-12-31T15:58:00Z')
  await p.onLoad()
  assert.equal(p.data.date, '2030-12-31')
  assert.ok(calls.some((o) => o.url.endsWith('/meals/2030-12-31/2')))
  await p.click('date', '2031-01-01')
  await p.click('pick', 'd')
  assert.equal(p.data.future, true)
  profile.serverTime = Date.parse('2030-12-31T16:01:00Z')
  await p.refresh(true)
  assert.equal(p.data.date, '2031-01-01')
  assert.equal(p.data.future, false)
  assert.equal(p.data.pickedCount, 1)
})
test('T11 跨午夜后不再查询或重放上一天未核实的点单', async () => {
  const f = fixture()
  const { p } = f
  await p.onLoad()
  await p.click('pick', 'd')
  const oldKey = p.key
  f.app.attempts = { [oldKey]: { unknown: true } }
  p.data.date = '2000-01-01'
  f.meal.id = 'new-day'
  await p.refresh(true)
  assert.equal(p.data.date, calendar().today)
  assert.equal(p.data.pickedCount, 0)
  assert.equal(f.app.drafts[oldKey], undefined)
  assert.equal(f.app.attempts[oldKey], undefined)
  assert.ok(!f.calls.some((o) => o.url.includes('2000-01-01')))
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
test('E4 菜品改名后，大厨复核的是确认时实际使用的新菜名', async () => {
  const f = fixture(1)
  f.meal.chef = true
  f.meal.orders = [
    {
      uid: 'u',
      name: '小满',
      note: '',
      items: [{ ...f.dishes[0], currentName: '番茄汤' }]
    }
  ]
  let prompt
  wx.showModal = ({ content, success }) => {
    prompt = content
    success({ confirm: false })
  }
  await f.p.onLoad()
  await f.p.click('confirm')
  assert.match(prompt, /番茄汤/)
  assert.equal(f.p.data.orders[0].items[0].name, '汤')
  assert.equal(f.p.data.list[0].name, '番茄汤')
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

test('T10 家庭权限丢失时，立即清掉缓存、输入文本和旧餐次信息', async () => {
  const f = fixture()
  const { p } = f
  await p.onLoad()
  await p.click('pick', 'd')
  await p.click('suggest')
  p.input({
    currentTarget: { dataset: { k: 'wishNote' } },
    detail: { value: '私人留言' }
  })
  f.profile.homes = []
  await p.refresh()
  assert.equal(p.data.wishNote, '')
  assert.equal(p.data.mealId, '')
  assert.equal(p.data.pickedCount, 0)
  assert.deepEqual(f.app.drafts, {})
  assert.equal(f.paths.at(-1), '/pages/family')
})
test('T13 厨师被降级后即使拉取菜单失败也不能继续看到他人的留言', async () => {
  const f = fixture(1)
  const { p } = f
  f.profile.homes[0].role = 'chef'
  f.meal.chef = true
  f.meal.orders = [
    { uid: 'other', name: '阿禾', note: '私人留言', items: f.dishes }
  ]
  await p.onLoad()
  assert.equal(p.data.notes.length, 1)
  f.profile.homes[0].role = 'member'
  f.respond = (o) => {
    if (!o.url.includes('/meals/')) return false
    o.fail()
    return true
  }
  await p.refresh(true)
  assert.equal(p.data.chef, false)
  assert.deepEqual(p.data.notes, [])
  assert.deepEqual(p.data.list, [])
  assert.deepEqual(p.data.orders, [])
  assert.match(p.data.error, /网络/)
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

test('首页只加载当前已点菜图，迟到的图片不能覆盖下一个餐次', async () => {
  const f = fixture(1)
  const { p, meal } = f
  f.dishes.push({ id: 'egg', name: '煎蛋', c: 2, live: true, asset: 'second' })
  f.dishes[0].asset = 'first'
  const order = (item) => [{ uid: 'u', name: '小满', items: [item], note: '' }]
  meal.orders = order(f.dishes[0])
  let resume
  f.respond = (o) => {
    if (o.url.endsWith('/assets/first')) {
      resume = () =>
        o.success({ statusCode: 200, data: { data: { image: 'soup' } } })
    } else if (o.url.endsWith('/assets/second')) {
      o.success({ statusCode: 200, data: { data: { image: 'egg' } } })
    } else return false
    return true
  }
  await p.onLoad()
  assert.equal(p.data.slot, 2)
  assert.ok(resume)
  assert.equal(f.calls.filter((o) => o.url.includes('/assets/')).length, 1)
  meal.id = 'breakfast'
  meal.orders = order(f.dishes[1])
  await p.click('slot', 0)
  resume()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(p.data.list[0].name, '煎蛋')
  assert.equal(p.data['list[0].img'], 'egg')
})
