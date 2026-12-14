const fs = require('fs')
const read = (ext) =>
  fs.readFileSync(
    ext === 'wxss' ? 'mini/app.wxss' : 'tools/demo/home.' + ext,
    'utf8'
  )
const tpl = read('wxml')
  .replace(/<image/g, '<img')
  .replace(/\bview\b/g, 'div')
const css = read('wxss')
  .replace(/page\s*\{/, 'body{')
  .replace(/(\d+)rpx/g, (_, n) => n / 7.5 + 'rem')
const assets = Object.fromEntries(
  fs
    .readdirSync('mini/assets')
    .map((x) => [
      '/assets/' + x,
      'data:image/svg+xml;base64,' +
        fs.readFileSync('mini/assets/' + x).toString('base64')
    ])
)
fs.writeFileSync(
  '预览.html',
  `<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>家里吃 · 本机体验</title>
<style>
html{font-size:min(1vw,4.3px);background:#e9e6dd}body{margin:auto;max-width:430px;min-height:100vh;font-family:"Microsoft YaHei",sans-serif}
block{display:contents}[bindtap]{cursor:pointer}img{object-fit:cover}input{display:block;border:0;font:inherit;width:calc(100% - 44rem / 7.5)}
${css}
.sheet,.nav,.bar,.mask{margin:auto;max-width:430px;box-sizing:border-box}.bar{max-width:394px}.pot{object-fit:contain}
</style><template id="tpl">${tpl}</template><main></main><script>
const assets=${JSON.stringify(assets)}
${fs.readFileSync('tools/browser.js', 'utf8')}
const bundle={}
function require(id){return bundle[id]}
${bundleCode()}
Page(bundle["../pages/demo"]())
</script></html>`
)
function bundleCode() {
  return ['services/local', 'domain/meal', 'pages/demo']
    .map(
      (id) =>
        '\n;(function(module){' +
        fs.readFileSync('mini/' + id + '.js', 'utf8') +
        '\n bundle["../' +
        id +
        '"]=module.exports})({})'
    )
    .join('')
}
