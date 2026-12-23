const auto = require('miniprogram-automator')
async function screenshot(app, name) {
  if (process.env.WX_NO_SHOTS === '1') return
  let timer
  try {
    await Promise.race([
      app.screenshot({ path: 'work/' + name + '.png' }),
      new Promise((_, reject) => {
        timer = setTimeout(
          () =>
            reject(Error(name + ' 截图超时，可设置 WX_NO_SHOTS=1 仅验证页面')),
          12000
        )
      })
    ])
  } finally {
    clearTimeout(timer)
  }
}
async function run() {
  const app = await auto.connect({
    wsEndpoint: 'ws://127.0.0.1:' + (process.env.WX_AUTO_PORT || 19427)
  })
  try {
    console.log((await app.systemInfo()).SDKVersion)
    for (const page of ['menu', 'table', 'kitchen', 'family']) {
      const p = await app.reLaunch('/pages/' + page)
      await p.waitFor(500)
      if (
        !(await p.data('ready')) ||
        (!(await p.$('.top')) && !(await p.$('.account')))
      )
        throw Error(page + ' 页面初始化失败')
      console.log(page, 'PASS')
      await screenshot(app, page)
      if (
        page === 'menu' &&
        !(await p.data('online')) &&
        (await p.$('.plus'))
      ) {
        await (await p.$('.plus')).tap()
        await p.waitFor('.bar')
        await (await p.$('.bar .btn')).tap()
        await p.waitFor('.sheet')
        await screenshot(app, 'cart')
      }
    }
  } finally {
    app.disconnect()
  }
}
run().catch((e) => {
  console.error(e)
  process.exit(1)
})
