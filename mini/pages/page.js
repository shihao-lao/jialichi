const demo = require('./demo')
const names = ['menu', 'table', 'kitchen', 'family']
module.exports = (tab) => {
  if (require('../config').baseUrl) return require('./online')(tab)
  const p = require('../services/profile')(demo())
  const refresh = p.refresh
  const tap = p.tap
  p.tap = function (e) {
    const { a } = e.currentTarget.dataset
    if (this.data.photoBusy) {
      if (['store', 'clear', 'photo'].includes(a)) return
      if (a === 'open') this.setData({ photoBusy: false })
    }
    if (e.currentTarget.dataset.a === 'photo' && this.data.chef)
      return require('../services/photo')(this)
    if (e.currentTarget.dataset.a === 'edit') this.setData({ photoError: '' })
    return tap.call(this, e)
  }
  const load = p.onLoad
  p.onLoad = function () {
    const app = getApp()
    const shared = app.shared
    delete app.shared
    this.resume = !!shared
    this.keepDraft = !!shared && !shared.restoreOrder
    this.setData({ ...shared, tab })
    load.call(this)
    this.keepDraft = false
  }
  p.onShow = function () {
    if (this.data.ready) this.refresh()
  }
  p.refresh = function (patch = {}) {
    if (patch.tab !== undefined && patch.tab !== tab) {
      const { slot, who, cart, note, cat, date, logDate } = {
        ...this.data,
        ...patch
      }
      getApp().shared = {
        slot,
        who,
        cart,
        note,
        cat,
        date,
        logDate,
        restoreOrder: !!patch.restoreOrder
      }
      wx.redirectTo({ url: '/pages/' + names[patch.tab] })
      return
    }
    refresh.call(this, patch)
  }
  return p
}
