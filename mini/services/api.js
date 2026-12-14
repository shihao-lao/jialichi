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
              Object.assign(new Error(r.data?.message || '请求失败'), {
                requestId: r.data?.requestId || id,
                errorCode: r.data?.errorCode,
                status: r.statusCode
              })
            ),
      fail: () =>
        reject(
          Object.assign(new Error('网络异常，请检查连接'), {
            offline: true,
            requestId: id
          })
        )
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
  const original = wx.getStorageSync('session')
  try {
    return await send(path, method, data, id)
  } catch (e) {
    if (e.status !== 401) throw e
    const current = wx.getStorageSync('session')
    // A different request may already have refreshed this expired session.
    if (current && current !== original) return send(path, method, data, id)
    if (!current && !pending) throw e
    if (current) wx.removeStorageSync('session')
    try {
      await authenticate()
      return await send(path, method, data, id)
    } catch (err) {
      if (!wx.getStorageSync('session') || err.status === 401) {
        wx.removeStorageSync('session')
        throw Object.assign(new Error('登录已过期，请重新登录'), {
          status: 401
        })
      }
      throw err
    }
  }
}
function authenticate() {
  if (!pending)
    pending = login().finally(() => {
      pending = null
    })
  return pending
}
function message(e) {
  if (e.offline) return '网络异常，请检查连接'
  if (e.status === 401) return '请重新登录'
  if (e.status === 403) return '当前身份没有操作权限'
  if (e.status >= 500) return '服务暂时不可用，请稍后重试'
  if (/^[一-鿿，。、！0-9]{2,40}$/.test(e.message)) return e.message
  return e.status === 409 ? '内容有变化，请刷新核对' : '操作未完成，请稍后重试'
}
module.exports = { api, unique, message }
