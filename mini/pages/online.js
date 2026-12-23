const { api, message, logout } = require('../services/api')
const { members } = require('../services/members')
const { fetchDishes, action } = require('../services/dishes')
const meals = require('../services/meals')
const { refreshWishes, wishAction } = require('../services/wishes')
const { calendar } = require('../domain/meal')
// Only user-triggered network operations own a visible loading indicator.
const feedback = new Set([
  'slot',
  'date',
  'submit',
  'cancel',
  'confirm',
  'done',
  'reopen',
  'next',
  'sendWish',
  'decline',
  'store',
  'live',
  'create',
  'nickname',
  'invite',
  'apply',
  'revoke',
  'approve',
  'reject',
  'admin',
  'chef',
  'member',
  'remove',
  'logout'
])
const pages = ['menu', 'table', 'kitchen', 'family']
const go = (n) => wx.redirectTo({ url: '/pages/' + pages[n] })
const cartSnapshot = (data) =>
  JSON.stringify([data.picked.map(({ id, name }) => [id, name]), data.note])
module.exports = (tab) => ({
  data: {
    online: true,
    ready: false,
    identified: false,
    managingUid: '',
    pendingAction: '',
    pendingTarget: '',
    retrying: '',
    tab,
    slot: 2,
    cat: 0,
    slots: ['早餐', '午餐', '晚餐'],
    tabs: [
      { id: 1, label: '首页' },
      { id: 0, label: '点菜' },
      { id: 2, label: '厨房' },
      { id: 3, label: '我的' }
    ],
    modal: '',
    newHome: '',
    wishes: [],
    menu: [],
    orders: [],
    dishes: [],
    photos: {},
    picked: [],
    form: {},
    phase: '',
    error: ''
  },
  onLoad(query = {}) {
    if (!wx.getStorageSync('session')) {
      const invite = query.invite
        ? '?invite=' + encodeURIComponent(query.invite)
        : ''
      return wx.reLaunch({ url: '/pages/login' + invite })
    }
    this.query = query
    if (tab < 2)
      this.setData({ ...calendar(getApp().mealDate), slot: getApp().slot ?? 2 })
    this.network = ({ isConnected }) => {
      if (this.closed || this.hidden) return
      if (!isConnected) this.setData({ error: '网络异常，请检查连接' })
      else this.refresh(true)
    }
    wx.onNetworkStatusChange?.(this.network)
    return this.run(() => this.load())
  },
  onShareAppMessage({ from, target } = {}) {
    const s = this.data
    // Never use a screenshot of the family roster or pending applications.
    const imageUrl = '/assets/share.png'
    if (
      tab === 3 &&
      from === 'button' &&
      target?.id === 'share-family' &&
      s.canInvite &&
      s.chef &&
      s.invitePanel &&
      s.shareId &&
      this.card?.id === s.shareId &&
      !this.closed &&
      !(s.pendingAction === 'revoke' && s.pendingTarget === s.shareId)
    )
      return {
        imageUrl,
        title: '邀请你加入「' + s.home + '」，一起点菜吧',
        path: '/pages/family?invite=' + encodeURIComponent(this.card.token)
      }
    return { title: '家里吃', path: '/pages/menu', imageUrl }
  },
  onPullDownRefresh() {
    this.refresh(true).finally(() => wx.stopPullDownRefresh())
  },
  onShow() {
    if (!this.query) return
    this.hidden = false
    clearInterval(this.timer)
    if (this.shown) this.refresh(true)
    this.shown = true
    this.timer = setInterval(() => this.refresh(), 5000)
  },
  onHide() {
    this.hidden = true
    clearInterval(this.timer)
  },
  onUnload() {
    this.onHide()
    this.closed = true
    this.card = null
    if (this.network) wx.offNetworkStatusChange?.(this.network)
  },
  async refresh(force = false) {
    if (this.hidden || this.closed) return
    const cartOpen = this.data.modal === 'cart'
    if (this.data.modal && !cartOpen) {
      this.deferred = true
      if (this.fid && !this.busy)
        return this.run(async () => {
          const { homes } = await api('/me')
          if (this.closed) return
          const home = homes.find((h) => h.id === this.fid)
          if (!home)
            throw Object.assign(new Error('家庭权限已失效'), {
              status: 403,
              errorCode: 'NOT_MEMBER'
            })
          if (this.restrictRole(home.role)) {
            wx.showToast({ title: '身份已更新为家人', icon: 'none' })
          }
        }, 'permission')
      return
    }
    if (this.busy) {
      if (force) this.deferred = true
      return
    }
    return this.run(async () => {
      const pending = getApp().attempts?.[this.key]
      if (pending?.unknown) {
        if (await meals.reconcile(this, pending)) return
        this.setData({ error: '尚未收到点单，请重新提交' })
        return
      }
      if (cartOpen)
        return meals.sync(this, this.data.slot, force, undefined, true)
      if (!this.data.ready || tab >= 2 || !this.key || force) return this.load()
      await meals.sync(this)
    }, 'sync')
  },
  restrictRole(role) {
    if (this.data.admin && role !== 'admin')
      this.setData({
        admin: false,
        pending: [],
        requestCount: 0,
        managingUid: ''
      })
    if (!this.data.chef || role !== 'member') return false
    this.dishAttempt = null
    this.card = null
    this.inviteRequest = null
    this.thumbnails = null
    this.photoList = null
    this.tableImages = null
    // Clear privileged data before the next network request, which can fail.
    this.setData({
      ready: false,
      chef: false,
      modal: '',
      canInvite: false,
      invitePanel: false,
      shareError: '',
      shareUntil: '',
      manageInvites: false,
      inviteCount: 0,
      shareId: '',
      guide: false,
      invites: [],
      form: {},
      orders: [],
      notes: [],
      list: [],
      history: [],
      wishes: [],
      dishes: [],
      photos: {},
      menu: [],
      picked: [],
      orderCount: 0,
      wishCount: 0,
      historyCount: 0,
      pickedCount: 0,
      dishCount: 0,
      menuCount: 0
    })
    return true
  },
  clearFamily() {
    this.dishAttempt = null
    this.thumbnails = null
    this.card = null
    this.inviteRequest = null
    this.photoList = null
    this.tableImages = null
    const app = getApp()
    app.drafts = {}
    app.attempts = {}
    app.slot = undefined
    app.mealDate = undefined
    app.guide = undefined
    app.receipt = null
    wx.removeStorageSync('active')
    this.key = ''
    this.fid = null
    this.base = ''
    this.deferred = false
    this.setData({
      ready: false,
      identified: false,
      managingUid: '',
      memberCount: 0,
      requestCount: 0,
      inviteCount: 0,
      uid: '',
      display: '',
      nickname: '',
      shareId: '',
      invite: null,
      inviteError: '',
      wishName: '',
      wishNote: '',
      newHome: '',
      guide: false,
      invited: false,
      mealId: '',
      date: '',
      slot: 2,
      cat: 0,
      mine: false,
      dirty: false,
      stamp: '',
      phase: '',
      orderCount: 0,
      wishCount: 0,
      historyCount: 0,
      pickedCount: 0,
      dishCount: 0,
      menuCount: 0,
      canInvite: false,
      invitePanel: false,
      shareError: '',
      shareUntil: '',
      manageInvites: false,
      modal: '',
      hasFamily: false,
      admin: false,
      chef: false,
      menu: [],
      dishes: [],
      photos: {},
      cart: [],
      picked: [],
      note: '',
      orders: [],
      list: [],
      final: [],
      notes: [],
      history: [],
      members: [],
      pending: [],
      invites: [],
      wishes: [],
      form: {},
      home: ''
    })
  },
  async run(fn, action = 'load', target = '') {
    if (this.closed) return
    if (this.busy) {
      if (
        this.operation === action &&
        this.operationTarget === target &&
        !['pick', 'choose', 'cat', 'slot', 'date', 'open', 'tab'].includes(
          action
        )
      )
        return
      const version = this.data.version
      const orderVersion = this.data.orderVersion
      const cart = action === 'submit' && cartSnapshot(this.data)
      const family = this.fid,
        key = this.key
      await this.busy
      if (this.closed || family !== this.fid) return
      if (
        key !== this.key &&
        !['slot', 'date', 'tab', 'retry'].includes(action)
      )
        return wx.showToast({ title: '餐次已更新，请重新选择', icon: 'none' })
      if (
        (['submit', 'cancel'].includes(action) &&
          orderVersion !== this.data.orderVersion) ||
        (action === 'submit' && cart !== cartSnapshot(this.data))
      )
        return wx.showToast({ title: '本人点单已变化，请再核对', icon: 'none' })
      if (
        version !== this.data.version &&
        ['confirm', 'done', 'reopen', 'next'].includes(action)
      )
        return wx.showToast({ title: '菜单已更新，请再核对', icon: 'none' })
      return this.run(fn, action, target)
    }
    this.operation = action
    this.operationTarget = target
    const visible = feedback.has(action)
    if (visible)
      this.setData({
        pendingAction: action,
        pendingTarget: target,
        submitting: action === 'submit'
      })
    this.busy = Promise.resolve()
      .then(fn)
      .catch(async (e) => {
        if (this.closed) return
        if (e.stale) return
        if (e.status === 401) {
          this.onUnload()
          this.clearFamily()
          const invite = this.query?.invite
          return wx.reLaunch({
            url:
              '/pages/login' +
              (invite ? '?invite=' + encodeURIComponent(invite) : '')
          })
        }
        if (e.status === 403) {
          if (e.errorCode === 'NOT_MEMBER' || e.message === '家庭权限已失效') {
            this.clearFamily()
            wx.showToast({ title: '已退出该家庭', icon: 'none' })
            return wx.reLaunch({ url: '/pages/family' })
          }
          this.setData({ modal: '' })
          this.deferred = action !== 'sync'
        }
        if (
          e.status === 409 &&
          ['confirm', 'done', 'next', 'reopen', 'slot', 'date'].includes(action)
        ) {
          this.setData({ modal: '' })
          this.deferred = action !== 'sync'
        }
        const error = message(e)
        if (action === 'invite') {
          this.setData({ shareError: error })
          if (e.errorCode === 'FAMILY_FULL' || e.errorCode === 'INVITE_CREATED')
            this.deferred = true
          return
        }
        this.setData({ error })
        if (action !== 'sync') wx.showToast({ title: error, icon: 'none' })
      })
      .finally(() => {
        this.busy = null
        if (this.closed) return
        if (visible)
          this.setData({
            pendingAction: '',
            pendingTarget: '',
            submitting: false
          })
        if (this.deferred && !this.data.modal) {
          this.deferred = false
          this.refresh(true)
        }
      })
    return this.busy
  },
  async load() {
    const { uid, name, homes, applications = [], serverTime } = await api('/me')
    if (this.closed) return
    this.clockOffset = Number.isFinite(serverTime) ? serverTime - Date.now() : 0
    const h = homes[0]
    const chef = !!h && h.role !== 'member'
    if (this.fid && (this.fid !== h?.id || this.data.uid !== uid))
      this.clearFamily()
    if (h) this.restrictRole(h.role)
    if (tab === 3 && !this.query.invite) {
      if (h && this.data.invite?.state === 'pending') return go(0)
      const pending = applications.find((x) => x.state === 'pending')
      const current = applications.find((x) => x.id === this.data.invite?.id)
      if (!this.ignoreApplication && !this.data.inviteError)
        this.setData({ invite: h ? null : current || pending || null })
    }
    if ((!h || (!chef && tab === 2)) && tab !== 3) return go(3)
    this.fid = h && h.id
    this.base = '/families/' + this.fid
    this.setData({
      identified: true,
      uid,
      display: name,
      hasFamily: !!h,
      home: h ? h.name : '尚未加入家庭',
      chef,
      admin: !!h && h.role === 'admin'
    })
    const group =
      (tab === 3 || (tab === 0 && getApp().guide === h?.id && chef)) && h
        ? await api(this.base + '/members')
        : { members: [], pending: [], invites: [] }
    if (this.closed) return
    const canInvite = chef && group.canInvite !== false
    const currentCard =
      chef && this.card && group.invites.find((i) => i.id === this.card.id)
    if (!currentCard) this.card = null
    this.setData({
      ...group,
      memberCount: group.members.length,
      requestCount: group.pending.length,
      inviteCount: group.invites.length,
      managingUid:
        this.data.admin &&
        group.members.some((m) => m.uid === this.data.managingUid)
          ? this.data.managingUid
          : '',
      canInvite,
      shareId: currentCard?.id || '',
      shareUntil: currentCard?.until || '',
      ...(!canInvite || (this.data.shareId && !currentCard)
        ? { invitePanel: false }
        : {}),
      guide: chef && getApp().guide === h?.id,
      invited: group.members.length > 1 || group.invites.length > 0,
      error: '',
      modal: ''
    })
    if (h && (tab === 0 || tab === 2)) {
      await fetchDishes(this)
      await refreshWishes(this)
    }
    if (h && tab < 2)
      await meals.sync(
        this,
        getApp().slot === undefined ? 2 : getApp().slot,
        true
      )
    if (this.closed) return
    if (tab === 1 && getApp().receipt) {
      const receipt = getApp().receipt
      getApp().receipt = null
      wx.showToast({
        title:
          this.data.mealId === receipt.id
            ? '点单已提交'
            : '已提交第' + receipt.round + '轮，请查看历史',
        icon: 'none'
      })
    }
    if (tab === 2 && this.query.add && chef) {
      this.query.add = ''
      action(this, 'edit')
    }
    if (this.query.invite && !this.data.invite) await members(this, 'inspect')
    if (!this.closed) this.setData({ ready: true })
  },
  input(e) {
    if (this.data.submitting) return
    if (e.currentTarget.dataset.k === 'note') {
      const note = e.detail.value
      return this.setData({ note, dirty: meals.draft(this, { note }) })
    }
    this.setData({ [e.currentTarget.dataset.k]: e.detail.value })
  },
  tap(e) {
    const { a, v } = e.currentTarget.dataset
    if (this.data.submitting) return
    if (a === 'retry') {
      if (this.data.retrying) return
      this.setData({ retrying: v || 'error' })
      return this.refresh(true).finally(() => {
        if (!this.closed) this.setData({ retrying: '' })
      })
    }
    if (a === 'tab' && ['load', 'sync', 'permission'].includes(this.operation))
      return Number(v) === tab ? undefined : go(Number(v))
    // Account tools do not depend on an available household or roster.
    if (
      !this.data.ready &&
      !(tab === 3 && ['logout', 'clearCache'].includes(a))
    )
      return
    if (a === 'manageMember') {
      const { admin, uid, members, managingUid } = this.data
      if (tab !== 3 || !admin || uid === v || !members.some((m) => m.uid === v))
        return
      return this.setData({ managingUid: managingUid === v ? '' : v })
    }
    if (a === 'manageInvites')
      return this.setData({ manageInvites: !this.data.manageInvites })
    if (a === 'hideInvite') return this.setData({ invitePanel: false })
    if (this.data.photoBusy && ['photo', 'store', 'clear'].includes(a)) return
    return this.run(
      async () => {
        const s = this.data
        if (a === 'dismissGuide') {
          getApp().guide = undefined
          return this.setData({ guide: false })
        }
        if (a === 'joinHelp') return this.setData({ joinHelp: !s.joinHelp })
        if (a === 'backHome') {
          this.query.invite = ''
          this.ignoreApplication = true
          return this.setData({ invite: null, inviteError: '' })
        }
        if (a === 'firstDish')
          return wx.redirectTo({ url: '/pages/kitchen?add=1' })
        if (
          [
            'slot',
            'date',
            'next',
            'reopen',
            'pick',
            'choose',
            'confirm',
            'submit',
            'cancel',
            'done'
          ].includes(a)
        )
          return meals.handle(this, a, v)
        if (['suggest', 'sendWish', 'adopt', 'decline'].includes(a))
          return wishAction(this, a, v)
        if (a === 'profile' && tab === 3)
          return this.setData({
            modal: 'nickname',
            nickname: s.display,
            error: ''
          })
        if (a === 'clearCache') {
          const ok = await new Promise((resolve) =>
            wx.showModal({
              title: '清理本机缓存？',
              content: '将清除本机未提交的草稿，保留登录和已提交记录。',
              success: (r) => resolve(r.confirm),
              fail: () => resolve(false)
            })
          )
          if (ok) {
            this.clearFamily()
            return wx.reLaunch({ url: '/pages/family' })
          }
          return
        }
        if (a === 'logout') {
          const confirmed = await new Promise((resolve) =>
            wx.showModal({
              title: '确认退出登录？',
              content:
                '此账号在所有设备上都需要重新登录。已提交的点单和家庭记录会保留。',
              confirmText: '退出登录',
              cancelText: '取消',
              success: (r) => resolve(r.confirm),
              fail: () => resolve(false)
            })
          )
          if (!confirmed) return
          await logout()
          this.onUnload()
          this.query = {}
          this.clearFamily()
          return wx.reLaunch({ url: '/pages/login' })
        }
        if (a === 'tab') return Number(v) === tab ? undefined : go(Number(v))
        if (a === 'open') {
          if (s.modal === 'dish') {
            this.dishAttempt = null
            this.setData({ photoBusy: false })
          }
          if (!v) this.deferred = true
          if (v === 'cart' && (s.status || !s.pickedCount)) return
          return this.setData({ modal: v, newHome: '' })
        }
        if (a === 'create' && !this.fid) {
          const home = await api('/families', 'POST', { name: s.newHome })
          getApp().guide = home.id
          getApp().drafts = {}
          return go(0)
        }
        if (
          ['edit', 'kind', 'photo', 'clear', 'store', 'live', 'cat'].includes(a)
        )
          return action(this, a, v)
        return members(this, a, v)
      },
      a,
      v
    )
  }
})
