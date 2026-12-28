const fs = require('fs')
const read = (file) => fs.readFileSync('mini/' + file, 'utf8')
const profile = (file) => fs.readFileSync('tools/profile/' + file, 'utf8')
const pages = ['table', 'menu', 'kitchen'].map((name) => {
  const page = read('pages/' + name + '.wxml')
  return page.slice(
    page.indexOf('<block wx:if="{{tab==='),
    page.indexOf('<include src="../components/footer')
  )
})
const tpl = (
  '<view class="app {{tab===0?\'menu-page\':\'\'}}"><block wx:if="{{tab!==3}}">' +
  read('components/header.wxml') +
  pages.join('') +
  '</block>' +
  '<block wx:if="{{tab===3}}">' +
  profile('account.html') +
  '</block>' +
  profile('page.html') +
  read('components/footer.wxml')
    .replace("{{item.id===3?'person':'nav'+item.id}}", 'nav{{item.id}}')
    .replace(/<block wx:if="{{!online&&tab===3}}"><include [^>]+><\/block>/, '')
    .replace(
      `<block wx:if="{{modal==='history'}}">`,
      profile('sheets.html') + '$&'
    ) +
  '</view>'
)
  .replace(/<image/g, '<img')
  .replace(/\bview\b/g, 'div')
const css = read('app.wxss')
  .replace(/^page\s*\{/, 'body{')
  .replace(/(\d+)rpx/g, (_, n) => n / 7.5 + 'rem')
const assets = Object.fromEntries(
  fs
    .readdirSync('mini/assets')
    .filter((name) => name.endsWith('.svg'))
    .map((x) => [
      '/assets/' + x,
      'data:image/svg+xml;base64,' +
        fs.readFileSync('mini/assets/' + x).toString('base64')
    ])
)
require('./profile/icons')(assets)
for (const { img } of require('../mini/services/samples').gallery)
  assets[img] =
    'data:image/jpeg;base64,' + fs.readFileSync('mini' + img).toString('base64')
fs.writeFileSync(
  '预览.html',
  `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>家里吃 · 本机体验</title>
<style>
html{font-size:min(1vw,4.3px);background:#eeeae1;scrollbar-color:#bfb4a4 #f5f2ea}
body{margin:auto;max-width:430px;min-height:100vh}
block{display:contents}[bindtap]{cursor:pointer;touch-action:manipulation}img{object-fit:cover}input{display:block;border:0;font:inherit;width:100%;caret-color:#895014}
input::placeholder{color:#746c65}
${css}
.sheet,.nav,.bar,.mask{margin:auto;max-width:430px}.bar{max-width:calc(100rem - 48rem / 7.5)}
::selection{background:#ffda68;color:#30241c}
:focus-visible{outline:2px solid #935014;outline-offset:2px}
[bindtap]:hover{filter:brightness(.95)}
body:has(.mask){overflow:hidden}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
${profile('profile.css')}
</style><template id="tpl">${tpl}</template><main></main><script>
const assets=${JSON.stringify(assets)}
${fs.readFileSync('tools/browser.js', 'utf8')}
const bundle={}
function require(id){return bundle[id]}
${bundleCode()}
const demo=bundle["../profile"](bundle["../pages/demo"]())
Page(demo)
</script></html>`
)
function bundleCode() {
  return [
    'domain/meal',
    'services/samples',
    'services/local',
    'services/avatar',
    'pages/demo',
    'profile'
  ]
    .map(
      (id) =>
        '\n;(function(module){' +
        (id === 'profile' ? read('services/profile.js') : read(id + '.js')) +
        '\n bundle["../' +
        id +
        '"]=module.exports})({})'
    )
    .join('')
}
