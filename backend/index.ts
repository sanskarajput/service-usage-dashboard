import { resolve } from 'node:path'
import { createApp } from './app.js'
import { loadDataset } from './dataset.js'

try {
  const port = Number(process.env.PORT ?? 3001)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.')
  const dataset = await loadDataset(resolve('data.json'))
  const origins = process.env.FRONTEND_ORIGINS?.split(',').map(origin => origin.trim()).filter(Boolean)
  const host = process.env.HOST ?? '127.0.0.1'
  const server = createApp(dataset, origins).listen(port, host)
  server.on('listening', () => console.log(`Operations API listening on ${host}:${port}`))
  server.on('error', error => {
    console.error('Could not listen:', error.message)
    process.exitCode = 1
  })
} catch (error) {
  console.error('Could not start:', error instanceof Error ? error.message : error)
  process.exitCode = 1
}
