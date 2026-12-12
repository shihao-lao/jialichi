import { randomBytes } from 'node:crypto'
import { check, clean, hash, type Context } from './db'
export async function family(ctx: Context) {
  const { c, uid, fid, path, role, b, method } = ctx
  const admin = role === 'admin',
    chef = role !== 'member'
  if (path === '/v1/me' && method === 'PATCH') {
    await c.query('update users set name=$2 where id=$1', [
      uid,
      clean(b.name, 16)
    ])
    return { ok: true }
  }
  if (path === '/v1/join-requests' && method === 'POST') {
    const invite = (
      await c.query(
        'select i.*,f.name from invitations i join families f on f.id=i.family_id where digest=$1 and not revoked and expires>now() for update of i',
        [hash(clean(b.token, 100))]
      )
    ).rows[0]
    check(invite, 404, '邀请无效或已过期')
    const args = [invite.family_id, uid]
    const member = await c.query(
      'select 1 from family_members where family_id=$1 and uid=$2',
      args
    )
    if (member.rowCount)
      return { joined: true, name: invite.name, id: invite.family_id }
    const old = (
      await c.query(
        'select status from join_requests where invite=$1 and uid=$2 order by status limit 1',
        [invite.id, uid]
      )
    ).rows[0]
    if (b.apply && !old) {
      await c.query(
        "update join_requests set status='expired' where family_id=$1 and uid=$2 and status='pending' and invite in (select id from invitations where revoked or expires<=now())",
        args
      )
      await c.query(
        'insert into join_requests(family_id,uid,invite) values($1,$2,$3) on conflict do nothing',
        [...args, invite.id]
      )
    }
    return {
      name: invite.name,
      state: old?.status || (b.apply ? 'pending' : 'new')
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
  if (path.startsWith('/invites/') && method === 'DELETE') {
    check(chef, 403, '无权操作')
    await c.query(
      'update invitations set revoked=true where family_id=$1 and id=$2',
      [fid, id]
    )
    return { ok: true }
  }
  if (path.startsWith('/join-requests/') && method === 'PATCH') {
    check(admin, 403, '仅管理员可审批')
    const r = await c.query(
      "update join_requests j set status=$3 from invitations i where j.family_id=$1 and j.id=$2 and j.invite=i.id and not revoked and expires>now() and status='pending' returning j.uid",
      [fid, id, b.approve === true ? 'approved' : 'rejected']
    )
    check(r.rowCount, 409, '申请已处理或失效')
    if (b.approve === true)
      await c.query(
        "insert into family_members values($1,$2,'member') on conflict do nothing",
        [fid, r.rows[0].uid]
      )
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
        `with removed as (update orders o set active=false,version=o.version+1 from meals m where o.family_id=$1 and o.uid=$2 and o.active and o.family_id=m.family_id and o.meal_id=m.id and m.status='OPEN' and m.meal_date>=(now() at time zone 'Asia/Shanghai')::date returning o.meal_id)
 update meals set version=version+1 where family_id=$1 and id in (select meal_id from removed)`,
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
    if (target === 'remove' || target === 'member')
      await c.query(
        'update invitations set revoked=true where family_id=$1 and creator=$2',
        args
      )
    return { ok: true }
  }
}
