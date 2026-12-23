// Keep the profile header, diary and base styles in sync with the browser preview.
const fs = require('node:fs')
const read = (name) => fs.readFileSync('tools/profile/' + name, 'utf8')
function template(name) {
  return read(name + '.html')
    .replace(
      /<(\/?)(div|span)(?=[\s>])/g,
      (_, close, tag) => '<' + close + (tag === 'div' ? 'view' : 'text')
    )
    .replace(/<img\b/g, '<image mode="aspectFill"')
    .replace(/\s+alt=""/g, '')
    .replaceAll('<b>', '<text class="number">')
    .replaceAll('</b>', '</text>')
    .replace('people[who].slice(0,1)', 'people[who][0]')
    .replace('item.slice(0,1)', 'item[0]')
    .replace('当前浏览器', '当前设备')
    .replace(
      '<view class="profile-footer">',
      '<navigator class="privacy-link-local" url="/pages/privacy">用户隐私保护指引</navigator>\n  <view class="profile-footer">'
    )
    .replace(
      /wx:for="{{([^}]+)}}"/g,
      (_, list) =>
        'wx:for="{{' +
        list +
        '}}" wx:key="' +
        (list === 'weekDays'
          ? 'id'
          : list === 'monthDays'
            ? 'key'
            : list === 'entries'
              ? 'slot'
              : '*this') +
        '"'
    )
}
const styles = read('profile.css')
  .replace(/(-?[\d.]+)rem/g, (_, n) => Number((n * 7.5).toFixed(2)) + 'rpx')
  .replaceAll(' img', ' image')
  .replace('.date-cell b {', '.date-cell .number {\n  font-weight: bold;')
  .replaceAll('object-fit: contain;', 'display: block;')
const icons = {}
require('./icons')(icons)
const files = {
  'components/account.wxml': template('account').replace(
    'mode="aspectFill" class="profile-art"',
    'mode="aspectFit" class="profile-art"'
  ),
  'components/profile.wxml': template('page'),
  'components/profile-sheets.wxml': template('sheets'),
  'pages/family.wxss': "@import './household.wxss';\n" + styles,
  'assets/family.svg': fs.readFileSync('mini/assets/nav3-active.svg', 'utf8')
}
for (const [path, url] of Object.entries(icons)) {
  if (url)
    files[path.slice(1).replace('nav3', 'person')] = decodeURIComponent(
      url.split(',')[1]
    )
}
for (const [path, content] of Object.entries(files)) {
  const target = 'mini/' + path
  if (process.argv.includes('--check')) {
    if (
      fs.readFileSync(target, 'utf8').replaceAll('\r', '') !==
      content.replaceAll('\r', '')
    )
      throw Error('请执行 node tools/profile/native.js 更新 ' + target)
  } else fs.writeFileSync(target, content)
}
