// SPDX-License-Identifier: Elastic-2.0
import type { Env } from './platform'
import { digest, getCookie, response } from './security'
import { handleCommunity } from './transport'

const member = '__Host-modwerk-member'
const developer = '__Host-modwerk-developer'
const marker = async (value: string) => value ? 'v1-' + await digest('browser-session:' + value) : ''
const cookie = (key: string, value: string) =>
  key + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + (value ? 604800 : 0)

async function page(request: Request) {
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
  // A zone route fetches the Pages origin. Never send an account cookie to static hosting.
  const headers = new Headers()
  for (const name of ['Accept', 'Accept-Encoding', 'If-None-Match', 'If-Modified-Since', 'Range', 'If-Range']) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  const upstream = await fetch(request.url, { method: request.method, headers, redirect: 'manual' })
  const outgoing = new Headers(upstream.headers)
  outgoing.delete('Set-Cookie')
  outgoing.append('Content-Security-Policy', "frame-ancestors 'none'")
  outgoing.set('X-Frame-Options', 'DENY')
  return new Response(upstream.body, { status: upstream.status, headers: outgoing })
}

/** Only the HTTPS site route translates browser credentials. OAuth callbacks and CLI clients
 * keep using the separate API host. The site never returns a reusable credential in a header. */
export async function serveSite(request: Request, env: Env, context?: Parameters<typeof handleCommunity>[2]) {
  const url = new URL(request.url)
  if (url.protocol !== 'https:' || !env.APP_URL || url.origin !== new URL(env.APP_URL).origin)
    return handleCommunity(request, env, context)
  if (!url.pathname.startsWith('/api/')) return page(request)
  // The OAuth state cookie belongs to the API host where the provider sends its callback.
  if (request.method === 'GET' && /^\/api\/auth\/sso\/start\/[a-f0-9]{64}$/.test(url.pathname) && env.AUTH_BASE_URL) {
    const start = new URL(url.pathname,env.AUTH_BASE_URL)
    if (start.origin !== url.origin) return Response.redirect(start.href,302)
  }
  const origin = request.headers.get('Origin'), site = request.headers.get('Sec-Fetch-Site')
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
  if ((write || origin !== null) && origin !== url.origin) return response({ error: 'Site origin required.' }, 403)
  if (site && site !== 'same-origin' && site !== 'none') return response({ error: 'Site request required.' }, 403)
  if (url.pathname === '/api/auth/admin') return response({ error: 'Use a named administrator account.' }, 403)
  if (url.pathname === '/api/developer/auth/start' && env.GITHUB_OAUTH_CALLBACK_URL) {
    const start = new URL('/api/developer/auth/start', env.GITHUB_OAUTH_CALLBACK_URL)
    if (start.origin !== url.origin) {
      start.search = url.search
      return Response.redirect(start.href, 302)
    }
  }

  const headers = new Headers(request.headers)
  for (const name of ['Cookie', 'Authorization', 'X-Modwerk-Developer', 'X-Octamod-Admin']) headers.delete(name)
  const session = getCookie(request, member), dev = getCookie(request, developer)
  const expected = headers.get('X-Modwerk-Session-Revision')
  if (expected !== null && expected !== await marker(session)) return response({ error: 'The signed-in account changed.' }, 409)
  if (session && /^[A-Za-z0-9_%+./=-]{40,600}$/.test(session)) headers.set('Authorization', 'Bearer ' + session)
  if (/^[a-f0-9]{64}$/.test(dev) && /^\/api\/(developer\/|issues\/|modules\/[a-z0-9-]+\/support$)/.test(url.pathname))
    headers.set('X-Modwerk-Developer', dev)
  const result = await handleCommunity(new Request(request, { headers }), { ...env, SESSION_TRANSPORT: 'bearer' }, context)
  if (result.status === 101) return result
  const outgoing = new Headers(result.headers)
  if (result.ok && url.pathname === '/api/auth/session' && request.method === 'GET')
    outgoing.set('X-Octamod-Session-Revision', await marker(session))
  for (const [name, key] of [['X-Octamod-Session', member], ['X-Modwerk-Developer', developer]]) {
    const value = outgoing.get(name)
    outgoing.delete(name)
    if (!result.ok || value === null) continue
    outgoing.append('Set-Cookie', cookie(key, value))
    outgoing.set(name + '-Revision', await marker(value))
    outgoing.set('Cache-Control', 'no-store')
  }
  outgoing.delete('Access-Control-Expose-Headers')
  outgoing.set('X-Frame-Options', 'DENY')
  outgoing.append('Content-Security-Policy', "frame-ancestors 'none'")
  return new Response(result.body, { status: result.status, headers: outgoing })
}
