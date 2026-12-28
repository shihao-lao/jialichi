const { api, unique } = require('./api')
const {
  toggle,
  aggregate,
  day,
  calendar,
  hasChanges
} = require('../domain/meal')
const { refreshWishes } = require('./wishes')
const { render, fetchDishes } = require('./dishes')
const { confirmAction } = require('./members')
// Load only the thumbnails used on this table. A slow photo must not delay ordering.
async function tablePhotos(page, list) {
  const valid = () =>
    !page.closed && page.photoList === list && page.data.tab === 1
  const dishes = await api(page.base + '/dishes')
  if (!valid()) return
  const images = new Map()
  for (const [index, row] of list.entries()) {
    const asset = dishes.find((d) => d.id === row.id)?.asset
    if (!asset) continue
    let img = page.tableImages?.get(asset)
    if (!img) {
      try {
        img = (await api(page.base + '/assets/' + asset)).image
      } catch (error) {
        if (error.status === 404 || error.status >= 500) continue
        throw error
      }
    }
    if (!valid()) return
    images.set(asset, img)
    page.setData({ ['list[' + index + '].img']: img })
  }
  page.tableImages = images
}
function now(page) {
  return new Date(Date.now() + (page.clockOffset || 0))
}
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
  const { cart, note } = drafts()[p.key]
  const mine = s.orders.find((o) => o.uid === s.uid)
  const dirty = hasChanges(mine, cart, note)
  if (!dirty && !note.trim() && !cart.length) delete drafts()[p.key]
  return dirty
}
async function sync(
  p,
  slot = p.data.slot,
  force = false,
  selectedDate = p.data.date || getApp().mealDate,
  keepCart = false
) {
  const seq = (p.syncSeq = (p.syncSeq || 0) + 1)
  const dates = calendar(selectedDate, now(p))
  const date = dates.date,
    base = p.base,
    s = p.data
  const meal = await api(base + '/meals/' + date + '/' + slot)
  if (p.closed || p.base !== base || seq !== p.syncSeq) return
  const stamp = new Date().toTimeString().slice(0, 8)
  const key = [s.uid, p.fid, date, slot, meal.id].join(':')
  const roleLost = meal.role === 'member' && s.chef
  if (roleLost) p.restrictRole(meal.role)
  if (
    !force &&
    !roleLost &&
    key === p.key &&
    s.today === dates.today &&
    s.version === meal.version &&
    s.chef === meal.chef
  ) {
    if (s.tab === 0 && !s.chef) await refreshWishes(p)
    if (p.closed || p.base !== base || seq !== p.syncSeq) return
    p.setData({ stamp, error: '' })
    return
  }
  if (
    s.tab === 0 &&
    p.key &&
    (roleLost ||
      key !== p.key ||
      s.version !== meal.version ||
      s.chef !== meal.chef)
  ) {
    await fetchDishes(p)
    if (p.closed || p.base !== base || seq !== p.syncSeq) return
    await refreshWishes(p)
    if (p.closed || p.base !== base || seq !== p.syncSeq) return
  }
  const status = ['OPEN', 'PREPARING', 'READY'].indexOf(meal.status)
  const mine = meal.orders.find((o) => o.uid === s.uid)
  const choice = drafts()[key]
  if (status || (choice && choice.version !== meal.orderVersion))
    delete drafts()[key]
  const saved = drafts()[key]
  const available = new Set(s.dishes.filter((d) => d.live).map((d) => d.id))
  const cart = status
    ? []
    : saved
      ? saved.cart.filter((id) => available.has(id))
      : mine
        ? mine.items.filter((x) => x.live).map((x) => x.id)
        : []
  const removed = saved && s.tab === 0 && saved.cart.length !== cart.length
  if (saved && s.tab === 0) saved.cart = cart
  const same = p.key === key
  const previous =
    same && !status && s.chef && meal.chef && !s.status ? s.list : []
  const list = aggregate({
    orders: meal.orders,
    status,
    chosen: meal.final.map((x) => x.id)
  })
  for (const item of list) {
    if (!status && meal.chef && item.currentName) item.name = item.currentName
    const prior = previous.find((x) => x.id === item.id && x.live)
    if (prior) item.selected = prior.selected
    item.namesText = item.names.join('、')
    if (!status && !item.live) item.selected = false
  }
  const changed = p.key === key && s.version !== meal.version
  const notice = removed
    ? '部分菜品已下架，请核对'
    : same && status && !s.status
      ? '本轮已截止，请查看首页'
      : same && !status && s.status
        ? '已重新开放点单'
        : !same && p.key && s.date === date && slot === s.slot
          ? '新一轮已开始'
          : changed && !force
            ? '点单有更新，请复核'
            : ''
  p.key = key
  const note = saved ? saved.note : mine ? mine.note : ''
  getApp().slot = slot
  getApp().mealDate = date
  render(p, {
    ...(roleLost ? { ready: true } : {}),
    slot,
    ...dates,
    round: meal.round || 1,
    history: meal.history || [],
    historyCount: (meal.history || []).length,
    cart,
    note,
    dirty: !status && s.tab === 0 && hasChanges(mine, cart, note),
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
    admin: meal.role === 'admin',
    modal:
      keepCart &&
      same &&
      !status &&
      cart.length &&
      s.orderVersion === meal.orderVersion
        ? 'cart'
        : ''
  })
  p.photoList = list
  if (s.tab === 1 && list.length)
    tablePhotos(p, list).catch((e) => {
      if ([401, 403].includes(e.status) && p.photoList === list)
        p.run(() => {
          if (p.photoList === list) throw e
        }, 'thumbnail')
      // Orders and meal status remain usable without optional images.
    })
  if (notice) wx.showToast({ title: notice, icon: 'none' })
}
function submitted(p) {
  if (p.closed) return
  getApp().receipt = { id: p.data.mealId, round: p.data.round }
  return wx.redirectTo({
    url: p.data.elder ? '/pages/table?table=1' : '/pages/table'
  })
}
async function reconcile(p, attempt) {
  const { date, slot, mealId } = p.data
  if (calendar(date, now(p)).date !== date) {
    delete getApp().attempts[p.key]
    delete drafts()[p.key]
    await sync(p, slot, true)
    if (!p.closed)
      wx.showToast({ title: '日期已变化，昨日点单未核实', icon: 'none' })
    return true
  }
  const meal = await api(p.base + '/meals/' + date + '/' + slot)
  if (p.closed) return true
  if (
    meal.id === mealId &&
    meal.status === 'OPEN' &&
    meal.orderVersion === attempt.payload.orderVersion
  ) {
    attempt.unknown = false
    return false
  }
  const mine = meal.orders.find((o) => o.uid === p.data.uid)
  const { note, ids } = attempt.payload
  const matched =
    meal.id === mealId &&
    meal.orderVersion === attempt.payload.orderVersion + 1 &&
    (attempt.cancel
      ? !mine
      : mine &&
        mine.note === note &&
        mine.items.length === ids.length &&
        mine.items.every((i) => ids.includes(i.id)))
  delete getApp().attempts[p.key]
  if (matched && !attempt.cancel) {
    delete drafts()[p.key]
    submitted(p)
  } else {
    await sync(p, slot, true)
    wx.showToast({
      title: matched ? '已撤单' : '点单已更新，请核对',
      icon: 'none'
    })
  }
  return true
}
async function handle(p, a, v) {
  const s = p.data
  if (!p.key || day(now(p)) !== s.today) return sync(p, s.slot, true)
  if (a === 'date') return sync(p, s.slot, true, v)
  if (a === 'slot') return sync(p, Number(v))
  if (s.status && ['pick', 'submit', 'cancel', 'confirm', 'choose'].includes(a))
    return
  if (a === 'pick' && !s.status) {
    if (!s.dishes.some((d) => d.id === v && d.live)) return
    const cart = toggle(s.cart, v)
    const dirty = draft(p, { cart })
    return render(p, { cart, dirty, modal: cart.length ? s.modal : '' })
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
    const payload = cancel
      ? { orderVersion: s.orderVersion }
      : {
          ids: s.picked.map((x) => x.id),
          note: s.note.trim(),
          orderVersion: s.orderVersion
        }
    const app = getApp()
    const attempts = app.attempts || (app.attempts = {})
    const pending = attempts[p.key]
    if (pending?.unknown && (await reconcile(p, pending))) return
    const signature = JSON.stringify([p.key, a, payload])
    if (pending?.signature !== signature)
      attempts[p.key] = { signature, payload, cancel, id: unique() }
    const attempt = attempts[p.key]
    try {
      await api(
        root + '/orders/me',
        cancel ? 'DELETE' : 'PUT',
        payload,
        attempt.id
      )
    } catch (e) {
      if (e.offline || e.status >= 500) {
        attempt.unknown = true
        if (await reconcile(p, attempt)) return
        throw new Error('尚未收到点单，请重试')
      }
      if (e.status !== 409 && e.status !== 422) throw e
      await sync(p, s.slot, true)
      if (!p.closed)
        wx.showToast({
          title:
            e.status === 422 ? '菜品已变化，请重新选菜' : '点单已变化，请核对',
          icon: 'none'
        })
      return
    }
    delete drafts()[p.key]
    delete attempts[p.key]
    if (!cancel) return submitted(p)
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
  const title = {
    done: '已开饭',
    next: '已开启新一轮',
    reopen: '已重新开放点单',
    confirm: '菜单已确认',
    cancel: '已撤单'
  }[a]
  if (title && !p.closed) wx.showToast({ title, icon: 'none' })
}
module.exports = { draft, sync, handle, reconcile }
