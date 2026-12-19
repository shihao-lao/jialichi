import { check, Failure } from './db'
export async function wechat(code: string) {
  const { WX_APP_ID: appid, WX_SECRET: secret } = process.env
  check(appid && secret, 503, '尚未配置微信登录', 'WX_CONFIG')
  const params = new URLSearchParams({
    appid,
    secret,
    js_code: code,
    grant_type: 'authorization_code'
  })
  try {
    const response = await fetch(
      'https://api.weixin.qq.com/sns/jscode2session?' + params,
      { signal: AbortSignal.timeout(8000), redirect: 'error' }
    )
    check(response.status !== 429, 429, '请稍后再登录', 'LOGIN_LIMIT')
    check(response.ok, 503, '微信暂不可用', 'WX_UNAVAILABLE')
    const data = (await response.json()) as {
      openid?: unknown
      errcode?: unknown
    } | null
    const err = data?.errcode
    if (err === 40029 || err === 40163)
      throw new Failure(
        401,
        '请重新获取登录凭证',
        err === 40029 ? 'WX_CODE_INVALID' : 'WX_CODE_USED'
      )
    check(err !== 40226, 403, '微信暂时限制登录', 'WX_BLOCKED')
    check(err !== 45011, 429, '请稍后再登录', 'LOGIN_LIMIT')
    check(err !== 40013 && err !== 40125, 503, '微信登录配置异常', 'WX_CONFIG')
    check(!err, 503, '微信暂不可用', 'WX_UNAVAILABLE')
    check(
      typeof data?.openid === 'string' &&
        /^[A-Za-z0-9_-]{1,128}$/.test(data.openid),
      502,
      '微信响应异常',
      'WX_RESPONSE'
    )
    return data.openid
  } catch (e) {
    if (e instanceof Failure) throw e
    if (e instanceof SyntaxError)
      throw new Failure(502, '微信响应异常', 'WX_RESPONSE')
    if (e instanceof Error && ['TimeoutError', 'AbortError'].includes(e.name))
      throw new Failure(504, '微信登录超时', 'WX_TIMEOUT')
    throw new Failure(503, '微信暂不可用', 'WX_UNAVAILABLE')
  }
}

// Fixed one-minute window per address, with a global cap on upstream work.
export function loginLimiter() {
  const counts = new Map<string, number>()
  let until = 0,
    total = 0
  return (address: string) => {
    if (Date.now() >= until) {
      until = Date.now() + 60000
      counts.clear()
      total = 0
    }
    const n = counts.get(address) || 0
    check(n < 30 && total < 600, 429, '请稍后再登录', 'LOGIN_LIMIT')
    counts.set(address, n + 1)
    total++
  }
}
