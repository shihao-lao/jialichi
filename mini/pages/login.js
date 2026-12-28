const { baseUrl } = require('../config')
const { api, message, authenticate } = require('../services/api')
Page({
  data: {
    demo: !baseUrl,
    loading: false,
    error: '',
    invited: false,
    retry: false
  },
  onLoad(query = {}) {
    this.invite = query.invite || ''
    this.setData({ invited: !!this.invite })
    if (baseUrl && wx.getStorageSync('session')) return this.enter()
  },
  onUnload() {
    this.closed = true
  },
  tap(e) {
    const { a } = e.currentTarget.dataset
    if (this.data.loading) return
    if (a === 'privacy') return wx.navigateTo({ url: '/pages/privacy' })
    if (a === 'demo' && !baseUrl) return wx.reLaunch({ url: '/pages/table' })
    if (a === 'login') return this.enter()
  },
  async enter() {
    if (this.data.loading) return
    if (!baseUrl)
      return this.setData({
        error: '当前是本机演示，请在配置微信登录的正式小程序中使用。'
      })
    this.setData({ loading: true, error: '' })
    try {
      if (!wx.getStorageSync('session')) await authenticate()
      const { homes, uid, hasPending } = await api('/me')
      if (this.closed) return
      const url = this.invite
        ? '/pages/family?invite=' + encodeURIComponent(this.invite)
        : !homes.length &&
            !hasPending &&
            wx.getStorageSync('elder:' + uid) === true
          ? '/pages/diary?home=1'
          : homes.length
            ? '/pages/table'
            : '/pages/family'
      wx.reLaunch({
        url,
        fail: () =>
          this.setData({
            loading: false,
            error: '打开家庭失败，请重试',
            retry: true
          })
      })
    } catch (e) {
      if (!this.closed)
        this.setData({
          loading: false,
          error: message(e),
          retry: true
        })
    }
  }
})
