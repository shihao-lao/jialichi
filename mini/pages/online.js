const { api, message } = require('../services/api')
const { members } = require('../services/members')
const { fetchDishes, action } = require('../services/dishes')
const meals = require('../services/meals')
const { refreshWishes, wishAction } = require('../services/wishes')
const pages = ['menu', 'table', 'kitchen', 'family']
const go = (n) => wx.redirectTo({ url: '/pages/' + pages[n] })
module.exports = (tab) => ({
  data: {
    online: true,
    ready: false,
    tab,
    slot: 2,
    cat: 0,
    slots: ['早餐', '午餐', '晚餐'],
    tabs: ['点菜', '餐桌', '厨房', '家庭'],
    modal: '',
    newHome: '',
    wishes: [],
    menu: [],
    orders: [],
    dishes: [],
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
    this.network = ({ isConnected }) => {
      if (this.closed || this.hidden) return
      if (!isConnected) this.setData({ error: '网络异常，请检查连接' })
      else this.refresh(true)
    }
    wx.onNetworkStatusChange?.(this.network)
    return this.run(() => this.load())
  },
  onShareAppMessage() {
    return this.data.shareToken
      ? {
          title: '来「' + this.data.home + '」一起点菜',
          path: '/pages/family?invite=' + this.data.shareToken
        }
      : { title: '家里吃', path: '/pages/menu' }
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
    if (this.network) wx.offNetworkStatusChange?.(this.network)
  },
  async refresh(force = false) {
    if (this.hidden || this.closed) return
    if (
      this.data.modal &&
      !(this.data.modal === 'cart' && getApp().attempts?.[this.key]?.unknown)
    ) {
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
          if (this.data.chef && home.role === 'member') {
            this.setData({
              modal: '',
              form: {},
              shareToken: '',
              chef: false,
              admin: false,
              orders: [],
              list: [],
              history: [],
              notes: [],
              pending: [],
              invites: []
            })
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
      if (!this.data.ready || tab >= 2 || !this.key || force) return this.load()
      await meals.sync(this)
    }, 'sync')
  },
  clearFamily() {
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
    this.setData({
      ready: false,
      shareToken: '',
      modal: '',
      hasFamily: false,
      admin: false,
      chef: false,
      menu: [],
      dishes: [],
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
  async run(fn, action = 'load') {
    if (this.closed) return
    if (this.busy) {
      if (
        this.operation === action &&
        !['pick', 'choose', 'cat', 'slot', 'date', 'open', 'tab'].includes(
          action
        )
      )
        return
      const version = this.data.version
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
        version !== this.data.version &&
        ['confirm', 'done', 'reopen', 'next'].includes(action)
      )
        return wx.showToast({ title: '菜单已更新，请再核对', icon: 'none' })
      return this.run(fn, action)
    }
    this.operation = action
    const local = [
      'pick',
      'choose',
      'open',
      'cat',
      'kind',
      'clear',
      'tab',
      'suggest',
      'edit',
      'dismissGuide',
      'joinHelp',
      'permission'
    ]
    const progress = local.includes(action)
      ? ''
      : action === 'sync'
        ? '正在同步…'
        : action === 'submit'
          ? '正在提交…'
          : '正在处理…'
    this.setData({ progress, submitting: action === 'submit' })
    this.busy = Promise.resolve()
      .then(fn)
      .catch(async (e) => {
        if (this.closed) return
        if (e.status === 401) {
          this.clearFamily()
          wx.removeStorageSync('session')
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
        this.setData({ error })
        if (action !== 'sync') wx.showToast({ title: error, icon: 'none' })
      })
      .finally(() => {
        this.busy = null
        if (this.closed) return
        this.setData({ progress: '', submitting: false })
        if (this.deferred && !this.data.modal) {
          this.deferred = false
          this.refresh(true)
        }
      })
    return this.busy
  },
  async load() {
    const { uid, name, homes, applications = [] } = await api('/me')
    if (this.closed) return
    const h = homes[0]
    const chef = !!h && h.role !== 'member'
    if (this.fid && (this.fid !== h?.id || this.data.uid !== uid))
      this.clearFamily()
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
    const group =
      (tab === 3 || (tab === 0 && getApp().guide === h?.id && chef)) && h
        ? await api(this.base + '/members')
        : { members: [], pending: [], invites: [] }
    if (this.closed) return
    this.setData({
      ...group,
      shareToken:
        chef && group.invites.some((i) => i.id === this.data.shareId)
          ? this.data.shareToken
          : '',
      guide: chef && getApp().guide === h?.id,
      invited: group.members.length > 1 || group.invites.length > 0,
      uid,
      display: name,
      hasFamily: !!h,
      home: h ? h.name : '尚未加入家庭',
      chef,
      admin: !!h && h.role === 'admin',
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
    if (e.currentTarget.dataset.k === 'note')
      meals.draft(this, { note: e.detail.value })
    this.setData({ [e.currentTarget.dataset.k]: e.detail.value })
  },
  tap(e) {
    const { a, v } = e.currentTarget.dataset
    if (this.data.submitting) return
    if (a === 'retry') return this.refresh(true)
    return this.run(async () => {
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
      if (a === 'logout') {
        await api('/sessions', 'DELETE')
        wx.removeStorageSync('session')
        this.clearFamily()
        return wx.reLaunch({ url: '/pages/login' })
      }
      if (a === 'tab') return Number(v) === tab ? undefined : go(Number(v))
      if (a === 'open') {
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
    }, a)
  }
})
