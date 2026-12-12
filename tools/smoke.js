const auto = require('miniprogram-automator')
async function run() {
  const app = await auto.connect({ wsEndpoint: 'ws://127.0.0.1:19426' })
  try {
    console.log(await app.evaluate(() => wx.getSystemInfoSync().SDKVersion))
    for (const page of ['menu', 'table', 'kitchen', 'family']) {
      const p = await app.reLaunch('/pages/' + page)
      await p.waitFor(500)
      console.log(page, await p.data('ready'), !!(await p.$('.top')))
      await app.screenshot({ path: 'work/' + page + '.png' })
    }
  } finally {
    app.disconnect()
  }
}
run().catch((e) => {
  console.error(e)
  process.exit(1)
})
