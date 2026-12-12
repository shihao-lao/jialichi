const { test } = require('node:test')
const assert = require('node:assert/strict')
test('过期会话并发重登一次，保留重试操作编号', async () => {
  let token = 'stale',
    logins = 0
  global.wx = {
    getStorageSync: () => token,
    removeStorageSync: () => {
      token = ''
    },
    setStorageSync: (k, v) => {
      token = v
    },
    login: ({ success }) => {
      logins++
      setTimeout(() => success({ code: 'temporary' }), 10)
    },
    request: ({ url, header, success }) => {
      if (url === '/v1/sessions')
        return success({ statusCode: 200, data: { data: { token: 'fresh' } } })
      if (header.Authorization !== 'Bearer fresh')
        return success({ statusCode: 401, data: { message: '过期' } })
      success({ statusCode: 200, data: { data: header['X-Request-Id'] } })
    }
  }
  const { api } = require('../mini/services/api')
  assert.deepEqual(
    await Promise.all(['a', 'b'].map((id) => api('/me', 'GET', {}, id))),
    ['a', 'b']
  )
  assert.equal(logins, 1)
})
