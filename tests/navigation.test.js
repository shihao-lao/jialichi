const { test } = require('node:test')
const assert = require('node:assert/strict')
test('邀请链接先登录，保留邀请，退出后不自动登录', async () => {
  assert.ok(require('../mini/app.json').pages.includes('pages/login'))
  require('../mini/config').baseUrl = 'https://test.invalid'
  const app = { drafts: { meal: {} } }
  const storage = { active: 'family' }
  const paths = []
  const requests = []
  global.getApp = () => app
  global.wx = {
    getStorageSync: (k) => storage[k],
    setStorageSync: (k, v) => {
      storage[k] = v
    },
    removeStorageSync: (k) => {
      delete storage[k]
    },
    reLaunch: ({ url }) => paths.push(url),
    login: ({ success }) => success({ code: 'temp' }),
    request: ({ url, method, success }) => {
      requests.push(method + ' ' + new URL(url).pathname)
      success({
        statusCode: 200,
        data: { data: method === 'POST' ? { token: 'session' } : { homes: [] } }
      })
    }
  }
  const family = require('../mini/pages/online')(3)
  family.setData = (patch) => Object.assign(family.data, patch)
  family.onLoad({ invite: 'abc' })
  assert.deepEqual(paths, ['/pages/login?invite=abc'])
  assert.equal(requests.length, 0)
  let login
  global.Page = (page) => {
    login = page
  }
  require('../mini/pages/login')
  login.setData = (patch) => Object.assign(login.data, patch)
  login.onLoad({ invite: 'abc' })
  await login.tap({ currentTarget: { dataset: { a: 'login' } } })
  assert.equal(paths[1], '/pages/family?invite=abc')
  assert.equal(storage.session, 'session')
  await family.tap({ currentTarget: { dataset: { a: 'logout' } } })
  assert.equal(paths[2], '/pages/login')
  assert.deepEqual(storage, {})
  assert.deepEqual(app.drafts, {})
  assert.deepEqual(requests, [
    'POST /v1/sessions',
    'GET /v1/me',
    'DELETE /v1/sessions'
  ])
})
