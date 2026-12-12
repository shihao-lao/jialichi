const { api, unique } = require('./api')
const { toggle, aggregate, day, calendar } = require('../domain/meal')
const { render } = require('./dishes')
const { confirmAction } = require('./members')
function drafts() {
  const app = getApp()
  return app.drafts || (app.drafts = {})
}
function draft(p, patch) {
  const s = p.data
  drafts()[p.key] = {
    cart: s.cart,
    note: s.note,
    version: s.orderVersion,
    ...patch
  }
}
async function sync(
  p,
  slot = p.data.slot,
  force = false,
  selectedDate = p.data.date || getApp().mealDate
) {
  const dates = calendar(selectedDate)
  const date = dates.date,
    base = p.base,
    s = p.data
  const meal = await api(base + '/meals/' + date + '/' + slot)
  if (p.closed || p.base !== base) return
  const stamp = new Date().toTimeString().slice(0, 8)
  const key = [s.uid, p.fid, date, slot, meal.id].join(':')
  if (
    !force &&
    key === p.key &&
    s.today === dates.today &&
    s.version === meal.version &&
    s.chef === meal.chef
  ) {
    p.setData({ stamp, error: '' })
    return
  }
  const status = ['OPEN', 'PREPARING', 'READY'].indexOf(meal.status)
  const mine = meal.orders.find((o) => o.uid === s.uid)
  const choice = drafts()[key]
  if (status || (choice && choice.version !== meal.orderVersion))
    delete drafts()[key]
  const saved = drafts()[key]
  const cart = status
    ? []
    : saved
      ? saved.cart
      : mine
        ? mine.items.filter((x) => x.live).map((x) => x.id)
        : []
  const list = aggregate({
    orders: meal.orders,
    status,
    chosen: meal.final.map((x) => x.id)
  })
  for (const item of list) {
    item.namesText = item.names.join('、')
    if (!status && !item.live) item.selected = false
  }
  const changed = p.key === key && s.version !== meal.version
  p.key = key
  getApp().slot = slot
  getApp().mealDate = date
  render(p, {
    slot,
    ...dates,
    round: meal.round || 1,
    history: meal.history || [],
    historyCount: (meal.history || []).length,
    cart,
    note: saved ? saved.note : mine ? mine.note : '',
    status,
    list,
    final: meal.final,
    phase: ['点单中', '准备中', '开饭啦'][status],
    version: meal.version,
    orderVersion: meal.orderVersion,
    mine: !!mine,
    orders: meal.orders,
    orderCount: meal.orders.length,
    notes: meal.orders.filter((o) => o.note),
    mealId: meal.id,
    stamp,
    error: '',
    chef: meal.chef,
    modal: ''
  })
  if (changed && !force)
    wx.showToast({ title: '点单有更新，请复核', icon: 'none' })
}
async function handle(p, a, v) {
  const s = p.data
  if (!p.key || day() !== s.today) return sync(p, s.slot, true)
  if (a === 'date') return sync(p, s.slot, true, v)
  if (a === 'slot') return sync(p, Number(v))
  if (a === 'pick' && !s.status) {
    const cart = toggle(s.cart, v)
    draft(p, { cart })
    return render(p, { cart })
  }
  if (a === 'choose' && s.chef && !s.status) {
    return p.setData({
      list: s.list.map((x) =>
        x.id === v && x.live ? { ...x, selected: !x.selected } : x
      )
    })
  }
  const root = p.base + '/meals/' + s.mealId
  if (a === 'next' || a === 'reopen') {
    if (!s.chef) return
    await api(root + '/' + a, 'POST', { mealVersion: s.version })
    delete drafts()[p.key]
  } else if (a === 'submit' || a === 'cancel') {
    const cancel = a === 'cancel'
    if (cancel && !(await confirmAction('撤回本餐点单？'))) return
    if (!cancel && !s.picked.length) return
    const payload = {
      ids: s.picked.map((x) => x.id),
      note: s.note,
      orderVersion: s.orderVersion
    }
    const signature = JSON.stringify([p.key, a, payload])
    if (p.signature !== signature) {
      p.signature = signature
      p.request = unique()
    }
    await api(
      root + '/orders/me',
      cancel ? 'DELETE' : 'PUT',
      payload,
      p.request
    )
    delete drafts()[p.key]
    if (!cancel) return wx.redirectTo({ url: '/pages/table' })
  } else if (a === 'confirm') {
    const selected = s.list.filter((x) => x.selected)
    if (!selected.length) throw new Error('至少选一道菜')
    if (
      !(await confirmAction(
        selected.map((x) => x.name).join('、') + '。确认后停止点单。'
      ))
    )
      return
    await api(root + '/confirm', 'POST', {
      ids: selected.map((x) => x.id),
      mealVersion: s.version
    })
  } else if (a === 'done')
    await api(root + '/ready', 'POST', { mealVersion: s.version })
  await sync(p, s.slot, true)
}
module.exports = { draft, sync, handle }
