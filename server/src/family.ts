import { randomBytes } from 'node:crypto'
import { check, clean, hash, refreshMeals, type Context } from './db'
// Serialize applications, creation and approvals for the same user across families.
export async function lockMembership(c: Context['c'], uid: string) {
  await c.query('select id from users where id=$1 for no key update', [uid])
  return (
    await c.query('select family_id from family_members where uid=$1', [uid])
  ).rows[0]?.family_id
}

export async function addMember(
  c: Context['c'],
  fid: string,
  uid: string,
  role: 'admin' | 'member'
) {
  const result = await c.query(
    'insert into family_members(family_id,uid,role) values($1,$2,$3) on conflict (uid) do nothing',
    [fid, uid, role]
  )
  check(result.rowCount, 409, '每人只能加入一个家庭', 'HAS_FAMILY')
  await refreshMeals(c, fid)
  await c.query(
    "update join_requests set status='expired' where uid=$1 and status='pending'",
    [uid]
  )
}

export async function family(ctx: Context) {
  const { c, uid, fid, path, role, b, method } = ctx
  const admin = role === 'admin',
    chef = role !== 'member'
  if (path === '/v1/me' && method === 'PATCH') {
    const memberships = await c.query(
      'select id from families where id in (select family_id from family_members where uid=$1) for update',
      [uid]
    )
    await c.query('update users set name=$2 where id=$1', [
      uid,
      clean(b.name, 16)
    ])
    for (const row of memberships.rows) await refreshMeals(c, row.id)
    return { ok: true }
  }
  if (path === '/v1/join-requests' && method === 'POST') {
    check(b.apply === undefined || typeof b.apply === 'boolean')
    const invite = (
      await c.query(
        'select i.*,f.name from invitations i join families f on f.id=i.family_id where digest=$1 for update of i',
        [hash(clean(b.token, 100))]
      )
    ).rows[0]
    check(invite, 404, '邀请无效', 'INVITE_INVALID')
    check(!invite.revoked, 404, '邀请已撤销', 'INVITE_REVOKED')
    const args = [invite.family_id, uid]
    const current = await lockMembership(c, uid)
    check(
      (
        await c.query('select $1::timestamptz>clock_timestamp() as valid', [
          invite.expires
        ])
      ).rows[0].valid,
      404,
      '邀请已过期',
      'INVITE_EXPIRED'
    )
    if (current === invite.family_id)
      return {
        joined: true,
        state: 'approved',
        canApply: false,
        name: invite.name,
        id: invite.family_id
      }
    check(!current, 409, '请先退出当前家庭再加入其他家庭', 'HAS_FAMILY')
    const old = (
      await c.query(
        `
      select j.id,j.status from join_requests j join invitations i on i.id=j.invite
      where j.family_id=$1 and j.uid=$2 and
      (j.invite=$3 or (j.status='pending' and not i.revoked and i.expires>clock_timestamp()))
      order by (j.status='pending') desc limit 1`,
        [...args, invite.id]
      )
    ).rows[0]
    let applicationId = old?.id
    if (b.apply && !old) {
      await c.query(
        "update join_requests set status='expired' where family_id=$1 and uid=$2 and status='pending'",
        args
      )
      applicationId = (
        await c.query(
          'insert into join_requests(family_id,uid,invite) values($1,$2,$3) returning id',
          [...args, invite.id]
        )
      ).rows[0].id
    }
    const state = old?.status || (b.apply ? 'pending' : 'new')
    return {
      name: invite.name,
      state,
      id: applicationId,
      canApply: state === 'new',
      alreadyPending: old?.status === 'pending'
    }
  }
  if (!fid) return
  if (method === 'GET' && path === '/members') {
    const members = (
      await c.query(
        'select uid,role,name from family_members join users on users.id=uid where family_id=$1',
        [fid]
      )
    ).rows
    const pending = admin
      ? (
          await c.query(
            "select j.id,u.name from join_requests j join users u on u.id=j.uid join invitations i on i.id=j.invite where j.family_id=$1 and status='pending' and not revoked and expires>now()",
            [fid]
          )
        ).rows
      : []
    const invites = chef
      ? (
          await c.query(
            "select id,to_char(expires at time zone 'Asia/Shanghai','MM-DD HH24:MI') as until from invitations where family_id=$1 and not revoked and expires>now() order by expires desc",
            [fid]
          )
        ).rows
      : []
    return { members, pending, invites }
  }
  if (path === '/invites' && method === 'POST') {
    check(chef, 403, '仅厨师可邀请')
    const token = randomBytes(24).toString('hex')
    const { id } = (
      await c.query(
        'insert into invitations(family_id,creator,digest) values($1,$2,$3) returning id',
        [fid, uid, hash(token)]
      )
    ).rows[0]
    return { token, id }
  }
  const id = path.split('/')[2]
  if (!id) return
  check(/^[a-f0-9-]{36}$/.test(id) && path.split('/').length === 3)
  if (path.startsWith('/invites/') && method === 'DELETE') {
    check(chef, 403, '无权操作')
    const revoked = await c.query(
      'update invitations set revoked=true where family_id=$1 and id=$2',
      [fid, id]
    )
    check(revoked.rowCount, 404, '未找到邀请', 'INVITE_INVALID')
    return { ok: true }
  }
  if (path.startsWith('/join-requests/') && method === 'PATCH') {
    check(admin, 403, '仅管理员可审批')
    check(typeof b.approve === 'boolean')
    if (b.approve === true) {
      const application = await c.query(
        "select uid from join_requests where family_id=$1 and id=$2 and status='pending'",
        [fid, id]
      )
      check(application.rowCount, 409, '申请已处理或失效', 'APPLICATION_CLOSED')
      const current = await lockMembership(c, application.rows[0].uid)
      check(!current, 409, '申请人已有家庭', 'HAS_FAMILY')
    }
    const r = await c.query(
      "update join_requests j set status=$3 from invitations i where j.family_id=$1 and j.id=$2 and j.invite=i.id and not revoked and expires>clock_timestamp() and status='pending' returning j.uid",
      [fid, id, b.approve === true ? 'approved' : 'rejected']
    )
    check(r.rowCount, 409, '申请已处理或失效', 'APPLICATION_CLOSED')
    if (b.approve === true) await addMember(c, fid, r.rows[0].uid, 'member')
    return { ok: true }
  }
  if (path.startsWith('/members/') && method === 'PATCH') {
    const target = b.role
    check(admin || (id === uid && target === 'remove'), 403, '无权操作')
    check(id !== uid || !admin, 409, '请先转让管理权')
    const args = [fid, id]
    check(
      (
        await c.query(
          'select 1 from family_members where family_id=$1 and uid=$2',
          args
        )
      ).rowCount,
      404,
      '成员不存在'
    )
    if (target === 'remove') {
      await c.query(
        `update orders o set active=false,version=o.version+1 from meals m
         where o.family_id=$1 and o.uid=$2 and o.active and o.family_id=m.family_id
         and o.meal_id=m.id and m.status='OPEN'
         and m.meal_date>=(clock_timestamp() at time zone 'Asia/Shanghai')::date`,
        args
      )
      await c.query(
        'delete from family_members where family_id=$1 and uid=$2',
        args
      )
    } else {
      check(target === 'member' || target === 'chef' || target === 'admin')
      if (target === 'admin')
        await c.query(
          "update family_members set role='chef' where family_id=$1 and uid=$2",
          [fid, uid]
        )
      await c.query(
        'update family_members set role=$3 where family_id=$1 and uid=$2',
        [...args, target]
      )
    }
    await refreshMeals(c, fid)
    if (target === 'remove' || target === 'member')
      await c.query(
        'update invitations set revoked=true where family_id=$1 and creator=$2',
        args
      )
    return { ok: true }
  }
}
