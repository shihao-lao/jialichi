const { api } = require('../services/api')
const { members } = require('../services/members')
const { fetchDishes, action } = require('../services/dishes')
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
    menu: [],
    orders: [],
    dishes: [],
    picked: [],
    form: {},
    phase: '',
    error: ''
  },
  onLoad(query) {
    this.query = query
    this.run(() => this.load())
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
    this.run(() => this.load()).finally(() => wx.stopPullDownRefresh())
  },
  onUnload() {
    this.closed = true
  },
  async run(fn) {
    if (this.busy) return
    this.busy = true
    try {
      await fn()
    } catch (e) {
      if (this.closed) return
      if (e.status === 403) {
        getApp().drafts = {}
        wx.removeStorageSync('active')
        this.setData({ ready: false })
      }
      this.setData({ error: e.message })
      wx.showToast({ title: e.message, icon: 'none' })
    } finally {
      this.busy = false
    }
  },
  async load() {
    const { uid, name, homes } = await api('/me')
    if (this.closed) return
    const h =
      homes.find((x) => x.id === wx.getStorageSync('active')) || homes[0]
    const chef = !!h && h.role !== 'member'
    if ((!h || (!chef && tab === 2)) && tab !== 3) return go(3)
    this.fid = h && h.id
    this.base = '/families/' + this.fid
    const group =
      tab === 3 && h
        ? await api(this.base + '/members')
        : { members: [], pending: [], invites: [] }
    this.setData({
      ...group,
      uid,
      display: name,
      homes: homes.map((x) => x.name),
      families: homes,
      home: h ? h.name : '创建家庭',
      active: homes.indexOf(h),
      chef,
      admin: !!h && h.role === 'admin',
      ready: true,
      error: '',
      modal: ''
    })
    if (h && (tab === 0 || tab === 2)) await fetchDishes(this)
    if (this.query.invite) await members(this, 'inspect')
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.k]: e.detail.value })
  },
  tap(e) {
    this.run(async () => {
      const { a, v } = e.currentTarget.dataset,
        s = this.data
      if (a === 'tab') return go(Number(v))
      if (a === 'open') return this.setData({ modal: v, newHome: '' })
      if (a === 'retry') return this.load()
      if (a === 'home' || a === 'create') {
        const h =
          a === 'create'
            ? await api('/families', 'POST', { name: s.newHome })
            : s.families[v]
        wx.setStorageSync('active', h.id)
        getApp().drafts = {}
        return go(0)
      }
      if (
        ['edit', 'kind', 'photo', 'clear', 'store', 'live', 'cat'].includes(a)
      )
        return action(this, a, v)
      return members(this, a, v)
    })
  }
})
