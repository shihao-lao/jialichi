const auto = require('miniprogram-automator'),
  assert = require('node:assert/strict')
;(async () => {
  const app = await auto.connect({
    wsEndpoint: 'ws://127.0.0.1:' + (process.env.WX_AUTO_PORT || 19431)
  })
  let p
  try {
    await app.mockWxMethod('getStorageSync', function () {
      return (
        getApp().testMeals || {
          active: 0,
          homes: [
            {
              name: '验收厨房',
              samplesInstalled: true,
              dishes: [],
              meals: {},
              wishes: []
            }
          ]
        }
      )
    })
    await app.mockWxMethod('setStorageSync', function (k, v) {
      getApp().testMeals = v
    })
    p = await app.reLaunch('/pages/kitchen')
    await p.waitFor(500)
    assert.equal(await p.data('home'), '验收厨房')
    assert.equal(
      await p.data('dirty'),
      false,
      '请重新编译，当前模拟器未加载带有草稿标记的版本'
    )
    async function tap(sel, i = 0, nav = false) {
      await p.waitFor(sel, 3500)
      const el = (await p.$$(sel))[i]
      assert.ok(el, sel)
      await el.tap()
      await new Promise((r) => setTimeout(r, nav ? 1100 : 370))
      if (nav) p = await app.currentPage()
    }
    const identity = async (i) => {
      await tap('.navitem', 3, true)
      await tap('.card', i + 1, true)
      assert.equal(await p.data('who'), i)
    }
    await tap('.btn')
    await (await p.$('.sheet input')).input('红烧肉')
    await tap('.sheet .btn')
    assert.equal((await p.data('dishes'))[0].name, '红烧肉')
    console.log('chef upload PASS')
    for (let i = 0; i < 2; i++) {
      await identity(i)
      await tap('.plus')
      await p.waitFor(1100)
      assert.equal(await p.data('pickedCount'), 1)
      assert.ok(await p.$('.bar'))
      await tap('.bar .btn')
      await (await p.$('.sheet input')).input(i ? '少糖' : '少盐')
      if (process.env.P0_SHOTS && !i)
        await app.screenshot({ path: 'work/p0-cart.png' })
      await tap('.sheet .btn', 0, true)
      assert.equal((await p.data('orders')).length, 1)
      assert.deepEqual(
        (await p.data('notes')).map((x) => x.note),
        [i ? '少糖' : '少盐']
      )
      console.log('member', i, 'PASS')
    }
    await identity(2)
    assert.equal((await p.data('list'))[0].names.length, 2)
    assert.deepEqual(
      (await p.data('notes')).map((x) => x.note),
      ['少盐', '少糖']
    )
    if (process.env.P0_SHOTS)
      await app.screenshot({ path: 'work/p0-table.png' })
    console.log('summary PASS')
    assert.match(await (await p.$('.app')).text(), /2 人想吃/)
    await tap('.btn')
    assert.equal(await p.data('status'), 0)
    assert.match(await (await p.$('.sheet')).text(), /红烧肉/)
    await tap('.sheet .btn')
    assert.equal(await p.data('status'), 1)
    await tap('.btn')
    assert.equal(await p.data('status'), 2)
    await identity(0)
    assert.equal((await p.$$('.plus')).length, 0)
    await tap('.navitem', 0, true)
    assert.equal((await p.data('final'))[0].name, '红烧肉')
    console.log('ready & locked PASS')
    assert.equal((await p.$$('.round-action')).length, 0)
    await identity(2)
    await tap('.round-action')
    await tap('.sheet .btn')
    assert.equal(await p.data('status'), 0)
    assert.equal(await p.data('orderCount'), 2)
    await tap('.btn')
    await tap('.sheet .btn')
    await tap('.btn')
    await tap('.round-action', 1)
    await tap('.sheet .btn')
    assert.equal(await p.data('round'), 2)
    assert.equal(await p.data('orderCount'), 0)
    await tap('.history-link')
    assert.match(await (await p.$('.sheet')).text(), /红烧肉/)
    await tap('.close')
    console.log('reopen, next & history PASS')
    await identity(0)
    await tap('.day-option', 1)
    assert.equal(await p.data('future'), true)
    await tap('.plus')
    await tap('.bar .btn')
    await tap('.sheet .btn', 0, true)
    assert.equal(await p.data('future'), true)
    assert.equal(await p.data('orderCount'), 1)
    await tap('.day-option', 0)
    assert.equal(await p.data('round'), 2)
    assert.equal(await p.data('orderCount'), 0)
    await tap('.history-link')
    assert.doesNotMatch(await (await p.$('.sheet')).text(), /少糖/)
    console.log('tomorrow & privacy PASS')
  } finally {
    await app.restoreWxMethod('getStorageSync')
    await app.restoreWxMethod('setStorageSync')
    await app.evaluate(() => {
      delete getApp().testMeals
      delete getApp().shared
    })
    await app.reLaunch('/pages/menu')
    app.disconnect()
  }
})().catch((e) => {
  console.error(e.stack)
  process.exit(1)
})
