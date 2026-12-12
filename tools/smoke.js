const auto = require('miniprogram-automator')
async function run() {
  const app = await auto.connect({ wsEndpoint: 'ws://127.0.0.1:19427' })
  try {
    console.log((await app.systemInfo()).SDKVersion)
    for (const page of ['menu', 'table', 'kitchen', 'family']) {
      const p = await app.reLaunch('/pages/' + page)
      await p.waitFor(500)
      if (!(await p.data('ready')) || !(await p.$('.top')))
        throw Error(page + ' 页面初始化失败')
      console.log(page, 'PASS')
      await app.screenshot({ path: 'work/' + page + '.png' })
      if (
        page === 'menu' &&
        !(await p.data('online')) &&
        (await p.$('.plus'))
      ) {
        await (await p.$('.plus')).tap()
        await p.waitFor('.bar')
        await (await p.$('.bar .btn')).tap()
        await p.waitFor('.sheet')
        await app.screenshot({ path: 'work/cart.png' })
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
