import { meals } from './meals'
import { wishes } from './wishes'
import { dishes } from './dishes'
import { family } from './family'
import { createServer } from 'node:http'
import { randomBytes, randomUUID } from 'node:crypto'
import { transaction, Failure, check, clean, hash, type Context } from './db'
async function wechat(code: string) {
  const { WX_APP_ID, WX_SECRET } = process.env
  check(WX_APP_ID && WX_SECRET, 503, '尚未配置微信登录')
  const params = new URLSearchParams({
    appid: WX_APP_ID,
    secret: WX_SECRET,
    js_code: code,
    grant_type: 'authorization_code'
  })
  const r = await fetch(
    'https://api.weixin.qq.com/sns/jscode2session?' + params,
    { signal: AbortSignal.timeout(8000) }
  )
  const data = (await r.json()) as { openid?: string }
  check(data.openid, 401, '微信登录失败')
  return data.openid
}
async function route(ctx: Context) {
  const { c, uid, fid, method, path, b } = ctx
  if (method === 'DELETE' && path === '/v1/sessions') {
    await c.query('delete from sessions where uid=$1', [uid])
    return { ok: true }
  }
  if (method === 'GET' && path === '/v1/me') {
    const homes = (
      await c.query(
        'select f.id,f.name,m.role from families f join family_members m on f.id=m.family_id where m.uid=$1 order by f.name,f.id',
        [uid]
      )
    ).rows
    return {
      uid,
      name: (await c.query('select name from users where id=$1', [uid])).rows[0]
        .name,
      homes
    }
  }
  if (method === 'POST' && path === '/v1/families') {
    const home = (
      await c.query('insert into families(name) values($1) returning id,name', [
        clean(b.name, 12)
      ])
    ).rows[0]
    await c.query("insert into family_members values($1,$2,'admin')", [
      home.id,
      uid
    ])
    return home
  }
  if (fid && path === '' && method === 'GET') return { id: fid, role: ctx.role }
  const meal = await meals(ctx)
  if (meal) return meal
  const wish = await wishes(ctx)
  if (wish) return wish
  const menu = await dishes(ctx)
  if (menu) return menu
  const familyResult = await family(ctx)
  if (familyResult) return familyResult
  throw new Failure(404, '未找到资源')
}
export function createApi(identity = wechat) {
  return createServer(async (req, res) => {
    let requestId: string = randomUUID()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    try {
      const method =
          req.method === 'POST' && req.headers['x-jlc-action'] === 'update'
            ? 'PATCH'
            : req.method!,
        url = req.url!
      let raw = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        raw += part
        check(raw.length <= 1500000, 413, '内容过大')
      }
      let b
      try {
        b = JSON.parse(raw || '{}')
      } catch {
        throw new Failure(400, '请求格式错误')
      }
      check(b && typeof b === 'object' && !Array.isArray(b))
      requestId = clean(req.headers['x-request-id'] || requestId, 100)
      const openId =
        method === 'POST' && url === '/v1/sessions'
          ? await identity(clean(b.code, 256))
          : null
      const data = await transaction(async (c) => {
        if (openId) {
          const uid = (
            await c.query(
              'insert into users(open_id,name) values($1,$2) on conflict(open_id) do update set open_id=excluded.open_id returning id',
              [openId, clean(b.name || '家人', 16)]
            )
          ).rows[0].id
          const token = randomBytes(32).toString('hex')
          await c.query(
            "insert into sessions values($1,$2,now()+interval '7 days')",
            [hash(token), uid]
          )
          return { token, uid }
        }
        const uid = (
          await c.query(
            'select uid from sessions where hash=$1 and expires>now()',
            [hash((req.headers.authorization || '').replace(/^Bearer /, ''))]
          )
        ).rows[0]?.uid
        check(uid, 401, '请重新登录')
        const match = url.match(/^\/v1\/families\/([a-f0-9-]{36})(\/.*)?$/)
        const fid = match?.[1] || '',
          path = match ? match[2] || '' : url
        let role = ''
        if (fid) {
          // Serialize writes within one household, including membership changes.
          const row = await c.query(
            'select id from families where id=$1 ' +
              (method === 'GET' ? 'for share' : 'for update'),
            [fid]
          )
          check(row.rowCount, 404, '未找到家庭')
          role = (
            await c.query(
              'select role from family_members where family_id=$1 and uid=$2',
              [fid, uid]
            )
          ).rows[0]?.role
          check(role, 403, '家庭权限已失效')
        }
        const ctx = { c, uid, fid, role, path, method, b }
        if (method === 'GET') return route(ctx)
        const fp = hash(method + url + raw)
        await c.query('select pg_advisory_xact_lock(hashtext($1))', [
          uid + requestId
        ])
        const old = (
          await c.query(
            'select * from requests where uid=$1 and request_id=$2',
            [uid, requestId]
          )
        ).rows[0]
        if (old) {
          check(old.fingerprint === fp, 409, '请重新发起操作')
          return old.result
        }
        const result = await route(ctx)
        if (path === '/invites') return result
        await c.query(
          'insert into requests(uid,request_id,fingerprint,result) values($1,$2,$3,$4)',
          [uid, requestId, fp, result]
        )
        return result
      })
      res.end(JSON.stringify({ data, requestId }))
    } catch (e) {
      const status = e instanceof Failure ? e.status : 500
      if (status === 500)
        console.error(
          requestId,
          (e as Error).name,
          (e as { code?: string }).code
        )
      res.statusCode = status
      res.end(
        JSON.stringify({
          message: e instanceof Failure ? e.message : '服务暂不可用',
          code: status,
          requestId
        })
      )
    }
  })
}
