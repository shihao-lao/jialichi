// Local development only. Select exactly one family and never overwrite a photo.
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { gallery } = require('../mini/services/samples')
const { testDatabase } = require('./test-db')

async function importMenu(client, familyName) {
  const { rows } = await client.query(
    'select id from families where name=$1 for update',
    [familyName]
  )
  if (rows.length !== 1) throw new Error('请指定唯一的本机家庭名称')
  const fid = rows[0].id
  const changes = { created: 0, filled: 0, skipped: 0 }
  for (const d of gallery) {
    const current = await client.query(
      'select id,asset from dishes where family_id=$1 and name=$2',
      [fid, d.name]
    )
    if (current.rowCount > 1 || current.rows[0]?.asset) {
      changes.skipped++
      continue
    }
    const jpeg = readFileSync(join(__dirname, '..', 'mini', d.img))
    if (
      jpeg.length > 1048576 ||
      jpeg.readUInt16BE(0) !== 0xffd8 ||
      jpeg.readUInt16BE(jpeg.length - 2) !== 0xffd9
    )
      throw new Error('无效的样例图片 ' + d.name)
    const asset = (
      await client.query(
        'insert into assets(family_id,image) values($1,$2) returning id',
        [fid, jpeg]
      )
    ).rows[0].id
    if (current.rowCount) {
      await client.query(
        'update dishes set asset=$3,version=version+1 where family_id=$1 and id=$2',
        [fid, current.rows[0].id, asset]
      )
      changes.filled++
    } else {
      await client.query(
        'insert into dishes(family_id,name,c,description,minutes,asset,live) values($1,$2,$3,$4,$5,$6,true)',
        [fid, d.name, d.c, d.desc, d.time, asset]
      )
      changes.created++
    }
  }
  if (changes.created || changes.filled)
    await require('../dist/db').refreshMeals(client, fid)
  return changes
}
module.exports = { importMenu }
if (require.main === module) {
  testDatabase()
  const { transaction, pool } = require('../dist/db')
  const familyName = process.argv[2]
  if (!familyName) throw new Error('请提供本机家庭名称')
  transaction((client) => importMenu(client, familyName))
    .then(console.log)
    .catch((e) => {
      console.error(e.code || e.message)
      process.exitCode = 1
    })
    .finally(() => pool.end())
}
