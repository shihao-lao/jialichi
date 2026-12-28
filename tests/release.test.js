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
        WX_APP_ID: 'wx0123456789abcdef',
        API_URL,
        WX_SECRET: 'test-only-marker'
      }
    })
  const result = build('https://api.jlc-fixture.cn')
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
  for (const file of [
    'pages/diary.wxss',
    'pages/diary.json',
    'domain/diary.js',
    'services/diary.js',
    'services/avatar.js',
    'assets/calendar.svg',
    'assets/settings.svg'
  ])
    assert.ok(read('mini/' + file))
  assert.match(read('mini/services/diary.js'), new RegExp('/me/diary/'))
  assert.doesNotMatch(read('mini/pages/diary.js'), /onShare|samples|console/)
  assert.ok(!fs.existsSync(path.join(dir, 'mini/services/profile.js')))
  const family = read('mini/pages/family.wxml')
  assert.match(family, /components\/account\.wxml/)
  assert.doesNotMatch(family, /components\/profile\.wxml/)
  assert.doesNotMatch(read('mini/components/footer.wxml'), /profile-sheets/)
  assert.match(read('mini/components/footer.wxml'), /更换头像/)
  assert.match(read('mini/components/account.wxml'), /data-a="profile"/)
  assert.match(read('mini/pages/family.wxss'), /household\.wxss/)
  assert.ok(read('mini/pages/household.wxss'))
  for (const template of [
    family,
    read('mini/components/account.wxml'),
    read('mini/components/members.wxml')
  ]) {
    for (const [, src] of template.matchAll(/src="(\/assets\/[^"]+)"/g))
      assert.ok(fs.existsSync(path.join(dir, 'mini', src)), src)
  }
  assert.match(read('mini/config.js'), /https:\/\/api\.jlc-fixture\.cn/)
  for (const route of JSON.parse(read('mini/app.json')).pages) {
    assert.ok(read('mini/' + route + '.js'))
    assert.ok(read('mini/' + route + '.wxml'))
  }
  for (const invalid of [
    'http://example.com',
    'https://localhost',
    'https://api..com',
    'https://127.0.0.1',
    'https://api.jlc-fixture.cn/v1'
  ])
    assert.notEqual(build(invalid).status, 0, invalid)
})

test('演示配置隔离、开发包和正式包检查，失败后无残包', (t) => {
  const config = require('../mini/config')
  assert.equal(config.demo, true)
  assert.equal(config.baseUrl, '')
  fs.mkdirSync('work', { recursive: true })
  const cwd = fs.mkdtempSync('work/check-config-')
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
  fs.cpSync('mini', cwd + '/mini', { recursive: true })
  const build = (WX_APP_ID, env = 'production') =>
    spawnSync(process.execPath, [path.resolve('tools/release.js'), env], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        WX_APP_ID,
        API_URL:
          env === 'development'
            ? 'http://127.0.0.1:3409'
            : 'https://api.jlc-fixture.cn'
      }
    })
  for (const id of ['', 'touristappid', 'wx0000000000000000'])
    assert.notEqual(build(id).status, 0)
  const appid = 'wx0123456789abcdef'
  for (const mode of ['development', 'production']) {
    const result = build(appid, mode)
    assert.equal(result.status, 0, result.stderr)
    const dir = path.resolve(cwd, result.stdout.trim())
    const cfg = require(dir + '/mini/config.js')
    assert.equal(cfg.env, mode)
    assert.equal(cfg.demo, false)
    assert.equal(cfg.debug, mode === 'development')
    assert.doesNotMatch(
      fs.readFileSync(dir + '/mini/pages/login.js', 'utf8'),
      /demo|演示/
    )
  }
  const list = () => fs.readdirSync(cwd + '/work')
  const before = list()
  for (const content of [
    'mockLogin()',
    'const x={testMode:true}',
    'const appSecret="fixture"'
  ]) {
    fs.writeFileSync(cwd + '/mini/app.js', content)
    assert.notEqual(build(appid).status, 0)
    assert.deepEqual(list(), before)
  }
})
