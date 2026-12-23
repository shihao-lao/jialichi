const { categories, load, persist } = require('../services/local')
const {
  day,
  hasChanges,
  calendar,
  archive,
  toggle,
  aggregate,
  replaceOrder,
  canAdvance
} = require('../domain/meal')
module.exports = () => ({
  data: {
    categories,
    slots: ['早餐', '午餐', '晚餐'],
    people: ['小满', '阿禾', '大厨'],
    tabs: [
      { id: 1, label: '首页' },
      { id: 0, label: '点菜' },
      { id: 2, label: '厨房' },
      { id: 3, label: '家庭' }
    ],
    tab: 1,
    online: false,
    cat: 0,
    slot: 2,
    who: 2,
    modal: '',
    cart: [],
    note: '',
    form: {},
    ready: false
  },
  onLoad() {
    this.db = load(this.data.people)
    this.refresh()
  },
  onShow() {
    if (this.data.ready) this.refresh()
  },
  refresh(patch = {}) {
    const s = { ...this.data, ...patch },
      h = this.db.homes[this.db.active]
    const dates = calendar(s.date)
    const id = dates.date + s.slots[s.slot]
    if (s.date && dates.date !== s.date) {
      Object.assign(patch, { cart: [], note: '', modal: '' })
      Object.assign(s, patch)
    }
    const m = h.meals[id] || { orders: [], status: 0, chosen: [] }
    if (m.status) {
      patch.cart = s.cart = []
      patch.note = s.note = ''
    }
    const history = (m.history || []).map((old) => archive(old, s.who))
    const orders =
      s.who === 2 ? m.orders : m.orders.filter((o) => o.uid === 'demo-' + s.who)
    const list = aggregate({ ...m, orders })
    const final = m.status
      ? m.final ||
        aggregate(m)
          .filter((row) => row.selected)
          .map(({ id, name }) => ({ id, name }))
      : []
    const mine = m.orders.find((o) => o.uid === 'demo-' + s.who)
    if (
      !m.status &&
      mine &&
      ((!s.ready && !this.keepDraft && !s.cart.length) || patch.restoreOrder)
    ) {
      patch.cart = s.cart = mine.items
        .map((x) => x.id)
        .filter((id) => h.dishes.some((d) => d.id === id && d.live))
      patch.note = s.note = mine.note
    }
    for (const row of list) {
      const dish = h.dishes.find((d) => d.id === row.id && d.live)
      row.img = dish?.img || ''
      row.live = !!dish
      if (!m.status && dish && s.who === 2) row.name = dish.name
      if (!m.status && !row.live) row.selected = false
    }
    const dishes = h.dishes.map((d) => ({
      ...d,
      kind: categories[d.c],
      picked: s.cart.includes(d.id)
    }))
    const menu = dishes.filter((d) => d.live && (!s.cat || d.c === s.cat))
    if (!h.wishes) h.wishes = []
    const wishes = h.wishes
      .filter((w) => (s.who === 2 ? w.state === 'pending' : w.uid === s.who))
      .map((w) => ({
        ...w,
        live: dishes.some((d) => d.id === w.dishId && d.live)
      }))
    const picked = dishes.filter((d) => d.picked && d.live)
    this.h = h
    this.mid = id
    this.m = m
    this.setData({
      ...patch,
      ready: true,
      wishes,
      ...dates,
      round: m.round || 1,
      history,
      historyCount: history.length,
      home: h.name,
      chef: s.who === 2,
      dishes,
      liveCount: dishes.filter((d) => d.live).length,
      menu,
      list,
      orders,
      final,
      status: m.status,
      phase: ['点单中', '准备中', '开饭啦'][m.status],
      mine: !!mine,
      dirty:
        !m.status &&
        hasChanges(
          mine,
          picked.map((d) => d.id),
          s.note
        ),
      picked,
      pickedCount: picked.length,
      menuCount: menu.length,
      dishCount: dishes.length,
      wishCount: wishes.length,
      orderCount: orders.length,
      notes: orders.filter((o) => o.note)
    })
  },
  save(patch = {}) {
    try {
      persist(this.db)
    } catch (e) {
      this.db = load(this.data.people)
      this.refresh()
      return this.tip('存储空间不足，请清理后重试')
    }
    this.refresh({ modal: '', ...patch })
    return true
  },
  tip(title) {
    wx.showToast({ title, icon: 'none' })
  },
  input(e) {
    if (e.currentTarget.dataset.k === 'note') {
      const mine = this.data.orders.find(
        (o) => o.uid === 'demo-' + this.data.who
      )
      return this.setData({
        note: e.detail.value,
        dirty: hasChanges(mine, this.data.cart, e.detail.value)
      })
    }
    this.setData({ [e.currentTarget.dataset.k]: e.detail.value })
  },
  tap(e) {
    const { a, v } = e.currentTarget.dataset,
      n = Number(v),
      s = this.data
    const reset = { cart: [], note: '', cat: 0, modal: '' }
    if (day() !== s.today) {
      this.refresh(reset)
      return this.tip('已更新为今天的菜单')
    }
    if (
      [
        'adopt',
        'decline',
        'edit',
        'store',
        'live',
        'choose',
        'confirm',
        'done',
        'reopen',
        'next',
        'photo'
      ].includes(a) &&
      !s.chef
    )
      return this.tip('请先在家庭页切换为大厨')
    switch (a) {
      case 'suggest':
        return this.setData({ modal: 'wish', wishName: '', wishNote: '' })
      case 'sendWish': {
        const name = s.wishName.trim()
        if (!name) return this.tip('请填写想吃的菜名')
        if (s.dishes.some((x) => x.live && x.name === name))
          return this.tip('这道菜已上架，可以直接点菜')
        if (s.wishes.some((w) => w.name === name && w.state === 'pending'))
          return this.tip('已提过这道菜')
        this.h.wishes.unshift({
          id: Date.now(),
          uid: s.who,
          author: s.people[s.who],
          name,
          note: s.wishNote.trim(),
          state: 'pending'
        })
        return this.save()
      }
      case 'decline':
      case 'adopt': {
        const w = this.h.wishes.find((x) => x.id === n && x.state === 'pending')
        if (!w) return
        if (a === 'decline') {
          w.state = 'declined'
          return this.save()
        }
        return this.setData({
          modal: 'dish',
          photoError: '',
          form: {
            wishId: n,
            name: w.name,
            desc: '',
            c: 1,
            time: '',
            live: true,
            img: ''
          }
        })
      }
      case 'tab':
        if (n === s.tab) return
        return this.refresh({ tab: n, modal: '' })
      case 'cat':
        wx.pageScrollTo?.({ scrollTop: 0, duration: 0 })
        return this.refresh({ cat: n })
      case 'date':
        if (v !== s.date && [s.today, s.tomorrow].includes(v))
          this.refresh({ ...reset, date: v, restoreOrder: true })
        return
      case 'slot':
        if (n !== s.slot)
          this.refresh({ ...reset, slot: n, restoreOrder: true })
        return
      case 'who':
        return this.refresh({
          ...reset,
          restoreOrder: true,
          who: n,
          tab: n === 2 ? 1 : 0
        })
      case 'open':
        return this.setData({ modal: v })
      case 'pick':
        if (!s.status) {
          const cart = toggle(s.cart, n)
          this.refresh({ cart, modal: cart.length ? s.modal : '' })
        }
        return
      case 'cancel':
        if (s.status || !s.mine) return
        this.m.orders = this.m.orders.filter((o) => o.uid !== 'demo-' + s.who)
        return this.save(reset)
      case 'submit': {
        if (s.status || !s.picked.length) return
        const name = s.people[s.who]
        this.m.orders = replaceOrder(this.m.orders, {
          uid: 'demo-' + s.who,
          name,
          note: s.note.trim(),
          items: s.picked.map(({ id, name }) => ({ id, name }))
        })
        this.h.meals[this.mid] = this.m
        if (
          this.save({ ...reset, tab: 1, restoreOrder: true }) &&
          wx.redirectTo
        )
          this.tip('点单已提交')
        return
      }
      case 'choose':
        if (s.status) return
        return this.setData({
          list: s.list.map((x) =>
            x.id === n && x.live ? { ...x, selected: !x.selected } : x
          )
        })
      case 'confirm':
        if (!canAdvance(s.status, 1)) return
        this.m.final = s.list
          .filter((x) => x.selected && x.live)
          .map(({ id, name }) => ({ id, name }))
        this.m.chosen = this.m.final.map((x) => x.id)
        if (!this.m.chosen.length) return this.tip('至少选一道菜')
        this.m.status = 1
        return this.save()
      case 'reopen':
        if (!this.m.status) return
        this.m.status = 0
        this.m.chosen = []
        delete this.m.final
        return this.save({ ...reset, restoreOrder: true })
      case 'next': {
        if (this.m.status !== 2) return
        const { history = [], ...previous } = this.m
        this.h.meals[this.mid] = {
          round: s.round + 1,
          history: [previous, ...history],
          orders: [],
          status: 0,
          chosen: []
        }
        return this.save(reset)
      }
      case 'done':
        if (s.future) return this.tip('请在用餐当天开饭')
        if (canAdvance(s.status, 2)) {
          this.m.status = 2
          this.save()
        }
        return
      case 'live': {
        const d = this.h.dishes.find((x) => x.id === n)
        d.live = !d.live
        return this.save({ cart: s.cart.filter((i) => i !== n) })
      }
      case 'edit':
        return this.setData({
          photoError: '',
          modal: 'dish',
          form: {
            ...(this.h.dishes.find((x) => x.id === n) || {
              c: 1,
              name: '',
              desc: '',
              time: '',
              live: true,
              img: ''
            })
          }
        })
      case 'kind':
        return this.setData({ 'form.c': n })
      case 'clear':
        return this.setData({ 'form.img': '' })
      case 'photo':
        return wx.chooseMedia({
          count: 1,
          mediaType: ['image'],
          success: (r) => {
            wx.saveFile({
              tempFilePath: r.tempFiles[0].tempFilePath,
              success: (f) => this.setData({ 'form.img': f.savedFilePath }),
              fail: () => this.tip('图片保存失败')
            })
          }
        })
      case 'store': {
        const d = { ...s.form, name: s.form.name.trim() }
        if (!d.name) return this.tip('请填写菜名')
        if (d.time && !/^[1-9]\d{0,2}$/.test(d.time))
          return this.tip('请输入1到999分钟')
        if (d.id)
          this.h.dishes = this.h.dishes.map((x) => (x.id === d.id ? d : x))
        else {
          d.id = Date.now()
          if (d.wishId) {
            const w = this.h.wishes.find(
              (x) => x.id === d.wishId && x.state === 'pending'
            )
            if (!w) return this.tip('意向已被处理')
            w.state = 'published'
            w.dishId = d.id
            delete d.wishId
          }
          this.h.dishes.unshift(d)
        }
        return this.save({ cat: 0 })
      }
    }
  }
})
