const dishes = [
  ['外婆红烧肉', 1, 50, '浓油赤酱，软糯入味'],
  ['番茄炒蛋', 2, 10, '酸甜开胃，鸡蛋滑嫩'],
  ['蒜蓉小青菜', 2, 8, '大火快炒，清脆爽口'],
  ['玉米排骨汤', 3, 60, '玉米清甜，汤鲜肉嫩'],
  ['鲜肉锅贴', 4, 25, '底脆馅香，趁热吃'],
  ['宫保鸡丁', 1, 20, '微辣，配酥脆花生米'],
  ['什锦蛋炒饭', 4, 12, '粒粒分明，葱香十足'],
  ['手工鲜肉包', 4, 40, '松软多汁'],
  ['皮蛋瘦肉粥', 4, 35, '细火慢熬，绵软鲜香']
].map(([name, c, time, desc], id) => ({
  name,
  c,
  time,
  desc,
  id: id + 1,
  live: true,
  img: '/assets/dishes/' + id + '.jpg'
}))

// The original simulator menu uses these additional twelve names.
const previousMenu = [
  ['红烧排骨', 1, 55, '小火慢炖，收汁后撒芝麻'],
  ['清蒸鲈鱼', 1, 18, '姜丝去腥，蒸鱼豉油另放'],
  ['青椒肉丝', 1, 15, '用甜椒，孩子也能吃'],
  ['蒜蓉西兰花', 2, 10, '焯水后大火快炒'],
  ['醋溜土豆丝', 2, 12, '酸脆爽口，不放辣椒'],
  ['香菇油菜', 2, 12, '鲜香菇配小油菜'],
  ['番茄蛋花汤', 3, 10, '番茄炒出汁再加水'],
  ['冬瓜排骨汤', 3, 60, '清炖，出锅前放盐'],
  ['紫菜虾皮汤', 3, 8, '虾皮有咸味，少放盐'],
  ['葱花鸡蛋饼', 4, 15, '薄饼配小葱，早餐吃'],
  ['扬州炒饭', 4, 18, '鸡蛋、青豆和胡萝卜丁'],
  ['香菇鸡丝面', 4, 20, '清汤细面，鸡丝铺在上面']
].map(([name, c, time, desc], i) => ({
  name,
  c,
  time,
  desc,
  img: '/assets/dishes/' + (i + 9) + '.jpg'
}))
const gallery = [...dishes, ...previousMenu]

function installSamples(home, people, date) {
  if (!home.galleryInstalled) {
    for (const dish of home.dishes) {
      const sample = previousMenu.find((item) => item.name === dish.name)
      if (sample && !dish.img) dish.img = sample.img
    }
    home.galleryInstalled = true
  }
  if (home.samplesInstalled) return
  // A previous browser build used virtual media paths. Keep user photos intact.
  for (const dish of home.dishes) {
    const old = /^\/sample\/([0-8])$/.exec(dish.img || '')
    if (old) dish.img = dishes[Number(old[1])].img
  }
  const menu = dishes.map((sample) => {
    const existing = home.dishes.find((d) => d.name === sample.name)
    if (existing) {
      if (!existing.img) existing.img = sample.img
      return existing
    }
    const dish = { ...sample }
    while (home.dishes.some((d) => d.id === dish.id)) dish.id += dishes.length
    home.dishes.push(dish)
    return dish
  })
  home.samplesInstalled = true
  home.sampleDate = date
  if (!Object.keys(home.meals).length && menu.every((d) => d.live)) {
    home.meals = sampleMeals(menu, people, date)
  }
}
function sampleMeals(dishes, people, date) {
  const order = (who, ids, note = '') => ({
    uid: 'demo-' + who,
    name: people[who],
    note,
    items: ids.map((i) => ({ id: dishes[i].id, name: dishes[i].name }))
  })
  const meal = (...orders) => ({ orders, status: 0, chosen: [] })
  const meals = {
    [date + '早餐']: meal(order(0, [7, 8])),
    [date + '午餐']: meal(order(1, [5, 6]), order(0, [4])),
    [date + '晚餐']: meal(
      order(0, [0, 1, 3], '红烧肉少放点糖呀'),
      order(1, [0, 2])
    )
  }

  return meals
}
module.exports = { dishes, gallery, installSamples }
