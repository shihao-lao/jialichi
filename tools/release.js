const fs = require('node:fs')
const path = require('node:path')
const { WX_APP_ID: appid, API_URL: baseUrl } = process.env
const domain = (baseUrl || '').replace(/^https:\/\//, '')
if (
  !/^wx[a-f0-9]{16}$/.test(appid || '') ||
  domain === baseUrl ||
  domain.length > 253 ||
  !/\.[a-z]{2,63}$/i.test(domain) ||
  !domain
    .split('.')
    .every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
)
  throw Error('请先配置 WX_APP_ID 和 API_URL（HTTPS 域名，不含路径）')
fs.mkdirSync('work', { recursive: true })
const dest = fs.mkdtempSync('work/release-')
// Copy only runtime inputs. Never copy local configs even temporarily.
const files = [
  'app.js',
  'app.json',
  'app.wxss',
  'domain/meal.js',
  'pages/online.js',
  'pages/login.json',
  'pages/login.wxss',
  ...['menu', 'table', 'family', 'kitchen', 'login'].flatMap((page) => [
    'pages/' + page + '.js',
    'pages/' + page + '.wxml'
  ]),
  ...['api', 'dishes', 'meals', 'members', 'wishes'].map(
    (name) => 'services/' + name + '.js'
  ),
  ...['footer', 'header', 'members', 'status'].map(
    (name) => 'components/' + name + '.wxml'
  ),
  ...[
    'pot',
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
  JSON.stringify({ ...require('../project.config.json'), appid }, null, 2)
)
fs.writeFileSync(
  dest + '/mini/config.js',
  'module.exports=' + JSON.stringify({ baseUrl })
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
if (
  fs.readFileSync(login, 'utf8').includes('data-a="demo"') ||
  fs.readFileSync(f, 'utf8').includes('data-a="who"')
)
  throw Error('发布包仍含演示入口')
console.log(dest)
