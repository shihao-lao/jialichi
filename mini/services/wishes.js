const { api } = require('./api')
async function refreshWishes(p) {
  const base = p.base
  const wishes = await api(base + '/wishes')
  if (!p.closed && p.base === base)
    p.setData({ wishes, wishCount: wishes.length })
}
async function wishAction(page, a, v) {
  const s = page.data
  if (a === 'suggest')
    return page.setData({ modal: 'wish', wishName: '', wishNote: '' })
  if (a === 'sendWish') {
    const name = s.wishName.trim()
    if (!name) throw new Error('请填写想吃的菜名')
    await api(page.base + '/wishes', 'POST', { name, note: s.wishNote })
    page.setData({ modal: '', error: '' })
  } else if (a === 'adopt' && s.chef) {
    const w = s.wishes.find((x) => x.id === v)
    return page.setData({
      modal: 'dish',
      form: { wishId: v, name: w.name, desc: '', c: 1, time: '', live: true }
    })
  } else if (a === 'decline' && s.chef)
    await api(page.base + '/wishes/' + v + '/decline', 'POST')
  await refreshWishes(page)
}
module.exports = { refreshWishes, wishAction }
