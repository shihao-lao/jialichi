import { migrate, pool, cleanupSessions, Failure, check } from './db'
import { createApi } from './api'
async function main() {
  const { DATABASE_URL, WX_APP_ID, WX_SECRET, NODE_ENV, PORT, HOST } =
    process.env
  check(DATABASE_URL, 503, 'DATABASE_URL missing')
  if (NODE_ENV === 'production') {
    check(
      /^wx[a-f0-9]{16}$/.test(WX_APP_ID || ''),
      503,
      'WX_APP_ID missing or invalid'
    )
    check(WX_SECRET?.trim(), 503, 'WX_SECRET missing')
  }
  await migrate()
  await cleanupSessions()
  const timer = setInterval(
    () =>
      cleanupSessions().catch(() => console.error('SESSION_CLEANUP_FAILED')),
    3600000
  )
  timer.unref()
  const server = createApi()
  server.requestTimeout = 20000
  server.listen(Number(PORT || 3409), HOST || '127.0.0.1', () =>
    console.log('家里吃 API ready')
  )
  function shutdown() {
    clearInterval(timer)
    setTimeout(() => process.exit(1), 18000).unref()
    server.close(() => void pool.end())
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}
main().catch((e) => {
  console.error(
    e instanceof Failure
      ? e.message
      : 'Startup failed: check database connectivity and migrations'
  )
  process.exit(1)
})
