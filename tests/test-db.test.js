const { test } = require('node:test')
const assert = require('node:assert/strict')
const { testDatabase } = require('../tools/test-db')

test('集成测试只能显式启用并连接项目本地开发库或隔离测试库', () => {
  const local = 'postgres://postgres:example@127.0.0.1:55439/jialichi'
  const isolated = 'postgresql://postgres@localhost:55467/jialichi_test'
  for (const DATABASE_URL of [local, isolated]) {
    assert.equal(testDatabase({ TEST_DB: '1', DATABASE_URL }), DATABASE_URL)
  }
  for (const DATABASE_URL of [
    undefined,
    'not-a-url',
    local.replace('127.0.0.1', 'db.example.com'),
    local.replace('55439', '5432'),
    local.replace('jialichi', 'production'),
    isolated + '?host=remote.example.com',
    isolated + '?options=-csearch_path%3Dpublic'
  ]) {
    assert.throws(() => testDatabase({ TEST_DB: '1', DATABASE_URL }), /测试库/)
  }
  for (const TEST_DB of [undefined, '0', 'true']) {
    assert.throws(
      () => testDatabase({ TEST_DB, DATABASE_URL: local }),
      /TEST_DB/
    )
  }
})
