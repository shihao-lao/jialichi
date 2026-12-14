const { test } = require('node:test')
const assert = require('node:assert/strict')
test('旧会话的迟到 401 不会清除已更新的会话或重复登录', async () => {
  const { api } = require('../mini/services/api')
  let token = 'old'
  let delayed
  global.wx = {
    getStorageSync: () => token,
    removeStorageSync: () => {
      token = ''
    },
    login: ({ fail }) => fail(),
    request: ({ header, success }) => {
      if (header.Authorization === 'Bearer old') {
        delayed = () => success({ statusCode: 401, data: {} })
      } else {
        success({ statusCode: 200, data: { data: 'ok' } })
      }
    }
  }
  const result = api('/me')
  token = 'new'
  delayed()
  assert.equal(await result, 'ok')
  assert.equal(token, 'new')
})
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
