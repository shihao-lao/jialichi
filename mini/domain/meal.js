function day(d = new Date()) {
  const cn = new Date(d.getTime() + 8 * 3600000)
  return cn.toISOString().slice(0, 10)
}
function toggle(cart, id) {
  return cart.includes(id) ? cart.filter((i) => i !== id) : cart.concat(id)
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
module.exports = { day, toggle, aggregate, replaceOrder, canAdvance }
