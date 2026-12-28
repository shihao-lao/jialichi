const { api, unique } = require('./api')
const { ranges, calendarView } = require('../domain/diary')
const root = '/me/diary/'
async function read(from, to) {
  const r = await api(root + from + '/' + to)
  if (!r?.today || !Array.isArray(r.entries))
    throw Error('暂时无法读取饮食记录')
  return r
}
async function load(date, today) {
  const data = await Promise.all(
    ranges(date, today).map(([from, to]) => read(from, to))
  )
  const current = data[0].today
  if (current !== today) {
    const next = date === today || date > current ? current : date
    const latest = await Promise.all(
      ranges(next, current).map(([from, to]) => read(from, to))
    )
    return calendarView(
      latest.flatMap((r) => r.entries),
      next,
      current
    )
  }
  return calendarView(
    data.flatMap((r) => r.entries),
    date,
    today
  )
}
// Keep the attempt in the editor only. A receipt cannot prove the current contents.
async function verify(a) {
  const { date, slot, body, remove } = a
  const { entries } = await read(date, date)
  const latest = entries.find((x) => x.slot === slot) || {
    version: 0,
    deleted: true
  }
  if (latest.version === body.version) return { unchanged: true }
  const same =
    latest.version === body.version + 1 &&
    (remove
      ? latest.deleted
      : !latest.deleted &&
        latest.feeling === body.feeling &&
        JSON.stringify(latest.foods) === JSON.stringify(body.foods))
  return same ? { success: true } : { conflict: latest }
}
async function save(editor, body, remove) {
  const { date, slot } = editor
  const previous = editor.attempt
  if (previous?.unknown) {
    const result = await verify(previous)
    if (editor.closed) return
    if (result.conflict) return result
    if (result.success) {
      if (
        remove === previous.remove &&
        JSON.stringify(body) === JSON.stringify(previous.body)
      )
        return result
      return {
        conflict: {
          ...previous.body,
          deleted: previous.remove,
          version: previous.body.version + 1
        }
      }
    }
    previous.unknown = false
  }
  const key = JSON.stringify([date, slot, remove, body])
  if (previous?.key !== key)
    editor.attempt = { date, slot, body, remove, key, id: unique() }
  const a = editor.attempt
  try {
    const receipt = await api(
      root + date + '/' + slot,
      remove ? 'DELETE' : 'PUT',
      body,
      a.id
    )
    if (
      receipt?.date !== date ||
      receipt.slot !== slot ||
      receipt.version !== body.version + 1 ||
      !!receipt.deleted !== remove
    )
      throw Object.assign(Error('请核对保存结果'), { unknown: true })
    return { success: true }
  } catch (e) {
    if (
      e.errorCode !== 'DIARY_CONFLICT' &&
      !e.offline &&
      !e.unknown &&
      !(e.status >= 500)
    )
      throw e
    a.unknown = true
    return verify(a)
  }
}
module.exports = { load, save }
