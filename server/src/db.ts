import { Pool, type PoolClient } from 'pg'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
export const pool = new Pool({ connectionString: process.env.DATABASE_URL })
export const hash = (s: string) => createHash('sha256').update(s).digest('hex')
export class Failure extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
export function check(
  condition: unknown,
  status = 422,
  message = '请检查输入'
): asserts condition {
  if (!condition) throw new Failure(status, message)
}
export function clean(value: unknown, max: number, min = 1) {
  check(
    typeof value === 'string' &&
      value.trim().length >= min &&
      value.trim().length <= max
  )
  return value.trim()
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
      await c.query(readFileSync('server/migrations/' + name, 'utf8'))
      await c.query('insert into migrations values($1)', [name])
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
