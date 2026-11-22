import express from 'express'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { request } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mountApi } from './main.js'
import { checkToken } from './security.js'
import { openDb, setDb } from './progress/db.js'

const TOKEN = 'security-test-token'
let server: Server
let port: number

beforeAll(async () => {
  setDb(openDb(':memory:'))
  const app = mountApi(express(), TOKEN)
  app.get('/page', (_req, res) => res.send('<html></html>'))
  server = await new Promise((ok) => {
    const s = app.listen(0, '127.0.0.1', () => ok(s))
  })
  port = (server.address() as AddressInfo).port
})

afterAll(async () => {
  setDb(null)
  server.closeAllConnections()
  await new Promise((ok) => server.close(ok))
})

/** A raw request, so the test controls Host and Origin (fetch would not let it set Host). */
function send(path: string, headers: Record<string, string> = {}): Promise<{ status: number; cookie: string[] }> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, path, headers: { host: `127.0.0.1:${port}`, ...headers } },
      (res) => {
        res.resume()
        res.on('end', () => resolve({ status: res.statusCode ?? 0, cookie: res.headers['set-cookie'] ?? [] }))
      },
    )
    req.on('error', reject)
    req.end()
  })
}

describe('the local API lock', () => {
  it('refuses /api without the session token', async () => {
    expect((await send('/api/courses')).status).toBe(401)
    expect((await send('/api/courses', { 'x-la-token': 'wrong' })).status).toBe(401)
  })

  it('accepts the token in the header or in the session cookie the page receives', async () => {
    expect((await send('/api/courses', { 'x-la-token': TOKEN })).status).toBe(200)
    const page = await send('/page')
    expect(page.cookie.join()).toMatch(/la_session=security-test-token; Path=\/; HttpOnly; SameSite=Strict/)
    expect((await send('/api/courses', { cookie: `other=1; la_session=${TOKEN}` })).status).toBe(200)
  })

  it('the validator token opens /api/check and nothing else', async () => {
    const post = (path: string) =>
      new Promise<number>((resolve, reject) => {
        const req = request(
          {
            host: '127.0.0.1',
            port,
            path,
            method: 'POST',
            headers: { host: `127.0.0.1:${port}`, 'x-la-token': checkToken, 'content-type': 'application/json' },
          },
          (res) => {
            res.resume()
            res.on('end', () => resolve(res.statusCode ?? 0))
          },
        )
        req.on('error', reject)
        req.end(JSON.stringify({ command: 'validate', args: ['--all'] }))
      })
    expect(await post('/api/check')).toBe(200)
    expect(await post('/api/requests')).toBe(401)
    expect((await send('/api/courses', { 'x-la-token': checkToken })).status).toBe(401)
  })

  it('refuses another site and DNS rebinding, even with the token', async () => {
    expect((await send('/api/courses', { 'x-la-token': TOKEN, origin: 'https://evil.example' })).status).toBe(403)
    expect((await send('/api/courses', { 'x-la-token': TOKEN, host: 'evil.example:80' })).status).toBe(403)
    expect((await send('/page', { host: `attacker.test:${port}` })).status).toBe(403)
  })
})
