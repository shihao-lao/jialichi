import { Pool, type PoolClient } from 'pg'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 3000
})
pool.on('error', () => console.error('DB_CONNECTION_LOST'))
export async function cleanupSessions() {
  await pool.query('delete from sessions where expires<=now()')
}
export const hash = (s: string) => createHash('sha256').update(s).digest('hex')
export class Failure extends Error {
  status: number
  constructor(
    status: number,
    message: string,
    readonly errorCode: string = (
      {
        401: 'AUTH_REQUIRED',
        403: 'ROLE_FORBIDDEN',
        404: 'NOT_FOUND',
        409: 'CONFLICT',
        503: 'UNAVAILABLE'
      } as Record<number, string>
    )[status] ?? 'INVALID_INPUT'
  ) {
    super(message)
    this.status = status
  }
}
export function check(
  condition: unknown,
  status = 422,
  message = '请检查输入',
  errorCode?: string
): asserts condition {
  if (!condition) throw new Failure(status, message, errorCode)
}
export function clean(value: unknown, max: number, min = 1) {
  check(
    typeof value === 'string' &&
      !value.includes('\0') &&
      value.trim().length >= min &&
      value.trim().length <= max
  )
  return value.trim()
}
// Invalidate only the current round of each pollable date and slot.
export async function refreshMeals(c: PoolClient, fid: string) {
  await c.query(
    `update meals m set version=m.version+1 where family_id=$1
    and meal_date >= (clock_timestamp() at time zone 'Asia/Shanghai')::date
    and not exists (select 1 from meals n where n.family_id=m.family_id
      and n.meal_date=m.meal_date and n.slot=m.slot and n.round_no>m.round_no)`,
    [fid]
  )
}
export async function transaction<T>(run: (c: PoolClient) => Promise<T>) {
  const c = await pool.connect()
  try {
    await c.query('BEGIN')
    const result = await run(c)
    await c.query('COMMIT')
    return result
  } catch (e) {
    await c.query('ROLLBACK')
    throw e
  } finally {
    c.release()
  }
}
export async function migrate() {
  await transaction(async (c) => {
    await c.query('select pg_advisory_xact_lock(228442)')
    await c.query(
      'create table if not exists migrations(name text primary key)'
    )
    for (const name of readdirSync('server/migrations')
      .filter((n) => n.endsWith('.sql'))
      .sort()) {
      if (
        (await c.query('select 1 from migrations where name=$1', [name]))
          .rowCount
      )
        continue
      if (name === '007.sql') {
        const conflicts = await c.query(
          'select 1 from family_members group by uid having count(*)>1 limit 1'
        )
        check(
          !conflicts.rowCount,
          503,
          '007 blocked: multiple memberships, resolve before retry'
        )
      }
      if (name === '009.sql') {
        const oversized = await c.query(
          'select 1 from family_members group by family_id having count(*)>10 limit 1'
        )
        check(
          !oversized.rowCount,
          503,
          '009 blocked: family exceeds 10 members, review before retry'
        )
      }
      await c.query(readFileSync('server/migrations/' + name, 'utf8'))
      await c.query('insert into migrations values($1)', [name])
    }
    if (process.env.WX_APP_ID) {
      const args = [hash(process.env.WX_APP_ID)]
      await c.query(
        'insert into wechat_binding(app_hash) values($1) on conflict do nothing',
        args
      )
      check(
        (await c.query('select 1 from wechat_binding where app_hash=$1', args))
          .rowCount,
        503,
        'Database bound to different WX_APP_ID'
      )
    }
  })
}
export type Context = {
  c: PoolClient
  uid: string
  fid: string
  role: string
  path: string
  method: string
  b: Record<string, unknown>
}
