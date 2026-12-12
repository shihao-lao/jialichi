import { migrate } from './db'
import { createApi } from './api'
async function main() {
  if (!process.env.DATABASE_URL) throw Error('DATABASE_URL missing')
  await migrate()
  createApi().listen(
    Number(process.env.PORT || 3409),
    process.env.HOST || '127.0.0.1',
    () => console.log('家里吃 API ready')
  )
}
main().catch((e) => {
  console.error(e.message)
  process.exit(1)
})
