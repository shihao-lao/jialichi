const { shiftDate } = require('./meal')
const slots = ['早餐', '午餐', '晚餐']
function monthStart(date, delta = 0) {
  const [year, month] = date.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1 + delta, 1))
    .toISOString()
    .slice(0, 10)
}
function ranges(date, today) {
  const first = monthStart(date)
  const last = shiftDate(monthStart(date, 1), -1)
  const end = last > today ? today : last
  const week = shiftDate(today, -6)
  // Only fetch the part of the week missing from the selected month.
  const ranges = [[first, end]]
  if (first > week) ranges.push([week, shiftDate(first, -1)])
  if (end < today) ranges.push([end < week ? week : shiftDate(end, 1), today])
  return ranges
}
function review(entries, today) {
  const start = shiftDate(today, -6)
  const counts = [0, 0, 0],
    foods = new Map()
  for (const e of entries) {
    if (e.deleted || e.date < start || e.date > today) continue
    counts[e.slot]++
    for (const f of new Set(e.foods)) foods.set(f, (foods.get(f) || 0) + 1)
  }
  return {
    counts,
    total: counts.reduce((a, b) => a + b, 0),
    frequent: Array.from(foods, ([food, count]) => ({ food, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
  }
}
function calendarView(entries, date, today) {
  const first = monthStart(date)
  const pad = (new Date(first).getUTCDay() + 6) % 7
  const days = Number(shiftDate(monthStart(date, 1), -1).slice(8))
  const marked = new Set(entries.filter((e) => !e.deleted).map((e) => e.date))
  const cells = Array.from({ length: days + pad }, (_, i) => {
    const id = shiftDate(first, i - pad)
    return {
      id,
      num: i < pad ? '' : i - pad + 1,
      marked: marked.has(id),
      disabled: i < pad || id > today
    }
  })
  const rows = slots.map((name, slot) => {
    const e = entries.find((x) => x.date === date && x.slot === slot)
    if (!e || e.deleted)
      return { slot, name, version: e?.version || 0, foods: [], feeling: '' }
    const stamp = new Date(e.updatedAt + 28800000).toISOString()
    return {
      slot,
      name,
      version: e.version,
      foods: e.foods,
      feeling: e.feeling || '',
      text: e.foods.join('、'),
      stamp: stamp.slice(0, 10) + ' ' + stamp.slice(11, 16)
    }
  })
  return {
    cells,
    rows,
    date,
    today,
    month: first.slice(0, 7),
    latest: first === monthStart(today),
    ...review(entries, today)
  }
}
function payload(form) {
  const foods = [
    ...new Set(
      [...form.foods, ...form.extra.split(/[，,、\n]/)]
        .map((x) => x.trim())
        .filter(Boolean)
    )
  ]
  if (!foods.length) throw Error('请填写至少一种食物')
  if (foods.length > 20 || foods.some((x) => x.length > 32))
    throw Error('每餐最多20种食物，每种最多32字')
  if (form.feeling.trim().length > 200) throw Error('饭后感受最多200字')
  return { foods, feeling: form.feeling.trim(), version: form.version }
}
module.exports = { slots, monthStart, ranges, calendarView, payload }
