const categories = ['全部', '荤菜', '素菜', '汤羹', '主食']
const key = 'jlc-v1'
const seed = [
  ['外婆红烧肉', 1, '小火慢炖，配米饭刚刚好', 45],
  ['番茄炒蛋', 2, '酸甜多汁，鸡蛋嫩滑', 10],
  ['葱香鸡腿', 1, '煎至金黄，撒一把小葱', 25],
  ['青菜豆腐汤', 3, '清淡鲜甜，暖胃又暖心', 15],
  ['蒜蓉小青菜', 2, '大火快炒，清脆爽口', 8],
  ['黄金蛋炒饭', 4, '粒粒分明，葱香十足', 12]
].map(([name, c, desc, time], i) => ({
  id: i + 1,
  name,
  c,
  desc,
  time,
  img: '/assets/' + i + '.svg',
  live: true
}))
function family(name, dishes = []) {
  return { name, dishes, meals: {} }
}

function load() {
  return (
    wx.getStorageSync(key) || { active: 0, homes: [family('幸福小家', seed)] }
  )
}
function persist(data) {
  wx.setStorageSync(key, data)
}
module.exports = { categories, family, load, persist }
