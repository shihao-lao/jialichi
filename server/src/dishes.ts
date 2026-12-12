import sharp from 'sharp'
import { check, clean, Failure, type Context } from './db'
export async function dishes({ c, fid, path, role, method, b }: Context) {
  const [_, kind, id] = path.split('/')
  if (!fid || !['assets', 'dishes'].includes(kind)) return
  const chef = role !== 'member'
  if (method === 'GET') {
    if (kind === 'assets') {
      const r = await c.query(
        'select image from assets a where family_id=$1 and id=$2 and ($3 or exists(select 1 from dishes d where d.family_id=a.family_id and d.asset=a.id and live))',
        [fid, id, chef]
      )
      check(r.rowCount, 404, '图片不存在')
      return {
        image: 'data:image/jpeg;base64,' + r.rows[0].image.toString('base64')
      }
    }
    return (
      await c.query(
        'select id,name,c,description as "desc",minutes as time,live,asset,version from dishes where family_id=$1 and (live or $2) order by name,id',
        [fid, chef]
      )
    ).rows
  }
  check(chef, 403, '仅厨师可管理菜品')
  if (kind === 'assets' && method === 'POST') {
    const bytes = Buffer.from(clean(b.image, 1400000), 'base64')
    check(
      bytes.length <= 1048576 &&
        ['ffd8ff', '89504e'].includes(bytes.subarray(0, 3).toString('hex')),
      422,
      '请选择 1MB 内 JPG 或 PNG 图片'
    )
    let img
    try {
      img = await sharp(bytes, { limitInputPixels: 20000000 })
        .rotate()
        .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 75 })
        .toBuffer()
    } catch {
      throw new Failure(422, '图片无法读取')
    }
    await c.query(
      "delete from assets a where family_id=$1 and created<now()-interval '1 day' and not exists(select 1 from dishes where family_id=a.family_id and asset=a.id)",
      [fid]
    )
    return (
      await c.query(
        'insert into assets(family_id,image) values($1,$2) returning id',
        [fid, img]
      )
    ).rows[0]
  }
  check(
    kind === 'dishes' &&
      ((method === 'POST' && !id) || (method === 'PATCH' && id))
  )
  const minutes = b.time ? Number(b.time) : null
  check(
    Number.isInteger(b.c) &&
      Number(b.c) >= 1 &&
      Number(b.c) <= 4 &&
      (minutes === null ||
        (Number.isInteger(minutes) && minutes > 0 && minutes < 1000)) &&
      typeof b.live === 'boolean'
  )
  if (b.asset)
    check(
      (
        await c.query('select 1 from assets where family_id=$1 and id=$2', [
          fid,
          b.asset
        ])
      ).rowCount,
      404,
      '图片不存在'
    )
  const fields = [
    fid,
    clean(b.name, 16),
    b.c,
    clean(b.desc ?? '', 30, 0),
    minutes,
    b.asset || null,
    b.live
  ]
  const r = id
    ? await c.query(
        'update dishes set name=$2,c=$3,description=$4,minutes=$5,asset=$6,live=$7,version=version+1 where family_id=$1 and id=$8 and version=$9 returning id,version',
        [...fields, id, b.version]
      )
    : await c.query(
        'insert into dishes(family_id,name,c,description,minutes,asset,live) values($1,$2,$3,$4,$5,$6,$7) returning id,version',
        fields
      )
  check(r.rowCount, 409, '菜品已变化，请刷新')
  if (b.wishId) {
    check(!id && b.live === true)
    const updated = await c.query(
      "update wishes set state='published',dish_id=$3 where family_id=$1 and id=$2 and state='pending'",
      [fid, b.wishId, r.rows[0].id]
    )
    check(updated.rowCount, 409, '意向已被处理，请刷新')
  }
  if (id)
    await c.query(
      "update meals set version=version+1 where family_id=$1 and status='OPEN' and meal_date>=(now() at time zone 'Asia/Shanghai')::date",
      [fid]
    )
  return r.rows[0]
}
