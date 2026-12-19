const { installSamples } = require('../services/samples')
const { day } = require('../domain/meal')
const categories = ['全部', '荤菜', '素菜', '汤羹', '主食']
const key = 'jlc-v1'
function family(name) {
  return { name, dishes: [], meals: {}, wishes: [] }
}
function load(people) {
  const data = wx.getStorageSync(key) || {
    active: 0,
    homes: [family('幸福小家')]
  }
  const home = data.homes[data.active]
  if (!home.samplesInstalled || !home.galleryInstalled) {
    installSamples(home, people, day())
    // Still show the bundled menu if device storage is temporarily full.
    try {
      persist(data)
    } catch {
      wx.showToast({ title: '本机空间不足，示例菜单未保存', icon: 'none' })
    }
  }
  return data
}
function persist(data) {
  wx.setStorageSync(key, data)
}
module.exports = { categories, family, load, persist }
