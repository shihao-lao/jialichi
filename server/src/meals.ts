import { check, clean, type Context } from './db'
function selected(ids: unknown) {
  check(
    Array.isArray(ids) &&
      ids.length > 0 &&
      ids.length <= 100 &&
      ids.every((id) => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id))
  )
  return [...new Set<string>(ids)]
}
export async function meals({ c, uid, fid, role, path, method, b }: Context) {
  if (!fid || !path.startsWith('/meals/')) return
  const { today, tomorrow } = (
    await c.query(
      "select d::text as today,(d+1)::text as tomorrow from (select (clock_timestamp() at time zone 'Asia/Shanghai')::date d) clock"
    )
  ).rows[0]
  const parts = path.split('/'),
    id = parts[2],
    action = parts.slice(3).join('/')
  const chef = role !== 'member'
  if (method === 'GET') {
    check(
      id === today || id === tomorrow,
      409,
      '日期已变化，请刷新',
      'DATE_CHANGED'
    )
    check(/^[012]$/.test(action))
    const args = [fid, id, action]
    await c.query(
      'insert into meals(family_id,meal_date,slot) values($1,$2,$3) on conflict do nothing',
      args
    )
    const meal = (
      await c.query(
        'select id,status,version,round_no as round from meals where family_id=$1 and meal_date=$2 and slot=$3 order by round_no desc limit 1',
        args
      )
    ).rows[0]
    const orders = (
      await c.query(
        `select o.uid,u.name,o.note,o.version,o.active,
 coalesce((select json_agg(json_build_object('id',i.dish_id,'name',i.name,'live',d.live,
   'currentName',case when $5 and d.live then d.name end) order by i.name)
   from order_items i join dishes d on d.id=i.dish_id and d.family_id=i.family_id
   where i.family_id=o.family_id and i.order_id=o.id),'[]') as items
 from orders o join users u on u.id=o.uid where o.family_id=$1 and o.meal_id=$2 and (o.uid=$3 or ($4 and o.active)) order by o.uid`,
        [fid, meal.id, uid, chef, chef && meal.status === 'OPEN']
      )
    ).rows
    const mine = orders.find((o) => o.uid === uid)
    const final = (
      await c.query(
        'select dish_id as id,name from meal_dishes where family_id=$1 and meal_id=$2 order by name',
        [fid, meal.id]
      )
    ).rows
    const history =
      meal.round === 1
        ? []
        : (
            await c.query(
              `
    select m.round_no as round,
    (select string_agg(md.name,'、' order by md.name) from meal_dishes md where md.family_id=m.family_id and md.meal_id=m.id) as menu,
    (select string_agg(u.name || ' · ' || (select string_agg(i.name,'、' order by i.name) from order_items i where i.family_id=o.family_id and i.order_id=o.id) || case when o.note='' then '' else '（'||o.note||'）' end,chr(10) order by o.uid)
    from orders o join users u on u.id=o.uid where o.family_id=m.family_id and o.meal_id=m.id and o.active and ($5 or o.uid=$6)) as details
    from meals m where family_id=$1 and meal_date=$2 and slot=$3 and round_no<$4 order by round_no desc`,
              [...args, meal.round, chef, uid]
            )
          ).rows
    return {
      ...meal,
      today,
      tomorrow,
      role,
      history,
      chef,
      orders: orders.filter((o) => o.active),
      orderVersion: mine?.version || 0,
      final
    }
  }
  check(/^[a-f0-9-]{36}$/.test(id))
  const args = [fid, id]
  const meal = (
    await c.query(
      'select status,version,slot,round_no,meal_date::text as day from meals where family_id=$1 and id=$2 for update',
      args
    )
  ).rows[0]
  check(meal, 404, '未找到餐次')
  check(
    meal.day === today || meal.day === tomorrow,
    409,
    '本餐已过期',
    'DATE_CHANGED'
  )
  // The family row lock in api.ts serializes competing round transitions.
  const params = [fid, meal.day, meal.slot, meal.round_no]
  const newer = await c.query(
    'select 1 from meals where family_id=$1 and meal_date=$2 and slot=$3 and round_no>$4',
    params
  )
  check(!newer.rowCount, 409, '已开启新一轮，请刷新', 'ROUND_CHANGED')
  if (
    method === 'POST' &&
    ['reopen', 'next', 'confirm', 'ready'].includes(action) &&
    (action !== 'ready' || b.mealVersion !== undefined)
  )
    check(Number.isInteger(b.mealVersion))
  if (method === 'POST' && (action === 'reopen' || action === 'next')) {
    check(chef, 403, '只有大厨可以调整点单')
    check(
      b.mealVersion === meal.version,
      409,
      '餐次已变化，请刷新',
      'MEAL_CHANGED'
    )
    if (action === 'next') {
      check(
        meal.status === 'READY',
        409,
        '开饭后才能开启新一轮',
        'MEAL_CHANGED'
      )
      return (
        await c.query(
          'insert into meals(family_id,meal_date,slot,round_no) values($1,$2,$3,$4::integer+1) returning id,round_no as round',
          params
        )
      ).rows[0]
    }
    check(
      ['PREPARING', 'READY'].includes(meal.status),
      409,
      '本轮正在点单',
      'MEAL_CHANGED'
    )
    await c.query(
      'delete from meal_dishes where family_id=$1 and meal_id=$2',
      args
    )
    await c.query(
      'update orders o set active=false,version=version+1 where family_id=$1 and meal_id=$2 and active and not exists (select 1 from family_members m where m.uid=o.uid and m.family_id=o.family_id)',
      args
    )
    await c.query(
      "update meals set status='OPEN',version=version+1,confirmed_at=null,confirmed_by=null where family_id=$1 and id=$2",
      args
    )
    return { ok: true }
  }
  if (action === 'ready' && method === 'POST') {
    check(chef, 403, '仅厨师可操作')
    check(meal.day === today, 409, '请在用餐当天开饭', 'FUTURE_MEAL')
    check(
      b.mealVersion === undefined || b.mealVersion === meal.version,
      409,
      '菜单已变化，请刷新',
      'MEAL_CHANGED'
    )
    check(meal.status === 'PREPARING', 409, '餐次状态已变化', 'MEAL_CHANGED')
    await c.query(
      "update meals set status='READY',version=version+1 where family_id=$1 and id=$2",
      args
    )
    return { ok: true }
  }
  check(meal.status === 'OPEN', 409, '本餐已截止', 'MEAL_CLOSED')
  if (action === 'orders/me' && ['PUT', 'DELETE'].includes(method)) {
    check(Number.isInteger(b.orderVersion) && Number(b.orderVersion) >= 0)
    const key = [...args, uid]
    const old = (
      await c.query(
        'select version,active from orders where family_id=$1 and meal_id=$2 and uid=$3',
        key
      )
    ).rows[0]
    check(
      (old?.version || 0) === b.orderVersion,
      409,
      '本人点单已更新，请刷新',
      'ORDER_CHANGED'
    )
    if (method === 'DELETE') {
      check(old?.active, 409, '已撤单', 'ORDER_CHANGED')
      await c.query(
        "update orders set active=false,version=version+1,note='' where family_id=$1 and meal_id=$2 and uid=$3",
        key
      )
    } else {
      const ids = selected(b.ids)
      const order = (
        await c.query(
          `insert into orders(family_id,meal_id,uid,note) values($1,$2,$3,$4)
 on conflict(family_id,meal_id,uid) do update set note=excluded.note,active=true,version=orders.version+1 returning id`,
          [...key, clean(b.note ?? '', 120, 0)]
        )
      ).rows[0]
      await c.query(
        'delete from order_items where family_id=$1 and order_id=$2',
        [fid, order.id]
      )
      const rows = await c.query(
        'insert into order_items select family_id,$2,id,name from dishes where family_id=$1 and id=any($3::uuid[]) and live',
        [fid, order.id, ids]
      )
      check(
        rows.rowCount === ids.length,
        422,
        '有菜品已下架，请刷新后重选',
        'DISH_UNAVAILABLE'
      )
    }
    await c.query(
      'update meals set version=version+1 where family_id=$1 and id=$2',
      args
    )
    return {
      ok: true,
      orderVersion: Number(b.orderVersion) + 1,
      mealVersion: meal.version + 1
    }
  }
  check(action === 'confirm' && method === 'POST', 404, '未找到操作')
  check(chef, 403, '仅厨师可确认')
  check(
    meal.version === b.mealVersion,
    409,
    '点单有更新，请重新确认',
    'MEAL_CHANGED'
  )
  const ids = selected(b.ids)
  const rows = await c.query(
    `insert into meal_dishes select d.family_id,$2,d.id,d.name from dishes d where d.family_id=$1 and live and d.id=any($3::uuid[]) and exists(select 1 from order_items i join orders o on i.family_id=o.family_id and i.order_id=o.id where i.family_id=$1 and i.dish_id=d.id and o.meal_id=$2 and o.active)`,
    [...args, ids]
  )
  check(
    rows.rowCount === ids.length,
    409,
    '菜品已变化，请重新选择',
    'DISH_UNAVAILABLE'
  )
  await c.query(
    "update meals set version=version+1,status='PREPARING',confirmed_by=$3,confirmed_at=now() where family_id=$1 and id=$2",
    [...args, uid]
  )
  return { ok: true }
}
