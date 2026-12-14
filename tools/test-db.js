// Validate before constructing a pool. URL parameters can override host or search_path.
function testDatabase(env = process.env) {
  if (env.TEST_DB !== '1') throw Error('请先显式设置 TEST_DB=1')
  const value = env.DATABASE_URL
  const invalid = '仅可连接本机开发库或独立测试库，请检查 DATABASE_URL'
  if (!value || !URL.canParse(value)) throw Error(invalid)
  const url = new URL(value)
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    !url.port ||
    url.search ||
    url.hash ||
    !(
      url.pathname === '/jialichi_test' ||
      (url.pathname === '/jialichi' && url.port === '55439')
    )
  )
    throw Error(invalid)
  return value
}
module.exports = { testDatabase }
