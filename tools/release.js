const fs = require('node:fs')
const path = require('node:path')
const env = process.argv[2] || 'trial'
const { WX_APP_ID: appid, API_URL: baseUrl } = process.env
const domain = (baseUrl || '').replace(/^https:\/\//, '')
const dev = env === 'development'
const local =
  dev && /^http:\/\/(127\.0\.0\.1|localhost):[1-9]\d{0,4}$/.test(baseUrl)
if (
  !['trial', 'production', 'development'].includes(env) ||
  !/^wx[a-f0-9]{16}$/.test(appid || '') ||
  (!dev && /^wx(.)\1{15}$/.test(appid)) ||
  (!local &&
    (domain === baseUrl ||
      domain.length > 253 ||
      !/\.[a-z]{2,63}$/i.test(domain) ||
      /(^|\.)(localhost|local|invalid|test|example)(\.|$)/i.test(domain) ||
      !domain
        .split('.')
        .every((label) =>
          /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)
        )))
) {
  throw Error('请配置 WX_APP_ID 和 API_URL，体验及生产环境要求 HTTPS 正式域名')
}
const config = {
  env,
  debug: dev,
  demo: false,
  version: require('../mini/config').version,
  baseUrl
}
if (!/^\d+\.\d+\.\d+$/.test(config.version)) throw Error('版本不正确')
fs.mkdirSync('work', { recursive: true })
const dest = fs.mkdtempSync('work/.building-')
try {
  // Copy only runtime inputs. Never copy local configs even temporarily.
  const files = [
    'app.js',
    'app.json',
    'app.wxss',
    'assets/share.png',
    'domain/meal.js',
    'domain/diary.js',
    'services/diary.js',
    'pages/diary.json',
    'pages/diary.wxss',
    'pages/online.js',
    'pages/family.wxss',
    'pages/household.wxss',
    'pages/privacy.json',
    'pages/privacy.wxss',
    'services/photo.js',
    'services/avatar.js',
    'pages/login.json',
    'pages/login.wxss',
    ...[
      'menu',
      'table',
      'family',
      'kitchen',
      'login',
      'privacy',
      'diary'
    ].flatMap((page) => ['pages/' + page + '.js', 'pages/' + page + '.wxml']),
    ...['api', 'dishes', 'meals', 'members', 'wishes'].map(
      (name) => 'services/' + name + '.js'
    ),
    ...['footer', 'header', 'members', 'status', 'account'].map(
      (name) => 'components/' + name + '.wxml'
    ),
    ...[
      'calendar',
      'settings',
      'person',
      'person-active',
      'pencil',
      'letter',
      'shield',
      'feedback',
      'clean',
      'pot',
      'camera',
      'check',
      'house',
      'chef',
      ...[0, 1, 2].map((n) => 'meal' + n),
      ...[0, 1, 2, 3, 4].map((n) => 'kind' + n),
      'add',
      'profile',
      'wish',
      ...[0, 1, 2, 3].flatMap((n) => ['nav' + n, 'nav' + n + '-active'])
    ].map((name) => 'assets/' + name + '.svg')
  ]
  for (const name of files) {
    const source = path.join('mini', name)
    const target = path.join(dest, 'mini', name)
    if (!fs.lstatSync(source).isFile()) throw Error('缺少发布文件 ' + name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(source, target)
  }
  fs.writeFileSync(
    dest + '/project.config.json',
    JSON.stringify(
      {
        projectname: 'jialichi',
        miniprogramRoot: 'mini/',
        compileType: 'miniprogram',
        appid,
        setting: { es6: true, minified: true, urlCheck: !dev }
      },
      null,
      2
    )
  )
  fs.writeFileSync(
    dest + '/mini/config.js',
    'module.exports=' + JSON.stringify(config)
  )
  fs.writeFileSync(
    dest + '/mini/pages/page.js',
    "module.exports=require('./online')"
  )
  const f = dest + '/mini/pages/family.wxml'
  fs.writeFileSync(
    f,
    fs
      .readFileSync(f, 'utf8')
      .replace(/<block wx:if="{{!online}}">[\s\S]*?<\/block>/, '')
  )
  const login = dest + '/mini/pages/login.wxml'
  fs.writeFileSync(
    login,
    fs
      .readFileSync(login, 'utf8')
      .replace(/<view wx:if="{{demo}}"[^>]*>[^<]*<\/view>/g, '')
  )
  function transform(name, fn) {
    const file = path.join(dest, 'mini', name)
    fs.writeFileSync(file, fn(fs.readFileSync(file, 'utf8')))
  }
  transform('domain/meal.js', (s) =>
    s
      .replace(/function archive[\s\S]*?function toggle/, 'function toggle')
      .replace(/\s+archive,/, '')
  )
  transform('pages/login.js', (s) =>
    s
      .replace(/^.*(?:demo: !baseUrl|a === 'demo').*$/gm, '')
      .replace(
        /    if \(!baseUrl\)[\s\S]*?    this.setData\(\{ loading:/,
        '    this.setData({ loading:'
      )
  )
  transform('pages/login.wxss', (s) =>
    s.replace(',.demo-note', '').replace(/\.try-demo[^}]+}/g, '')
  )
  for (const file of ['components/header.wxml', 'components/footer.wxml'])
    transform(file, (s) =>
      s
        .replaceAll('online?display:people[who]', 'display')
        .replace(
          '<block wx:if="{{!online&&tab===3}}"><include src="../components/profile-sheets.wxml"/></block>',
          ''
        )
    )
  const expected = new Set([
    'project.config.json',
    'mini/config.js',
    'mini/pages/page.js',
    ...files.map((f) => 'mini/' + f)
  ])
  for (const name of fs.readdirSync(dest, { recursive: true })) {
    const file = path.join(dest, name)
    const stat = fs.lstatSync(file)
    if (stat.isDirectory()) continue
    const key = name.split(path.sep).join('/')
    if (!stat.isFile() || !expected.delete(key))
      throw Error('非发布文件 ' + key)
    const s = fs.readFileSync(file, 'utf8')
    if (
      /touristappid|mock(?:WxMethod|Login|User|Session)|test(?:Login|Account|User)|localTrial|fixtureStorage|jlc-v1|data-a=["'](?:demo|who)["']|demo-|切换体验身份|小满|阿禾|WX_SECRET|appSecret|BEGIN .*PRIVATE KEY|console\.|debugger|jsCode2Session/i.test(
        s
      ) ||
      (!dev &&
        /localhost|127\.0\.0\.1|(?:debug|demo|testMode)["']?\s*:\s*true/i.test(
          s
        ))
    )
      throw Error('发布检查失败 ' + key)
  }
  if (expected.size) throw Error('发布文件不完整')
  for (const route of JSON.parse(
    fs.readFileSync(dest + '/mini/app.json', 'utf8')
  ).pages) {
    for (const ext of ['.js', '.wxml'])
      if (!fs.existsSync(dest + '/mini/' + route + ext))
        throw Error('缺少页面 ' + route)
  }
  const output = dest.replace('.building-', dev ? 'development-' : 'release-')
  fs.renameSync(dest, output)
  console.log(output)
} finally {
  if (fs.existsSync(dest)) fs.rmSync(dest, { recursive: true, force: true })
}
