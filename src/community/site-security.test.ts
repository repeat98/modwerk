import { afterEach, expect, it, vi } from 'vitest'
import { serveSite } from '../../server/site'
import { COMMUNITY_RULES_VERSION } from '../legal/policy'
import { testServer } from './test-server'

const site = 'https://octamod.test'
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('keeps account credentials in a host cookie, rejects cross-site changes, and revokes role and login', async () => {
  const { db, env, call } = await testServer()
  const email = 'player@example.test', password = 'a synthetic passphrase for tests', username = 'player'
  let mail = ''
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => {
    mail = JSON.parse(String(init?.body)).text
    return Response.json({ id: crypto.randomUUID() })
  })
  let cookie = ''
  const send = (path: string, data?: object, extra?: Record<string,string>) =>
    serveSite(new Request(site + '/api/auth/' + path, { method: data ? 'POST' : 'GET',
      headers: { Origin: site, Cookie: cookie, 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(data) }),env)
  try {
    expect((await call('/auth/register', 'POST', { username, email, password, rulesVersion: COMMUNITY_RULES_VERSION })).status).toBe(202)
    const token = mail.match(/#account\/verify\/([^\s]+)/)![1]
    const login = await send('verify', { token, password })
    expect(login.status).toBe(200)
    expect(login.headers.has('X-Octamod-Session')).toBe(false)
    expect(login.headers.get('X-Octamod-Session-Revision')).toMatch(/^v1-/)
    const value = login.headers.get('Set-Cookie')!
    expect(value).toMatch(/^__Host-modwerk-member=.+; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=604800$/)
    cookie = value.split(';')[0]
    db.prepare('UPDATE users SET is_admin=1 WHERE username=?').run(username)
    expect(await (await send('session')).json()).toMatchObject({ admin:true, user:{username} })
    // As sign-in stores it. SQLite's datetime() leaves out the zone, so west of UTC the session read as a new one.
    db.prepare('UPDATE auth_sessions SET createdAt=?').run(new Date(Date.now() - 20 * 60_000).toISOString())
    const stale = await serveSite(new Request(site+'/api/admin/remote-sessions', { method:'POST', headers:{ Origin:site, Cookie:cookie } }),env)
    expect(stale.status).toBe(403)
    expect(await stale.json()).toMatchObject({ error:expect.stringMatching(/Sign in again/) })
    db.prepare('UPDATE users SET is_admin=0 WHERE username=?').run(username)
    expect(await (await send('session')).json()).toMatchObject({ admin:false, user:{username} })
    expect((await send('logout', {}, { Origin:'https://other.test' })).status).toBe(403)
    expect((await send('logout', {}, { 'X-Modwerk-Session-Revision':'previous' })).status).toBe(409)
    expect((await send('admin', {key:'e'.repeat(64)})).status).toBe(403)
    expect((await send('logout', {})).headers.get('Set-Cookie')).toContain('Max-Age=0')
    expect(await (await send('session')).json()).toMatchObject({ user:null })
  } finally { db.close() }
})

it('preserves embed policy and withholds private headers from static hosting', async () => {
  const origin = vi.spyOn(globalThis,'fetch').mockResolvedValue(new Response('page',{headers:{'Content-Security-Policy':"frame-src https://ko-fi.com"}}))
  const page = await serveSite(new Request(site+'/octatrack/',{headers:{Cookie:'private', Authorization:'private'}}),{APP_URL:site})
  const sent = new Headers(origin.mock.calls[0][1]?.headers)
  expect(sent.has('Cookie') || sent.has('Authorization')).toBe(false)
  expect(page.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
  expect(page.headers.get('Content-Security-Policy')).toContain('frame-src https://ko-fi.com')
  expect(page.headers.get('X-Frame-Options')).toBe('DENY')
})

it('removes legacy web credentials, persists only markers and cancels work after another tab switches accounts', async () => {
  vi.resetModules()
  vi.stubGlobal('document', {})
  vi.stubGlobal('location', new URL(site))
  vi.stubEnv('VITE_COMMUNITY_API_URL', site+'/api')
  const legacy = 'octamod.community.session:https://old.test/api', key = 'octamod.community.session:'+site+'/api'
  const values:Record<string,string> = { [legacy]:'f'.repeat(64) }
  vi.stubGlobal('localStorage',Object.assign(values,{getItem:(k:string)=>values[k],setItem:(k:string,v:string)=>{values[k]=v},removeItem:(k:string)=>{delete values[k]}}))
  const change = 'v1-'+'a'.repeat(64)
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({}, {headers:{'X-Octamod-Session-Revision':change}})))
  const {post, scopedApi}=await import('./api')
  expect(values[legacy]).toBeUndefined()
  await post('/auth/login',{})
  expect(values[key]).toBe(change)
  const client=scopedApi()
  values[key]='v1-'+'b'.repeat(64)
  await expect(client.request('/notifications')).rejects.toMatchObject({name:'AbortError'})
})

it('sends social sign-in starts to the configured callback host without forwarding the site cookie', async () => {
  const path = '/api/auth/sso/start/' + 'a'.repeat(64)
  const result = await serveSite(new Request(site+path, {headers:{Cookie:'private'}}),
    {APP_URL:site, AUTH_BASE_URL:'https://login.example.test/api/auth'})
  expect(result.headers.get('Location')).toBe('https://login.example.test'+path)
  expect(result.headers.has('Set-Cookie')).toBe(false)
})

it('preserves sign-in on split hosting and removes emergency credentials', async () => {
  vi.resetModules()
  vi.stubGlobal('document', {})
  vi.stubGlobal('location', new URL(site))
  const api = 'https://other.example.test/api'
  vi.stubEnv('VITE_COMMUNITY_API_URL',api)
  const key = 'octamod.community.session:'+api, emergency = 'octamod.community.admin:'+api
  const values:Record<string,string> = {[key]:'a'.repeat(64), [emergency]:'b'.repeat(64)}
  const storage=Object.assign(values,{getItem:(k:string)=>values[k],removeItem:(k:string)=>{delete values[k]}})
  vi.stubGlobal('localStorage',storage)
  vi.stubGlobal('sessionStorage',storage)
  const {hasSavedSession}=await import('./api')
  expect(hasSavedSession()).toBe(true)
  expect(values[emergency]).toBeUndefined()
})
