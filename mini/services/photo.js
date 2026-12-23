module.exports = function photo(page) {
  if (page.choosing) return
  page.choosing = true
  const form = page.data.form
  const valid = () =>
    !page.closed && page.data.modal === 'dish' && page.data.form === form
  const finish = (photoError = '', photoDenied = false) => {
    page.choosing = false
    if (valid()) page.setData({ photoError, photoDenied, photoBusy: false })
  }
  const choose = () => {
    if (!valid()) return finish()
    if (!wx.chooseMedia) return finish('请升级微信后再选图。')
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      fail: (e) => {
        const msg = e?.errMsg || ''
        if (/cancel/i.test(msg)) return finish()
        const denied = /deny|denied|auth|permission|privacy/i.test(msg)
        finish(denied ? '未获得图片权限。' : '选图或拍照失败。', denied)
      },
      success: (r) => {
        const src = r.tempFiles?.[0]?.tempFilePath
        if (!src || !valid()) return finish('未取得图片。')
        page.setData({ photoBusy: true, photoError: '' })
        const fail = () => finish('图片处理失败，请换一张。')
        if (!page.data.online)
          return wx.saveFile({
            tempFilePath: src,
            fail,
            success: (f) => {
              if (valid()) page.setData({ 'form.img': f.savedFilePath })
              finish()
            }
          })
        if (!wx.compressImage) return fail()
        wx.compressImage({
          src,
          quality: 70,
          compressedWidth: 800,
          fail,
          success: (f) => {
            if (valid())
              page.setData({
                'form.temp': f.tempFilePath,
                'form.img': f.tempFilePath
              })
            finish()
          }
        })
      }
    })
  }
  if (!wx.requirePrivacyAuthorize) return finish('请升级微信后再选图。')
  wx.requirePrivacyAuthorize({
    success: choose,
    fail: () => finish('未获得隐私授权。')
  })
}
