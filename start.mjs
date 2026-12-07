import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const children = new Set()
let stopping = false

function stop(code) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) child.kill()
}

const onInterrupt = () => stop(130)
const onTerminate = () => stop(143)
process.once('SIGINT', onInterrupt)
process.once('SIGTERM', onTerminate)

function run(npm, script) {
  const cwd = fileURLToPath(new URL('.', import.meta.url))
  const child = spawn(process.execPath, [npm, 'run', script], { cwd, stdio: 'inherit' })
  children.add(child)
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code, signal) => {
      children.delete(child)
      if (code === 0) resolve()
      else reject(new Error(`npm run ${script} exited with ${signal ?? `code ${code}`}`))
    })
  })
}

try {
  const npm = process.env.npm_execpath
  if (!npm) throw new Error('Run npm start from the project root.')
  await run(npm, 'setup')
  if (!stopping) await run(npm, 'build')
  if (!stopping) {
    process.off('SIGINT', onInterrupt)
    process.off('SIGTERM', onTerminate)
    await import('./backend/dist/index.js')
  }
} catch (error) {
  if (!stopping) {
    console.error(error.message)
    stop(1)
  }
}
