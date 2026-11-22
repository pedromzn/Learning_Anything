/**
 * The Learning Anything server: the API (`/api`) and the web app on the SAME port.
 *
 * - `npm run dev`: Vite runs as middleware (with hot reload) — no second process, no proxy.
 * - `npm start`: serves the already built `dist/`.
 *
 * - the desktop app (Electron main) imports `createApp()` and listens on a random port of its own.
 *
 * There is no login: the app is local and for a single person. It listens on 127.0.0.1, every request goes through the
 * Host/Origin check and every `/api` route through the session token (`security.ts`): any website open in the browser
 * can try to call 127.0.0.1.
 */

import express from 'express'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import '../shared/zodPortuguese.js'
import { config } from './config.js'
import { apiRouter } from './api.js'
import { handleError } from './errors.js'
import { checkHostAndOrigin, handOutSession, requireToken, sessionToken } from './security.js'
import { clearSession, installKit, writeSession } from './agent/kit.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** The guarded API: Host/Origin on everything, the token on `/api`. Shared with the tests, so they test the real lock. */
export function mountApi(app: express.Express, token: string = sessionToken): express.Express {
  app.disable('x-powered-by')
  app.use(checkHostAndOrigin)
  app.use(handOutSession(token))
  app.use('/api', requireToken(token))
  app.use(express.json({ limit: '1mb' }))
  app.use('/api', apiRouter)
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Route not found.', code: 'not_found' }))
  app.use('/api', handleError)
  return app
}

export async function createApp({ token = sessionToken }: { token?: string } = {}) {
  const app = mountApi(express(), token)

  if (config.production) {
    const dist = path.join(ROOT, 'dist')
    if (!existsSync(path.join(dist, 'index.html'))) throw new Error('Run `npm run build` first (or use `npm run dev`).')
    app.use(express.static(dist, { index: false, maxAge: '1h' }))
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')))
  } else {
    const { createServer } = await import('vite')
    const vite = await createServer({
      configFile: path.join(ROOT, 'vite.config.ts'),
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  }
  return app
}

/**
 * What runs once the server listens (dev, \`npm start\` and the desktop app alike): in a separate workspace, the agent
 * kit and the session file the AI's validator reads. A failure here never stops the app — it only means the AI side is
 * degraded, and the console says why.
 */
export function startServices(port: number, token: string = sessionToken): () => void {
  try {
    installKit()
    writeSession(port, token)
  } catch (error) {
    console.warn('The agent kit was not installed in the workspace:', error instanceof Error ? error.message : error)
  }
  const cleanup = () => clearSession()
  process.once('exit', cleanup)
  return cleanup
}

const entryPoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (entryPoint) {
  const app = await createApp()
  const server = app.listen(config.port, config.host, () => {
    startServices((server.address() as import('node:net').AddressInfo).port)
    console.log(
      `\n  ✦ Learning Anything at http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}\n`,
    )
  })
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => process.exit(0))
}
