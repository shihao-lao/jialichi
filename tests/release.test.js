const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

test('F2 体验包只包含联网运行文件，不能夹带演示身份、本地密钥或调试脚本', (t) => {
  fs.mkdirSync('work', { recursive: true })
  const cwd = fs.mkdtempSync('work/check-release-')
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
  fs.cpSync('mini', cwd + '/mini', { recursive: true })
  for (const file of ['.env', 'dev.pem', 'pages/scratch.js', 'config.local.js'])
    fs.writeFileSync(cwd + '/mini/' + file, 'test-only-marker')
  const build = (API_URL) =>
    spawnSync(process.execPath, [path.resolve('tools/release.js')], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        WX_APP_ID: 'wx0000000000000000',
        API_URL,
        WX_SECRET: 'test-only-marker'
      }
    })
  const result = build('https://api.example.test')
  assert.equal(result.status, 0, result.stderr)
  const dir = path.join(cwd, result.stdout.trim())
  const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8')
  for (const name of fs.readdirSync(dir, { recursive: true })) {
    if (!fs.statSync(path.join(dir, name)).isFile()) continue
    assert.doesNotMatch(
      read(name),
      /test-only-marker|touristappid|data-a="(?:demo|who)"|jlc-v1/,
      name
    )
  }
  assert.match(read('mini/pages/page.js'), /require\('\.\/online'\)/)
  assert.match(read('mini/config.js'), /https:\/\/api\.example\.test/)
  for (const route of JSON.parse(read('mini/app.json')).pages) {
    assert.ok(read('mini/' + route + '.js'))
    assert.ok(read('mini/' + route + '.wxml'))
  }
  for (const invalid of [
    'http://example.com',
    'https://localhost',
    'https://api..com',
    'https://127.0.0.1',
    'https://api.example.test/v1'
  ])
    assert.notEqual(build(invalid).status, 0, invalid)
})
