const { refreshWishes } = require('./wishes')
const { api, unique } = require('./api')
const categories = ['全部', '荤菜', '素菜', '汤羹', '主食']
function render(page, patch = {}) {
  const { cart = [], dishes, cat } = Object.assign({}, page.data, patch)
  const all = dishes.map((d) => ({
    ...d,
    kind: categories[d.c],
    picked: cart.includes(d.id)
  }))
  const menu = all.filter((d) => d.live && (!cat || cat === d.c))
  const picked = all.filter((d) => d.live && d.picked)
  page.setData({
    ...patch,
    categories,
    menu,
    picked,
    menuCount: menu.length,
    pickedCount: picked.length,
    liveCount: all.filter((d) => d.live).length,
    dishCount: dishes.length
  })
}
async function fetchDishes(page) {
  const base = page.base
  const dishes = await api(base + '/dishes')
  if (page.closed || page.base !== base) return
  // Keep photo bytes out of menu/cart updates. A photo is sent to the view once.
  const keys = new Set()
  for (const d of dishes) {
    if (!d.asset) continue
    d.photoKey = 'a' + d.asset.replace(/-/g, '')
    keys.add(d.photoKey)
  }
  for (const key of Object.keys(page.data.photos)) {
    if (!keys.has(key) && page.data.photos[key])
      page.setData({ ['photos.' + key]: '' })
  }
  render(page, { dishes })
  // Keep just one queue per family. Polls replace queued work, never wait for it.
  const queue = page.thumbnails || (page.thumbnails = { active: false })
  queue.items = dishes.filter((d) => d.asset && !page.data.photos[d.photoKey])
  if (!queue.active) loadPhotos(page, queue)
}
async function loadPhotos(page, queue) {
  queue.active = true
  const base = page.base
  const valid = () =>
    !page.closed && page.base === base && page.thumbnails === queue
  try {
    while (valid() && queue.items.length) {
      const { asset, photoKey } = queue.items.shift()
      if (page.data.photos[photoKey]) continue
      let img
      try {
        img = await api(base + '/assets/' + asset)
      } catch (e) {
        if (!valid() || e.stale || e.offline) return
        if (e.status === 401 || e.status === 403) {
          page.run(() => {
            if (valid()) throw e
          }, 'thumbnail')
          return
        }
        continue
      }
      if (!valid() || !page.data.dishes.some((d) => d.asset === asset)) continue
      const patch = { ['photos.' + photoKey]: img.image }
      const { form, modal } = page.data
      if (modal === 'dish' && form.asset === asset && !form.temp && !form.img)
        patch['form.img'] = img.image
      page.setData(patch)
    }
  } finally {
    queue.active = false
  }
}
function action(page, a, v) {
  const s = page.data,
    d = s.dishes.find((x) => x.id === v)
  if (a === 'cat') {
    wx.pageScrollTo?.({ scrollTop: 0, duration: 0 })
    return render(page, { cat: Number(v) })
  }
  if (a === 'edit')
    return page.setData({
      modal: 'dish',
      photoBusy: false,
      photoError: '',
      form: d
        ? { ...d, img: s.photos[d.photoKey] || '' }
        : { c: 1, name: '', desc: '', time: '', live: true }
    })
  if (a === 'kind') return page.setData({ 'form.c': Number(v) })
  if (a === 'clear')
    return page.setData({ 'form.img': '', 'form.asset': null, 'form.temp': '' })
  if (a === 'photo') return require('./photo')(page)
  return save(page, a === 'live' ? { ...d, live: !d.live } : s.form)
}
async function save(page, form) {
  let { id, name, c, desc, time, asset, live, version, temp } = form
  if (!name?.trim()) throw new Error('请填写菜名')
  const base = page.base
  const attempt = page.dishAttempt || (page.dishAttempt = {})
  if (temp !== attempt.temp) {
    attempt.temp = temp
    attempt.asset = null
    attempt.uploadId = unique()
  }
  if (temp && !attempt.asset) {
    const image = await new Promise((resolve, reject) =>
      wx.getFileSystemManager().readFile({
        filePath: temp,
        encoding: 'base64',
        success: (f) => resolve(f.data),
        fail: () => reject(new Error('请重新选择图片'))
      })
    )
    if (image.length > 1400000) throw new Error('图片过大，请换小图')
    if (page.closed || page.base !== base) return
    attempt.asset = (
      await api(base + '/assets', 'POST', { image }, attempt.uploadId)
    ).id
  }
  if (page.closed || page.base !== base) return
  if (temp) asset = attempt.asset
  const path = base + '/dishes' + (id ? '/' + id : '')
  const payload = {
    name,
    c,
    desc,
    time,
    asset,
    live,
    version,
    wishId: form.wishId
  }
  const signature = JSON.stringify([path, payload])
  if (attempt.signature !== signature) {
    attempt.signature = signature
    attempt.requestId = unique()
  }
  await api(path, id ? 'PATCH' : 'POST', payload, attempt.requestId)
  if (page.closed || page.base !== base) return
  page.dishAttempt = null
  page.setData({ modal: '', error: '' })
  await fetchDishes(page)
  await refreshWishes(page)
}
module.exports = { fetchDishes, action, render }
