const { api, unique } = require('./api')
// Only pull new revisions on the profile page. Never persist other members' images.
function syncAvatars(page, own, roster) {
  const wanted = new Set(roster.map((m) => m.avatarKey).filter(Boolean))
  if (own) wanted.add(own)
  const cache = page.avatarCache || (page.avatarCache = new Map())
  for (const key of cache.keys()) if (!wanted.has(key)) cache.delete(key)
  const draw = () => {
    const photos = {}
    for (const [key, entry] of cache) if (entry.image) photos[key] = entry.image
    const avatar = photos[page.data.avatarKey] || ''
    page.setData({
      avatar,
      avatarPhotos: photos,
      ...(page.data.modal === 'nickname' && !page.data.avatarChanged
        ? { draftAvatar: avatar }
        : {})
    })
  }
  const changed = page.data.avatarKey !== own
  if (changed) page.setData({ avatarKey: own })
  if (
    changed ||
    Object.keys(page.data.avatarPhotos || {}).some((key) => !wanted.has(key))
  )
    draw()
  for (const key of wanted) {
    if (cache.has(key)) continue
    const entry = {}
    cache.set(key, entry)
    const path = key === own ? '/me/avatar' : page.base + '/avatars/' + key
    api(path)
      .then((res) => {
        if (
          page.closed ||
          page.avatarCache !== cache ||
          cache.get(key) !== entry
        )
          return
        if (res.avatarKey !== key || !res.image) return cache.delete(key)
        entry.image = res.image
        draw()
      })
      .catch(() => {
        if (cache.get(key) === entry) cache.delete(key)
      })
  }
}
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
  if (a === 'closeEmpty') {
    const fid = page.fid
    if (!fid || !page.data.admin || page.data.memberCount !== 1) return
    if (
      !(await confirmAction(
        '关闭「' +
          page.data.home +
          '」？仅限没有其他成员和业务记录的家庭。邀请和申请将失效，账号与个人饮食记录会保留。'
      )) ||
      page.closed ||
      page.fid !== fid
    )
      return
    try {
      const result = await api(base + '/close-empty', 'POST')
      if (!result?.closed) throw Object.assign(new Error(), { unknown: true })
    } catch (e) {
      if (e.errorCode === 'FAMILY_NOT_EMPTY') {
        page.deferred = true
        throw e
      }
      if (e.status !== 404 && !e.offline && !e.unknown && !(e.status >= 500))
        throw e
      const { homes } = await api('/me')
      if (homes.some((h) => h.id === fid))
        throw new Error('尚未确认关闭，请刷新家庭后重试')
    }
    if (page.closed || page.fid !== fid) return
    page.clearFamily()
    wx.showToast({ title: '已退出原家庭', icon: 'none' })
    return page.load()
  }
  if (a === 'nickname') {
    const name = page.data.nickname.trim()
    if (!name) throw new Error('请填写昵称')
    const s = page.data
    const payload = {}
    if (name !== s.display || !s.avatarChanged) payload.name = name
    if (s.avatarChanged)
      payload.avatar = s.draftAvatar ? s.draftAvatar.split(',')[1] : null
    const last = page.profileAttempt
    if (!last || last.name !== payload.name || last.avatar !== payload.avatar)
      page.profileAttempt = { ...payload, id: unique() }
    const result = await api('/me', 'PATCH', payload, page.profileAttempt.id)
    if (s.avatarChanged && !Object.hasOwnProperty.call(result, 'avatarKey'))
      throw new Error('服务端暂不支持修改头像')
    page.profileAttempt = null
    if (page.closed) return
    page.setData({
      modal: '',
      draftAvatar: '',
      avatarChanged: false,
      display: name
    })
    wx.showToast({ title: '资料已保存', icon: 'success' })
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
      if (page.closed) return
      if (e.errorCode !== 'FAMILY_FULL') page.query.invite = ''
      page.setData({
        invite: null,
        fullInvite: e.errorCode === 'FAMILY_FULL',
        inviteError:
          {
            INVITE_REVOKED: '邀请已撤销，请家人重新分享。',
            INVITE_EXPIRED: '邀请已过期，请家人重新分享。',
            FAMILY_FULL: '家庭已满，最多 10 人。空出名额后可重试。',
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
    page.setData({ invite, inviteError: '', fullInvite: false })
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
module.exports = { members, confirmAction, syncAvatars }
