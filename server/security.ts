/**
 * The local API's lock. The server listens on 127.0.0.1, but that does not make it private: any website open in the
 * person's browser can send requests to 127.0.0.1. Two checks close that:
 *
 * 1. **Host and Origin** (every request, page included): a DNS-rebinding attack reaches us under the attacker's
 *    hostname, so only `127.0.0.1`, `localhost` and `[::1]` are accepted; a cross-site request carries a foreign
 *    `Origin`, which is refused.
 * 2. **A per-session token** on every `/api` route. The server hands it to its own page as a cookie (`HttpOnly`,
 *    `SameSite=Strict`, set with the page itself), so every same-origin request carries it — `fetch`, the event
 *    stream, and also what the page loads by URL: the HLS video, posters, subtitles, Mandy's audio, the focus models.
 *    Another site cannot read the cookie, and its requests do not carry it. Scripts (the AI's validator, the tests)
 *    send the token in the `X-LA-Token` header instead.
 *
 * The token is random per process (or `LA_API_TOKEN`, for a fixed one in development — removed from the environment as
 * soon as it is read, so no child process inherits it). Rotating it is a restart.
 * Copied from Find Dreams (which uses a header and a meta tag), adapted to a page that loads media from the API.
 */

import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { RequestHandler } from 'express'

export const TOKEN_HEADER = 'x-la-token'
export const TOKEN_COOKIE = 'la_session'

export const sessionToken: string = process.env.LA_API_TOKEN || randomBytes(32).toString('base64url')
// never leave it in the environment: every agent the app starts inherits it, and the AI must not get the page's session
delete process.env.LA_API_TOKEN

/**
 * A second, narrow token for the AI's validator in a workspace (`.learning/session.json`): it opens `/api/check`
 * and nothing else. The AI can read that file; it must not get the page's session, which reaches the person's
 * progress and publishes to the community with their GitHub account.
 */
export const checkToken: string = randomBytes(32).toString('base64url')
const CHECK_PATH = '/check'

const LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** `127.0.0.1:3040` → `127.0.0.1`; `[::1]:3040` → `[::1]`. Null when the header is malformed. */
function hostname(host: string | undefined): string | null {
  if (!host) return null
  const m = /^(\[[0-9a-f:]+\]|[^:]+)(?::\d{1,5})?$/i.exec(host.trim())
  return m ? m[1]!.toLowerCase() : null
}

/** Refuses requests whose Host is not a loopback name, or whose Origin is a different site. */
export const checkHostAndOrigin: RequestHandler = (req, res, next) => {
  const host = req.headers.host
  const name = hostname(host)
  if (!name || !LOCAL_HOSTNAMES.has(name)) {
    res.status(403).json({ error: 'Forbidden host.', code: 'forbidden_host' })
    return
  }
  const origin = req.headers.origin
  if (origin !== undefined) {
    let same = false
    try {
      const url = new URL(origin)
      same = (url.protocol === 'http:' || url.protocol === 'https:') && url.host === host
    } catch {
      same = false
    }
    if (!same) {
      res.status(403).json({ error: 'Forbidden origin.', code: 'forbidden_origin' })
      return
    }
  }
  next()
}

function sameToken(given: string, expected: string): boolean {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** The session cookie's value, from the raw `Cookie` header (no cookie-parser dependency). */
function cookieToken(header: string | undefined): string | undefined {
  if (!header) return undefined
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === TOKEN_COOKIE) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return undefined
}

/** Every `/api` route requires the session token: the page's cookie, or the header (scripts, tests). */
export function requireToken(expected: string = sessionToken, check: string = checkToken): RequestHandler {
  return (req, res, next) => {
    const given = req.headers[TOKEN_HEADER] ?? cookieToken(req.headers.cookie)
    const narrow =
      req.method === 'POST' && req.path === CHECK_PATH && typeof given === 'string' && sameToken(given, check)
    if (!narrow && (typeof given !== 'string' || !sameToken(given, expected))) {
      res.status(401).json({ error: 'Missing or wrong session token.', code: 'unauthorized' })
      return
    }
    next()
  }
}

/** Gives the page its session: every non-API response sets the cookie (the page and its assets come from here). */
export function handOutSession(token: string = sessionToken): RequestHandler {
  return (req, res, next) => {
    if (!req.path.startsWith('/api')) {
      res.append('Set-Cookie', `${TOKEN_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict`)
    }
    next()
  }
}
