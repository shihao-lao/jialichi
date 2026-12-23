const { api, unique } = require('./api')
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
  if (a === 'nickname') {
    const name = page.data.nickname.trim()
    if (!name) throw new Error('请填写昵称')
    await api('/me', 'PATCH', { name })
  } else if (a === 'invite') {
    if (!page.data.canInvite || !page.data.chef || !page.fid) return
    page.setData({ invitePanel: true, shareError: '' })
    // Only the create response has a token. Keep it off the view and storage.
    if (!page.card) {
      const id = page.inviteRequest || unique()
      page.inviteRequest = id
      try {
        const result = await api(base + '/invites', 'POST', {}, id)
        if (page.closed || page.base !== base) return
        page.inviteRequest = null
        if (!result?.id || !result.token) throw new Error('未收到邀请，请重试')
        page.card = result
      } catch (e) {
        if (!e.offline && !(e.status >= 500)) page.inviteRequest = null
        throw e
      }
    }
    await page.load()
    if (!page.closed && page.data.canInvite && !page.data.shareId)
      page.setData({ shareError: '邀请已失效，请重新邀请。' })
    return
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
            FAMILY_FULL: '这个家庭人数已满，请联系家庭管理员。',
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
    const card = page.data.invites.find((item) => item.id === v)
    if (!card || !page.data.chef) return
    if (
      !(await confirmAction(
        '撤销' +
          (card.until ? '将于 ' + card.until + ' 到期的' : '这张') +
          '邀请？通过这张卡片提交的待审批申请也会失效。'
      )) ||
      page.closed ||
      page.base !== base
    )
      return
    await api(base + '/invites/' + v, 'DELETE')
    if (page.closed || page.base !== base) return
    if (page.card?.id === v) {
      page.card = null
      page.setData({ shareId: '', shareUntil: '', invitePanel: false })
    }
    const invites = page.data.invites.filter((i) => i.id !== v)
    page.setData({ invites, inviteCount: invites.length })
  } else if (a === 'approve' || a === 'reject') {
    if (
      !page.data.admin ||
      !page.data.pending.some((request) => request.id === v)
    )
      return
    if (a === 'approve' && !page.data.canInvite) return
    await api(base + '/join-requests/' + v, 'PATCH', {
      approve: a === 'approve'
    })
  } else if (['admin', 'chef', 'member', 'remove'].includes(a)) {
    const { members, uid, admin, home } = page.data
    const person = members.find((m) => m.uid === v)
    const self = uid === v
    if (!person || (self ? admin || a !== 'remove' : !admin)) return
    const prompt = {
      admin:
        '将「' +
        home +
        '」的管理权转让给「' +
        person.name +
        '」？转让后你将不再是管理员。',
      chef:
        '将「' +
        person.name +
        '」设为大厨？对方可以管理菜单、查看家人的点单和留言。',
      member: '将「' + person.name + '」改为普通家人？对方将无法再管理菜单。',
      remove: self
        ? '退出「' + home + '」？再次加入需要家人重新邀请。'
        : '将「' + person.name + '」移出「' + home + '」？'
    }[a]
    if (!(await confirmAction(prompt)) || page.closed || page.base !== base)
      return
    await api(base + '/members/' + v, 'PATCH', { role: a })
    if (page.closed || page.base !== base) return
    page.setData({ managingUid: '' })
    if (v === page.data.uid) getApp().drafts = {}
  } else return
  await page.load()
}
module.exports = { members, confirmAction }
