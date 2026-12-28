import { check, clean, type Context } from './db'

function dateMillis(value: string, today: string) {
  check(
    /^\d{4}-\d\d-\d\d$/.test(value) && value >= '0001-01-01' && value <= today
  )
  const time = Date.parse(value + 'T00:00:00Z')
  check(
    Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
  )
  return time
}

const timestamp =
  'floor(extract(epoch from updated_at)*1000)::float8 as "updatedAt"'

export async function diary({ c, uid, method, path, b }: Context) {
  const parts = path.split('/')
  check(parts.length === 6 && ['GET', 'PUT', 'DELETE'].includes(method))
  const [, , , , date, end] = parts
  const { today } = (
    await c.query(
      "select to_char(clock_timestamp() at time zone 'Asia/Shanghai','YYYY-MM-DD') as today"
    )
  ).rows[0]
  const start = dateMillis(date, today)
  if (method === 'GET') {
    const last = dateMillis(end, today)
    check(
      !Object.keys(b).length && last >= start && last - start <= 30 * 86400000
    )
    const { rows } = await c.query(
      `select to_char(entry_date,'YYYY-MM-DD') as date,slot,version,foods,feeling,${timestamp}
       from diary_entries where uid=$1 and entry_date between $2 and $3 order by entry_date,slot`,
      [uid, date, end]
    )
    return {
      today,
      entries: rows.map((row) =>
        row.foods === null
          ? {
              date: row.date,
              slot: row.slot,
              version: row.version,
              deleted: true
            }
          : row
      )
    }
  }
  const deleting = method === 'DELETE'
  const allowed = deleting ? ['version'] : ['version', 'foods', 'feeling']
  check(Object.keys(b).every((key) => allowed.includes(key)))
  const version = b.version
  check(
    /^[012]$/.test(end) &&
      typeof version === 'number' &&
      Number.isSafeInteger(version) &&
      version >= 0 &&
      version <= 2147483647
  )
  const slot = Number(end)
  const key = [uid, date, slot]
  let result
  if (deleting) {
    result = await c.query(
      `update diary_entries set foods=null, feeling=null, updated_at=null, version=version+1
       where uid=$1 and entry_date=$2 and slot=$3 and version=$4 and foods is not null
       returning version,true as deleted`,
      [...key, version]
    )
  } else {
    check(Array.isArray(b.foods) && b.foods.length > 0 && b.foods.length <= 20)
    const foods = [...new Set(b.foods.map((item) => clean(item, 32)))]
    const feeling = clean(b.feeling === undefined ? '' : b.feeling, 200, 0)
    const values = [...key, foods, feeling]
    // Never insert a stale update or overwrite a tombstone on first save.
    result =
      version === 0
        ? await c.query(
            `insert into diary_entries(uid,entry_date,slot,foods,feeling)
         values($1,$2,$3,$4,$5) on conflict do nothing returning version,${timestamp}`,
            values
          )
        : await c.query(
            `update diary_entries set foods=$4,feeling=$5,updated_at=clock_timestamp(),version=version+1
         where uid=$1 and entry_date=$2 and slot=$3 and version=$6 returning version,${timestamp}`,
            [...values, version]
          )
  }
  check(result.rowCount, 409, '记录已变化，请刷新后核对', 'DIARY_CONFLICT')
  // api.ts persists and replays this object. Never include content here.
  return { date, slot, ...result.rows[0] }
}
