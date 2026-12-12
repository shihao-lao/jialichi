const { api } = require('./api')
function confirmAction(content) {
  return new Promise((resolve) =>
    wx.showModal({
      title: '请确认',
      content,
      success: (r) => resolve(r.confirm),
      fail: () => resolve(false)
    })
  )
}
async function members(page, a, v) {
  const base = page.base
  if (a === 'nickname') await api('/me', 'PATCH', { name: page.data.nickname })
  else if (a === 'invite') {
    const result = await api(base + '/invites', 'POST')
    page.setData({ shareToken: result.token })
  } else if (a === 'apply' || a === 'inspect') {
    const invite = await api('/join-requests', 'POST', {
      token: page.query.invite,
      apply: a === 'apply'
    })
    if (invite.joined) {
      wx.setStorageSync('active', invite.id)
      return wx.redirectTo({ url: '/pages/menu' })
    }
    page.setData({ invite })
    return
  } else if (a === 'revoke') {
    await api(base + '/invites/' + v, 'DELETE')
    page.setData({ shareToken: '' })
  } else if (a === 'approve' || a === 'reject')
    await api(base + '/join-requests/' + v, 'PATCH', {
      approve: a === 'approve'
    })
  else if (['admin', 'chef', 'member', 'remove'].includes(a)) {
    if (
      !(await confirmAction(
        {
          admin: '转让管理权',
          chef: '设为厨师',
          member: '改为家人',
          remove: v === page.data.uid ? '退出家庭' : '移除成员'
        }[a] + '？'
      ))
    )
      return
    await api(base + '/members/' + v, 'PATCH', { role: a })
    if (v === page.data.uid) getApp().drafts = {}
  } else return
  await page.load()
}
module.exports = { members, confirmAction }
