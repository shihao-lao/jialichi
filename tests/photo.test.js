const { test } = require('node:test')
const assert = require('node:assert/strict')
const photo = require('../mini/services/photo')
test('隐私拒绝、取消、权限关闭、选图失败和压缩失败都保留原表单，同意后可重试', () => {
  const p = {
    data: { modal: 'dish', online: true, form: { name: '汤' } },
    setData(update) {
      Object.assign(this.data, update)
    }
  }
  global.wx = { requirePrivacyAuthorize: ({ fail }) => fail() }
  photo(p)
  assert.match(p.data.photoError, /授权/)
  wx.requirePrivacyAuthorize = ({ success }) => success()
  for (const errMsg of [
    'cancel',
    'auth deny',
    'camera failed',
    'album failed'
  ]) {
    wx.chooseMedia = ({ fail }) => fail({ errMsg })
    photo(p)
    assert.equal(!p.data.photoError, errMsg === 'cancel')
    assert.equal(p.data.photoDenied, errMsg === 'auth deny')
  }
  wx.chooseMedia = ({ success }) =>
    success({ tempFiles: [{ tempFilePath: 'tmp' }] })
  wx.compressImage = ({ fail }) => fail()
  photo(p)
  assert.match(p.data.photoError, /失败/)
  assert.deepEqual(p.data.form, { name: '汤' })
  wx.compressImage = ({ success }) => success({ tempFilePath: 'ok' })
  photo(p)
  assert.equal(p.data['form.temp'], 'ok')
})
