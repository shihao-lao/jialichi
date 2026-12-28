function day(d = new Date()) {
  const cn = new Date(d.getTime() + 8 * 3600000)
  return cn.toISOString().slice(0, 10)
}
function shiftDate(id, by) {
  return new Date(Date.parse(id) + by * 86400000).toISOString().slice(0, 10)
}
function calendar(selected, now = new Date()) {
  const today = day(now)
  const tomorrow = day(new Date(now.getTime() + 86400000))
  const future = selected === tomorrow
  const date = future ? tomorrow : today
  const weekday = '日一二三四五六'[new Date(date).getUTCDay()]
  return {
    shortDate:
      Number(date.slice(5, 7)) +
      '月' +
      Number(date.slice(8)) +
      '日  星期' +
      weekday,
    today,
    tomorrow,
    date: future ? tomorrow : today,
    future,
    dateLabel: future ? '明天' : '今天'
  }
}
function archive(meal, who) {
  const menu = (meal.final || aggregate(meal).filter((x) => x.selected))
    .map((x) => x.name)
    .join('、')
  return {
    menu,
    round: meal.round || 1,
    details: meal.orders
      .filter((o) => who === 2 || o.uid === 'demo-' + who)
      .map(
        (o) =>
          o.name +
          ' · ' +
          o.items.map((d) => d.name).join('、') +
          (o.note ? '（' + o.note + '）' : '')
      )
      .join('\n')
  }
}
function toggle(cart, id) {
  return cart.includes(id) ? cart.filter((i) => i !== id) : cart.concat(id)
}
function hasChanges(order, cart, note) {
  if (!order) return cart.length > 0
  return (
    (order.note || '') !== note.trim() ||
    order.items.length !== cart.length ||
    order.items.some((item) => !cart.includes(item.id))
  )
}
function aggregate({ orders, status, chosen }) {
  const list = []
  for (const order of orders) {
    for (const dish of order.items) {
      let row = list.find((x) => x.id === dish.id)
      if (!row) {
        row = {
          ...dish,
          names: [],
          selected: !status || chosen.includes(dish.id)
        }
        list.push(row)
      }
      row.names.push(order.name)
      row.peopleCount = row.names.length
      row.namesText = row.names.join('、')
    }
  }
  return list
}
function replaceOrder(orders, order) {
  return [...orders.filter((o) => o.uid !== order.uid), order]
}
function canAdvance(status, next) {
  return (status === 0 && next === 1) || (status === 1 && next === 2)
}
module.exports = {
  hasChanges,
  day,
  shiftDate,
  calendar,
  archive,
  toggle,
  aggregate,
  replaceOrder,
  canAdvance
}
