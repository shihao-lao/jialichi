// Keep a selection in the editor until the user explicitly saves the profile.
function beginAvatar(page) {
  page.avatarTask = null
  page.profileAttempt = null
  return {
    avatarBusy: false,
    avatarError: '',
    avatarChanged: false,
    draftAvatar: page.data.avatar || ''
  }
}
function chooseAvatar(page) {
  if (page.data.avatarBusy || page.data.pendingAction === 'nickname') return
  const task = {}
  page.avatarTask = task
  const valid = () =>
    page.avatarTask === task &&
    !page.closed &&
    ['profile', 'nickname'].includes(page.data.modal)
  const finish = (avatarError = '', image = '') => {
    if (!valid()) return
    page.avatarTask = null
    page.setData({
      avatarBusy: false,
      avatarError,
      ...(image ? { draftAvatar: image, avatarChanged: true } : {})
    })
  }
  const fail = () => finish('图片处理失败，请换一张照片')
  const preview = (url) => {
    if (url.length > 450000) return finish('图片过大，请换一张较小的照片')
    finish('', url)
  }
  const choose = () => {
    if (!valid()) return
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      fail: (e) =>
        finish(
          /cancel/i.test(e?.errMsg || '')
            ? ''
            : '选图失败，请检查相册或相机权限'
        ),
      success: (r) => {
        if (!valid()) return
        const src = r.tempFiles?.[0]?.tempFilePath
        if (!src) return fail()
        if (src.startsWith('data:image/jpeg;base64,')) return preview(src)
        if (!wx.compressImage || !wx.getFileSystemManager) return fail()
        wx.compressImage({
          src,
          quality: 78,
          compressedWidth: 480,
          fail,
          success: ({ tempFilePath }) => {
            if (!valid()) return
            wx.getFileSystemManager().readFile({
              filePath: tempFilePath,
              encoding: 'base64',
              fail,
              success: ({ data }) => {
                const type = data.startsWith('/9j/')
                  ? 'jpeg'
                  : data.startsWith('iVBOR')
                    ? 'png'
                    : ''
                if (!type) return finish('请选择 JPG 或 PNG 照片')
                preview('data:image/' + type + ';base64,' + data)
              }
            })
          }
        })
      }
    })
  }
  page.setData({ avatarBusy: true, avatarError: '' })
  if (!wx.requirePrivacyAuthorize || !wx.chooseMedia)
    return finish('请升级微信后再选图')
  wx.requirePrivacyAuthorize({
    success: choose,
    fail: () => finish('未获得选图授权，原头像已保留')
  })
}
function resetAvatar(page) {
  page.avatarTask = null
  page.setData({
    avatarChanged: true,
    draftAvatar: '',
    avatarError: '',
    avatarBusy: false
  })
}
module.exports = { beginAvatar, chooseAvatar, resetAvatar }
