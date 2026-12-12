const categories = ['全部', '荤菜', '素菜', '汤羹', '主食']
const key = 'jlc-v1'
function family(name) {
  return { name, dishes: [], meals: {}, wishes: [] }
}
function load() {
  return wx.getStorageSync(key) || { active: 0, homes: [family('幸福小家')] }
}
function persist(data) {
  wx.setStorageSync(key, data)
}
module.exports = { categories, family, load, persist }
