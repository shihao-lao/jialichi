// Personal records belong to a demo member, independent of the shared order.
const { day, aggregate, shiftDate } = require('../domain/meal')
const { beginAvatar, chooseAvatar, resetAvatar } = require('../services/avatar')
const weekNames = [...'一二三四五六日']
function logView(home, state, today) {
  const profile = home.profiles?.[state.who] || {}
  const logs = profile.logs || {}
  const date = state.logDate || today
  const samples = {}
  if (!profile.hideSamples && home.samplesInstalled) {
    const anchor = home.sampleDate || today
    samples[anchor] = ['手工鲜肉包、皮蛋瘦肉粥', '宫保鸡丁、什锦蛋炒饭']
    samples[shiftDate(anchor, -1)] = [
      '鲜肉锅贴',
      '番茄炒蛋、蒜蓉小青菜',
      '外婆红烧肉、玉米排骨汤'
    ]
    samples[shiftDate(anchor, -3)] = ['', '什锦蛋炒饭', '宫保鸡丁、蒜蓉小青菜']
    samples[shiftDate(anchor, -5)] = ['皮蛋瘦肉粥', '', '玉米排骨汤']
  }
  const mealNames = (id, i) => {
    const meal = home.meals[id + state.slots[i]]
    if (!meal) return []
    const rounds = [meal, ...(meal.history || [])].filter((m) => m.status === 2)
    return [
      ...new Set(
        rounds.flatMap((m) =>
          (m.final || aggregate(m).filter((d) => d.selected)).map((d) => d.name)
        )
      )
    ]
  }
  const sample = (id, i) =>
    samples[id]?.[i] && !mealNames(id, i).length ? samples[id][i] : ''
  const label = (id) =>
    Number(id.slice(5, 7)) + '月' + Number(id.slice(8)) + '日'
  const weekday = (id) => (new Date(id).getUTCDay() + 6) % 7
  const cell = (id) => {
    const hasLog = state.slots.some((_, i) => logs[id]?.[i] ?? sample(id, i))
    return {
      id,
      key: id,
      label: id + (hasLog ? ' 有记录' : ''),
      num: Number(id.slice(8)),
      weekday: id === today ? '今天' : '周' + weekNames[weekday(id)],
      style:
        (id === date ? 'chosen ' : '') +
        (hasLog ? 'has-log ' : '') +
        (id > today ? 'future-day' : '')
    }
  }
  const end =
    date >= shiftDate(today, -6) ? today : shiftDate(date, 6 - weekday(date))
  const entries = state.slots.map((_, i) => {
    const value = logs[date]?.[i]
    const text = value ?? sample(date, i)
    const images = text
      .split(/[、，,]/)
      .map((food) => home.dishes.find((d) => d.name === food.trim())?.img)
      .filter(Boolean)
      .slice(0, 2)
    return {
      slot: i,
      text,
      images,
      sample: value == null && !!text,
      served: mealNames(date, i)
    }
  })
  const result = {
    entries,
    defaultMeal: profile.slot ?? 2,
    showExamples: !profile.hideSamples,
    logDate: date,
    weekNames,
    logLabel:
      (date.slice(0, 4) === today.slice(0, 4) ? '' : date.slice(0, 4) + '年') +
      label(date),
    weekDays: Array.from({ length: 7 }, (_, i) => cell(shiftDate(end, i - 6))),
    tasteSummary: [profile.taste, profile.avoid].filter(Boolean).join(' · ')
  }
  if (state.modal === 'month') {
    const first = state.monthStart
    const days = new Date(
      Date.UTC(+first.slice(0, 4), +first.slice(5, 7), 0)
    ).getUTCDate()
    result.monthLabel =
      first.slice(0, 4) + '年' + Number(first.slice(5, 7)) + '月'
    result.lastMonthShown = first.slice(0, 7) === today.slice(0, 7)
    result.monthDays = Array.from({ length: weekday(first) + days }, (_, i) =>
      i < weekday(first)
        ? { id: '', style: 'future-day', label: '', num: '', key: 'pad' + i }
        : cell(shiftDate(first, i - weekday(first)))
    )
  }
  return result
}

