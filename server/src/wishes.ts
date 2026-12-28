import { check, clean, type Context } from './db'
export async function wishes({ c, uid, fid, path, role, method, b }: Context) {
  if (!fid) return
  const chef = role === 'chef' || role === 'admin'
  if (path === '/wishes' && method === 'GET') {
    return (
      await c.query(
        `select w.id,w.name,w.note,u.name as author,w.state,d.live,
 case when w.state='published' and d.live then d.id end as "dishId"
 from wishes w join users u on u.id=w.uid
 left join dishes d on d.family_id=w.family_id and d.id=w.dish_id
 where w.family_id=$1 and (($2 and w.state='pending') or w.uid=$3)
 order by (w.state='pending') desc,w.created desc`,
        [fid, chef, uid]
      )
    ).rows
  }
  if (path === '/wishes' && method === 'POST') {
    const name = clean(b.name, 16)
    check(
      !(
        await c.query(
          'select 1 from dishes where family_id=$1 and name=$2 and live',
          [fid, name]
        )
      ).rowCount,
      409,
      '这道菜已上架，可以直接点菜'
    )
    const r = await c.query(
      'insert into wishes(family_id,uid,name,note) values($1,$2,$3,$4) on conflict do nothing returning id',
      [fid, uid, name, clean(b.note ?? '', 80, 0)]
    )
    check(r.rowCount, 409, '已向大厨提过这道菜')
    return r.rows[0]
  }
  const match = path.match(/^\/wishes\/([a-f0-9-]{36})\/decline$/)
  if (match && method === 'POST') {
    check(chef, 403, '仅大厨可处理意向')
    const r = await c.query(
      "update wishes set state='declined' where family_id=$1 and id=$2 and state='pending'",
      [fid, match[1]]
    )
    check(r.rowCount, 409, '意向已变化，请刷新')
    return { ok: true }
  }
}
