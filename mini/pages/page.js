const demo = require('./demo')
const names = ['menu', 'table', 'kitchen', 'family']
module.exports = (tab) => {
  if (require('../config').baseUrl) return require('./online')(tab)
  const p = demo()
  p.onLoad = function () {
    this.data = { ...this.data, ...getApp().shared, tab }
    demo().onLoad.call(this)
  }
  p.onShow = function () {
    if (this.data.ready) this.refresh()
  }
  p.refresh = function (patch = {}) {
    if (patch.tab !== undefined && patch.tab !== tab) {
      const { slot, who, cart, note, cat } = { ...this.data, ...patch }
      getApp().shared = { slot, who, cart, note, cat }
      wx.redirectTo({ url: '/pages/' + names[patch.tab] })
      return
    }
    demo().refresh.call(this, patch)
  }
  return p
}
