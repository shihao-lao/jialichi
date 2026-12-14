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
    page.setData({ shareToken: result.token, shareId: result.id })
  } else if (a === 'apply' || a === 'inspect') {
    const token = page.query.invite
    let invite
    try {
      invite = await api('/join-requests', 'POST', {
        token,
        apply: a === 'apply'
      })
    } catch (e) {
      if (![400, 404, 409].includes(e.status)) throw e
      page.query.invite = ''
      page.setData({
        invite: null,
        inviteError:
          {
            INVITE_REVOKED: '邀请已撤销，请家人重新分享。',
            INVITE_EXPIRED: '邀请已过期，请家人重新分享。',
            HAS_FAMILY: '请先退出当前家庭，再加入其他家庭。'
          }[e.errorCode] || '邀请无效，请家人重新分享。'
      })
      return
    }
    if (page.closed) return
    if (invite.joined) {
      return wx.redirectTo({ url: '/pages/menu' })
    }
    if (invite.state === 'pending') page.query.invite = ''
    page.setData({ invite, inviteError: '' })
    return
  } else if (a === 'revoke') {
    await api(base + '/invites/' + v, 'DELETE')
    if (page.data.shareId === v) page.setData({ shareToken: '', shareId: '' })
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