module.exports = function withProfile(demo) {
  const { refresh, tap } = demo
  const defaultNames = demo.data.people
  demo.data.tabs.find((tab) => tab.id === 3).label = '我的'
  return {
    ...demo,
    refresh(patch = {}) {
      const home = this.db.homes[this.db.active]
      const today = day()
      if (!this.data.ready && !this.resume)
        patch.slot = home.profiles?.[this.data.who]?.slot ?? 2
      if (this.data.today !== today && !this.resume) patch.logDate = today
      this.resume = false
      const state = { ...this.data, ...patch }
      patch.people = defaultNames.map(
        (name, i) => home.profiles?.[i]?.name || name
      )
      if (state.tab === 3) {
        patch.display = patch.people[state.who]
        patch.avatars = defaultNames.map(
          (_, i) => home.profiles?.[i]?.avatar || ''
        )
        patch.avatar = patch.avatars[state.who]
        patch.avatarKey = ''
        Object.assign(patch, logView(home, state, today))
      }
      return refresh.call(this, patch)
    },
    saveProfile(fields) {
      const who = this.data.who
      if (!this.h.profiles) this.h.profiles = {}
      this.h.profiles[who] = { ...this.h.profiles[who], ...fields }
      if (!this.h.sampleDate) this.h.sampleDate = this.data.today
      return this.save()
    },
    tap(e) {
      const { a, v } = e.currentTarget.dataset
      const n = Number(v),
        s = this.data
      if (day() !== s.today) return tap.call(this, e)
      const profile = this.h.profiles?.[s.who] || {}
      switch (a) {
        case 'profile':
          return this.setData({
            ...beginAvatar(this),
            modal: a,
            draftName: s.people[s.who]
          })
        case 'avatar':
          return chooseAvatar(this)
        case 'resetAvatar':
          return resetAvatar(this)
        case 'saveProfile': {
          if (s.avatarBusy) return
          const name = s.draftName.trim()
          if (!name) return this.tip('请填写昵称')
          if (s.people.some((x, i) => i !== s.who && x === name))
            return this.tip('请换一个不同的昵称')
          return this.saveProfile({ name, avatar: s.draftAvatar || '' })
        }
        case 'taste':
          return this.setData({
            modal: a,
            draftTaste: profile.taste || '',
            draftAvoid: profile.avoid || ''
          })
        case 'saveTaste':
          return this.saveProfile({
            taste: s.draftTaste.trim(),
            avoid: s.draftAvoid.trim()
          })
        case 'preferences':
          return this.setData({
            modal: a,
            draftSlot: profile.slot ?? 2,
            showSamples: !profile.hideSamples
          })
        case 'defaultSlot':
          return this.setData({ draftSlot: n })
        case 'samples':
          return this.setData({ showSamples: !!n })
        case 'savePreferences':
          return this.saveProfile({
            slot: s.draftSlot,
            hideSamples: !s.showSamples
          })
        case 'month': {
          const first = new Date(n ? s.monthStart : s.logDate)
          first.setUTCDate(1)
          first.setUTCMonth(first.getUTCMonth() + n)
          const monthStart = first.toISOString().slice(0, 10)
          if (monthStart <= s.today)
            this.refresh({ modal: 'month', monthStart })
          return
        }
        case 'logDay':
          if (v && v <= s.today) this.refresh({ modal: '', logDate: v })
          return
        case 'logMeal': {
          const entry = s.entries[n]
          const quickDishes = s.dishes
            .filter((d) => d.live && !entry.served.includes(d.name))
            .map((d) => d.name)
          return this.setData({
            modal: a,
            logSlot: n,
            draftFoods: entry.sample ? '' : entry.text,
            quickDishes
          })
        }
        case 'addFood': {
          const foods = s.draftFoods
            .split(/[、，,]/)
            .map((x) => x.trim())
            .filter(Boolean)
          if (!foods.includes(v)) foods.push(v)
          if (foods.join('、').length > 100)
            return this.tip('记录最多 100 个字')
          return this.setData({
            draftFoods: foods.join('、'),
            quickDishes: s.quickDishes
          })
        }
        case 'saveLog':
        case 'clearLog': {
          const text = a === 'clearLog' ? '' : s.draftFoods.trim()
          if (a === 'saveLog' && !text) return this.tip('请先填写吃了什么')
          const logs = profile.logs || {}
          return this.saveProfile({
            logs: {
              ...logs,
              [s.logDate]: { ...logs[s.logDate], [s.logSlot]: text }
            }
          })
        }

        case 'who':
          if (s.who === n) return this.setData({ modal: '' })
          return this.refresh({
            cart: [],
            note: '',
            cat: 0,
            modal: '',
            restoreOrder: true,
            who: n,
            slot: this.h.profiles?.[n]?.slot ?? 2,
            tab: 3
          })

        default:
          return tap.call(this, e)
      }
    }
  }
}
