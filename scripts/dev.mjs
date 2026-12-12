import { createServer } from 'vite'
import { server, startApi } from '../server/index.mjs'

const port = Number(process.env.VINYL_VITE_PORT || 5173)
const vite = await createServer({ server: { host: '127.0.0.1', port, strictPort: true } })
let stopping

function stop(code) {
  if (stopping) return stopping
  process.exitCode = code
  const apiClosed = new Promise((done) => {
    server.close(done)
    server.closeAllConnections()
  })
  stopping = Promise.allSettled([apiClosed, vite.close()])
  return stopping
}

process.once('SIGINT', () => { void stop(130) })
process.once('SIGTERM', () => { void stop(143) })
if (process.platform === 'win32') process.once('SIGBREAK', () => { void stop(130) })
else process.once('SIGHUP', () => { void stop(129) })

try {
  await startApi()
  if (!stopping) {
    await vite.listen()
    vite.printUrls()
  }
} catch (error) {
  console.error(error)
  await stop(1)
}
