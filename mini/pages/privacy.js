Page({
  contract() {
    const fail = () =>
      wx.showToast({
        title: '暂时无法打开，请检查微信版本或稍后再试',
        icon: 'none'
      })
    if (!wx.openPrivacyContract) return fail()
    wx.openPrivacyContract({ fail })
  }
})
