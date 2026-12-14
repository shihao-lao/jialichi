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
    dishCount: dishes.length
  })
}
async function fetchDishes(page) {
  const base = page.base
  const dishes = await api(base + '/dishes')
  if (page.closed || page.base !== base) return
  const images = new Map(
    page.data.dishes
      .filter((d) => d.asset && d.img)
      .map((d) => [d.asset, d.img])
  )
  for (const d of dishes) {
    if (images.has(d.asset)) d.img = images.get(d.asset)
  }
  render(page, { dishes })
  for (const d of dishes) {
    if (page.closed || base !== page.base) return
    if (d.asset && !d.img) {
      let img
      try {
        img = await api(base + '/assets/' + d.asset)
      } catch (e) {
        // A missing thumbnail must not block the meal. Never swallow revoked access.
        if (e.status === 404 || e.status >= 500) continue
        if (e.offline) break
        throw e
      }
      if (page.closed || base !== page.base) return
      d.img = img.image
      for (const key of ['menu', 'dishes']) {
        const i = page.data[key].findIndex((x) => x.id === d.id)
        if (i >= 0) page.setData({ [key + '[' + i + '].img']: img.image })
      }
    }
  }
}
function action(page, a, v) {
  const s = page.data,
    d = s.dishes.find((x) => x.id === v)
  if (a === 'cat') return render(page, { cat: Number(v) })
  if (a === 'edit')
    return page.setData({
      modal: 'dish',
      form: d ? { ...d } : { c: 1, name: '', desc: '', time: '', live: true }
    })
  if (a === 'kind') return page.setData({ 'form.c': Number(v) })
  if (a === 'clear')
    return page.setData({ 'form.img': '', 'form.asset': null, 'form.temp': '' })
  if (a === 'photo')
    return wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      success: (r) => {
        wx.compressImage({
          src: r.tempFiles[0].tempFilePath,
          quality: 70,
          compressedWidth: 800,
          success: (f) =>
            page.setData({
              'form.temp': f.tempFilePath,
              'form.img': f.tempFilePath
            }),
          fail: () => wx.showToast({ title: '压缩失败', icon: 'none' })
        })
      }
    })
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
