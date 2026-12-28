const { baseUrl } = require('../config')
let owner,
  pending,
  epoch = 0
const expired = () =>
  Object.assign(new Error('登录已过期，请重新登录'), { status: 401 })
const token = () => wx.getStorageSync('session')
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
          ? r.data && r.data.data !== undefined
            ? resolve(r.data.data)
            : reject(new Error('服务响应异常，请重试'))
          : reject(
              Object.assign(new Error(r.data?.message || '请求失败'), {
                requestId: r.data?.requestId || id,
                errorCode: r.data?.errorCode,
                status: r.statusCode
              })
            ),
      fail: (err) =>
        reject(
          Object.assign(new Error('网络异常，请检查连接'), {
            offline: true,
            timeout: /timeout/i.test(err?.errMsg || ''),
            requestId: id
          })
        )
    })
  )
}
async function login(generation) {
  const code = await new Promise((resolve, reject) =>
    wx.login({
      timeout: 10000,
      success: (r) =>
        r.code ? resolve(r.code) : reject(new Error('微信登录失败，请重试')),
      fail: () => reject(new Error('微信登录失败'))
    })
  )
  if (epoch !== generation) throw expired()
  const session = await send('/sessions', 'POST', { code }, unique())
  if (epoch !== generation) throw expired()
  if (typeof session?.token !== 'string' || !session.token.trim())
    throw new Error('未获得登录凭证，请重试')
  // Never replay a write under a different WeChat identity.
  if (owner && session.uid !== owner) {
    invalidate()
    throw expired()
  }
  owner = session.uid
  wx.setStorageSync('session', session.token)
}
function unique() {
  return Date.now() + '-' + Math.random().toString(36).slice(2)
}
function authenticate() {
  if (!pending) {
    const task = login(epoch).finally(() => {
      if (pending === task) pending = null
    })
    pending = task
  }
  return pending
}
function invalidate() {
  owner = undefined
  epoch++
  pending = null
  wx.removeStorageSync('session')
}
async function logout() {
  const generation = epoch
  try {
    await send('/sessions', 'DELETE', {}, unique())
  } catch (e) {
    if (e.status !== 401) throw e
  }
  if (generation === epoch) invalidate()
}
async function api(path, method = 'GET', data = {}, id = unique()) {
  const generation = epoch
  if (!token() && pending) await pending
  for (let round = 0; round < 2; round++) {
    const original = token()
    if (!original || generation !== epoch) throw expired()
    try {
      const result = await send(path, method, data, id)
      if (generation !== epoch) throw expired()
      if (path === '/me' && method === 'GET' && result.uid) {
        if (owner && owner !== result.uid) {
          invalidate()
          throw expired()
        }
        owner = result.uid
      }
      return result
    } catch (e) {
      if (generation !== epoch)
        throw Object.assign(expired(), { stale: !!token() })
      if (e.status !== 401) throw e
      if (round) {
        if (token() === original) invalidate()
        throw expired()
      }
      if (token() === original) wx.removeStorageSync('session')
      if (!token()) {
        try {
          await authenticate()
        } catch {
          throw expired()
        }
      }
    }
  }
}
function message(e) {
  const loginMessages = {
    WX_CONFIG: '微信登录配置异常，请联系管理员',
    LOGIN_LIMIT: '登录过于频繁，请稍后再试',
    WX_CODE_INVALID: '登录已失效，请重新尝试',
    WX_CODE_USED: '请重新点击微信登录',
    WX_BLOCKED: '微信暂时限制登录，请稍后再试',
    WX_TIMEOUT: '微信登录超时，请重试',
    WX_UNAVAILABLE: '微信暂不可用，请稍后再试'
  }
  if (Object.hasOwnProperty.call(loginMessages, e.errorCode))
    return loginMessages[e.errorCode]
  if (e.timeout) return '请求超时，请重试'
  if (e.errorCode === 'FAMILY_FULL')
    return '家庭已满，最多 10 人，空出名额后再试'
  if (e.errorCode === 'FAMILY_NOT_EMPTY')
    return '家庭已有成员或记录，请先转让管理权，无法转让时通过意见反馈联系处理'
  if (e.errorCode === 'INVITE_CREATED') return '未能取回上次的卡片，请重新邀请'
  if (e.message === '尚未配置微信登录') return '微信登录暂未配置，请联系管理员'
  if (e.offline) return '网络异常，请检查连接'
  if (e.status === 401) return '请重新登录'
  if (e.status === 403) return '当前身份没有操作权限'
  if (e.status >= 500) return '服务暂时不可用，请稍后重试'
  if (/^[一-鿿，。、！0-9]{2,40}$/.test(e.message)) return e.message
  return e.status === 409 ? '内容有变化，请刷新核对' : '操作未完成，请稍后重试'
}
module.exports = { api, unique, message, authenticate, logout }
