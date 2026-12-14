import { meals } from './meals'
import { wishes } from './wishes'
import { dishes } from './dishes'
import { addMember, family, lockMembership } from './family'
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
    // One snapshot prevents an approval between the membership and application reads.
    const profile = (
      await c.query(
        `
      select u.id as uid,u.name, floor(extract(epoch from clock_timestamp())*1000)::float8 as "serverTime",
      coalesce((select json_agg(json_build_object('id',f.id,'name',f.name,'role',m.role,
        'canInvite',m.role<>'member',
        'hasOtherMembers',exists(select 1 from family_members x where x.family_id=f.id and x.uid<>u.id),
        'hasDishes',exists(select 1 from dishes d where d.family_id=f.id),
        'hasLiveDishes',exists(select 1 from dishes d where d.family_id=f.id and d.live))
        order by f.name,f.id)
        from family_members m join families f on f.id=m.family_id where m.uid=u.id),'[]') as homes,
      coalesce((select json_agg(json_build_object('id',j.id,'familyId',f.id,'name',f.name,
        'state',case when j.status<>'pending' then j.status when i.revoked then 'revoked'
          when i.expires<=now() then 'expired' else 'pending' end,
        'canApply',false) order by i.expires desc,j.id)
        from join_requests j join invitations i on i.id=j.invite join families f on f.id=j.family_id
        where j.uid=u.id),'[]') as applications
      from users u where u.id=$1`,
        [uid]
      )
    ).rows[0]
    return {
      ...profile,
      hasPending: profile.applications.some(
        (a: { state: string }) => a.state === 'pending'
      )
    }
  }
  if (method === 'POST' && path === '/v1/families') {
    check(
      !(await lockMembership(c, uid)),
      409,
      '已有家庭，不能重复创建',
      'HAS_FAMILY'
    )
    const home = (
      await c.query('insert into families(name) values($1) returning id,name', [
        clean(b.name, 12)
      ])
    ).rows[0]
    await addMember(c, home.id, uid, 'admin')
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
    const start = Date.now()
    const attemptId = randomUUID()
    let requestId: string = attemptId
    let replay = false
    let outcome = 'unconfirmed'
    let errorCode: string | undefined
    const log = (event: string) =>
      console.info(
        JSON.stringify({
          event,
          attemptId,
          at: new Date().toISOString(),
          requestIdHash: hash(requestId),
          method: req.method,
          ...(event === 'end'
            ? {
                status: res.statusCode,
                errorCode,
                outcome,
                ms: Date.now() - start
              }
            : {})
        })
      )
    const supplied = req.headers['x-request-id']
    if (
      typeof supplied === 'string' &&
      /^[a-zA-Z0-9_.:-]{1,100}$/.test(supplied)
    )
      requestId = supplied
    log('start')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    try {
      check(!supplied || supplied === requestId)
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
          check(role, 403, '家庭权限已失效', 'NOT_MEMBER')
          check(!path.startsWith('/v1/'))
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
          check(
            old.fingerprint === fp,
            409,
            '请重新发起操作',
            'REQUEST_MISMATCH'
          )
          // A receipt cannot grant privileges lost since the original write.
          if (fid) {
            if (/^\/(members|join-requests)\//.test(path))
              check(role === 'admin', 403, '仅管理员可操作')
            else if (
              !/^\/meals\/[^/]+\/orders\/me$/.test(path) &&
              path !== '/wishes'
            )
              check(role !== 'member', 403, '仅厨师可操作')
          }
          check(
            path !== '/invites',
            409,
            '邀请已生成，请重新生成链接',
            'INVITE_CREATED'
          )
          replay = true
          return old.result
        }
        const result = await route(ctx)
        // Never persist the plaintext invitation token.
        await c.query(
          'insert into requests(uid,request_id,fingerprint,result) values($1,$2,$3,$4)',
          [uid, requestId, fp, path === '/invites' ? {} : result]
        )
        return result
      })
      outcome = replay ? 'replay' : method === 'GET' ? 'read' : 'committed'
      res.end(JSON.stringify({ data, requestId }))
    } catch (e) {
      const invalid = ['22P02', '22003', '22021'].includes(
        (e as { code?: string })?.code || ''
      )
      const status = e instanceof Failure ? e.status : invalid ? 422 : 500
      errorCode =
        e instanceof Failure
          ? e.errorCode
          : invalid
            ? 'INVALID_INPUT'
            : 'INTERNAL'
      if (status < 500) outcome = 'rejected'
      res.statusCode = status
      res.end(
        JSON.stringify({
          message:
            e instanceof Failure
              ? e.message
              : invalid
                ? '请检查输入'
                : '服务暂不可用',
          errorCode,
          code: status,
          requestId
        })
      )
    } finally {
      log('end')
    }
  })
}
