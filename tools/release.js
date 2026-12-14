const fs = require('node:fs')
const path = require('node:path')
const { WX_APP_ID: appid, API_URL: baseUrl } = process.env
if (
  !/^wx[a-f0-9]{16}$/.test(appid || '') ||
  !/^https:\/\/[a-z0-9.-]+$/i.test(baseUrl || '')
)
  throw Error('请先配置 WX_APP_ID 和 API_URL（HTTPS 域名，不含路径）')
fs.mkdirSync('work', { recursive: true })
const dest = fs.mkdtempSync('work/release-')
fs.cpSync('mini', dest + '/mini', {
  recursive: true,
  filter: (file) =>
    !['demo.js', 'local.js', 'config.local.js'].includes(path.basename(file)) &&
    !/^[0-5]\.svg$/.test(path.basename(file))
})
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
