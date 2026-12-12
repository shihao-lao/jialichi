const { baseUrl } = require('../config')
let pending
function send(path, method, data, id) {
  return new Promise((resolve, reject) =>
    wx.request({
      url: baseUrl + '/v1' + path,
      method: method === 'PATCH' ? 'POST' : method,
      data,
      timeout: 10000,
      header: {
        'X-Jlc-Action': method === 'PATCH' ? 'update' : 'default',
        Authorization: 'Bearer ' + (wx.getStorageSync('session') || ''),
        'X-Request-Id': id
      },
      success: (r) =>
        r.statusCode === 200
          ? resolve(r.data.data)
          : reject(
              Object.assign(new Error(r.data.message || '请求失败'), {
                status: r.statusCode
              })
            ),
      fail: () => reject(new Error('连接失败，请重试'))
    })
  )
}
async function login() {
  const code = await new Promise((resolve, reject) =>
    wx.login({
      success: (r) => resolve(r.code),
      fail: () => reject(new Error('微信登录失败'))
    })
  )
  const session = await send('/sessions', 'POST', { code }, unique())
  wx.setStorageSync('session', session.token)
}
function unique() {
  return Date.now() + '-' + Math.random().toString(36).slice(2)
}
async function api(path, method = 'GET', data = {}, id = unique()) {
  if (!wx.getStorageSync('session')) await authenticate()
  try {
    return await send(path, method, data, id)
  } catch (e) {
    if (e.status !== 401) throw e
    wx.removeStorageSync('session')
    await authenticate()
    return send(path, method, data, id)
  }
}
function authenticate() {
  if (!pending)
    pending = login().finally(() => {
      pending = null
    })
  return pending
}
module.exports = { api, unique }
