import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import { handleCommunity } from '../../server/transport'
import { cleanupOctatrackDiagnostics } from '../../server/octatrack-diagnostics'
import { digest } from '../../server/security'
import { STABILITY_SHARE_GONE, STABILITY_SHARES_ACTIVE_MAX, type PublicStability, type StabilityShare, type StabilityShareCreated } from './stability-contract'

const databases: DatabaseSync[] = []
afterEach(() => { databases.splice(0).forEach(db => db.close()); vi.useRealTimers() })
const HOUR = 3600000, DAY = 86400000

async function fixture() {
  const server = await testServer(); databases.push(server.db)
  // An administrator session lasts 8 hours: `login` starts a new one after the clock moves on.
  const login = async () => { admin = (await (await server.call('/auth/admin', 'POST', { key: 'e'.repeat(64) })).json()).token as string; return admin }
  let admin = ''; await login()
  const create = (body: unknown) => server.call('/admin/stability/shares', 'POST', body, '', admin)
  const list = async () => (await (await server.call('/admin/stability/shares', 'GET', undefined, '', admin)).json() as { shares: StabilityShare[] }).shares
  const revoke = (id: string) => server.call('/admin/stability/shares/' + id + '/revoke', 'POST', {}, '', admin)
  /** The viewer: no session, no Origin of a signed-in page needed, the secret in the header only. */
  const view = (token: string | null, ip = '198.51.100.7', query = '') => {
    const headers = new Headers({ 'CF-Connecting-IP': ip })
    if (token !== null) headers.set('X-Stability-Share', token)
    return handleCommunity(new Request('https://api.example.test/api/stability/shared' + query, { headers }), server.env)
  }
  const row = (id: string) => server.db.prepare('SELECT * FROM stability_shares WHERE id=?').get(id) as Record<string, string | null> | undefined
  return { ...server, get admin() { return admin }, login, create, list, revoke, view, row }
}

describe('Stability share links', () => {
  it('shows the secret once, stores only its SHA-256, and lists links without it', async () => {
    const { create, list, row, db } = await fixture()
    const response = await create({ label: '  Elektron — product team ', days: 30 })
    expect(response.status).toBe(201)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const made = await response.json() as StabilityShareCreated
    expect(Object.keys(made).sort()).toEqual(['createdAt', 'expiresAt', 'id', 'label', 'token'])
    expect(made.label).toBe('Elektron — product team')
    expect(made.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Date.parse(made.expiresAt) - Date.parse(made.createdAt)).toBe(30 * DAY)
    const stored = row(made.id)!
    expect(stored.token_hash).toBe(await digest(made.token))
    expect(stored.created_by).toBeNull() // the administrator key
    expect(JSON.stringify(db.prepare('SELECT * FROM stability_shares').all())).not.toContain(made.token)
    const shares = await list()
    expect(shares).toEqual([{ id: made.id, label: made.label, createdAt: made.createdAt, expiresAt: made.expiresAt, revokedAt: null, lastViewedAt: null, status: 'active' }])
    expect(JSON.stringify(shares)).not.toContain(made.token)
    // Each link gets its own secret.
    const second = await (await create({ label: 'Maintainer', days: 7 })).json() as StabilityShareCreated
    expect(second.token).not.toBe(made.token)
    expect((await list()).map(share => share.label)).toEqual(['Maintainer', 'Elektron — product team'])
  })

  it('opens the administrators’ answer for a valid link, private and never indexed, without a session', async () => {
    const { create, view, call, admin, env } = await fixture()
    const { token } = await (await create({ label: 'Elektron', days: 7 })).json() as StabilityShareCreated
    const response = await view(token)
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('private, no-store')
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex')
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
    const shared = await response.json() as PublicStability
    const own = await (await call('/admin/stability', 'GET', undefined, '', admin)).json() as PublicStability
    expect(shared).toEqual(own)
    // The secret is never read from the address.
    const inQuery = await handleCommunity(new Request('https://api.example.test/api/stability/shared?token=' + token), env)
    expect(inQuery.status).toBe(404)
  })

  it('scopes both reads to the selected machine only after checking access', async () => {
    const { create, view, call, admin } = await fixture()
    const { token } = await (await create({ label: 'Devices', days: 7 })).json() as StabilityShareCreated
    const query = '?machine=digitakt-ii'
    expect((await view(null, undefined, query)).status).toBe(404)
    expect((await call('/admin/stability' + query)).status).toBe(403)
    for (const response of [await view(token, undefined, query), await call('/admin/stability' + query, 'GET', undefined, '', admin)]) {
      expect(response.status).toBe(200)
      expect(response.headers.get('Cache-Control')).toContain('no-store')
      const body = await response.text()
      expect(JSON.parse(body)).toMatchObject({ machine: 'digitakt-ii', through: null })
      expect(JSON.parse(body).daily).toHaveLength(30)
      expect(body).not.toMatch(/username|sharer|crc|bytes|sharer_id|moduleId|guest|device_log/)
    }
    expect((await call('/admin/stability?machine=bad', 'GET', undefined, '', admin)).status).toBe(400)
    expect((await view(token, undefined, '?machine=bad')).status).toBe(400)
  })

  it('answers unknown, malformed, expired and withdrawn links with the same 404', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.parse('2026-11-30T12:00:00Z'))
    const { create, revoke, view, list, row, login } = await fixture()
    const expired = await (await create({ label: 'Short', days: 7 })).json() as StabilityShareCreated
    const withdrawn = await (await create({ label: 'Withdrawn', days: 90 })).json() as StabilityShareCreated
    const revoked = await revoke(withdrawn.id)
    expect(revoked.status).toBe(200)
    expect((await revoked.json() as StabilityShare).status).toBe('revoked')
    expect(row(withdrawn.id)!.revoked_at).toBe('2026-11-30T12:00:00.000Z')
    expect((await revoke(withdrawn.id)).status).toBe(200) // withdrawing twice keeps the first time
    expect(row(withdrawn.id)!.revoked_at).toBe('2026-11-30T12:00:00.000Z')
    vi.setSystemTime(Date.parse('2026-12-07T12:00:00Z')); await login()
    const answers = await Promise.all([view('x'.repeat(43)), view('short'), view(null), view(expired.token), view(withdrawn.token)].map(async promise => {
      const response = await promise
      return { status: response.status, body: await response.text(), cache: response.headers.get('Cache-Control'), robots: response.headers.get('X-Robots-Tag') }
    }))
    for (const answer of answers) expect(answer).toEqual({ status: 404, body: JSON.stringify({ error: STABILITY_SHARE_GONE }), cache: 'private, no-store', robots: 'noindex' })
    expect(STABILITY_SHARE_GONE).toBe('This link has expired or was withdrawn.')
    expect((await list()).map(share => [share.label, share.status])).toEqual([['Withdrawn', 'revoked'], ['Short', 'expired']])
    expect((await revoke('00000000-0000-4000-8000-000000000000')).status).toBe(404)
    expect((await revoke('not-an-id')).status).toBe(404)
  })

  it('throttles failed lookups per address, never a valid viewer', async () => {
    const { create, view } = await fixture()
    const { token } = await (await create({ label: 'Elektron', days: 7 })).json() as StabilityShareCreated
    for (let index = 0; index < 30; index++) expect((await view('y'.repeat(43), '203.0.113.9')).status).toBe(404)
    expect((await view('y'.repeat(43), '203.0.113.9')).status).toBe(429)
    expect((await view(token, '203.0.113.9')).status).toBe(429) // the address is refused before any lookup
    for (let index = 0; index < 40; index++) expect((await view(token, '203.0.113.10')).status).toBe(200)
  })

  it('records the last view at most once an hour', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.parse('2026-11-30T12:00:00Z'))
    const { create, view, row, db } = await fixture()
    const made = await (await create({ label: 'Elektron', days: 30 })).json() as StabilityShareCreated
    const writes = () => (db.prepare('SELECT total_changes() AS n').get() as { n: number }).n
    vi.setSystemTime(Date.parse('2026-11-30T12:05:00Z'))
    expect((await view(made.token)).status).toBe(200)
    expect(row(made.id)!.last_viewed_at).toBe('2026-11-30T12:05:00.000Z')
    const before = writes()
    // Polls while the stored answer is fresh write nothing at all; later ones in the hour leave the link alone.
    for (const minute of [10, 20, 29]) {
      vi.setSystemTime(Date.parse('2026-11-30T12:05:00Z') + minute * 60000)
      expect((await view(made.token)).status).toBe(200)
    }
    expect(writes()).toBe(before)
    vi.setSystemTime(Date.parse('2026-11-30T13:04:00Z'))
    expect((await view(made.token)).status).toBe(200)
    expect(row(made.id)!.last_viewed_at).toBe('2026-11-30T12:05:00.000Z')
    vi.setSystemTime(Date.parse('2026-11-30T13:05:00Z'))
    await view(made.token)
    expect(row(made.id)!.last_viewed_at).toBe('2026-11-30T13:05:00.000Z')
  })

  it('validates strictly and caps active links', async () => {
    const { create, list } = await fixture()
    for (const body of [{}, { label: 'A' }, { days: 30 }, { label: '', days: 30 }, { label: '   ', days: 30 }, { label: 'x'.repeat(81), days: 30 }, { label: 'Two\nlines', days: 30 },
      { label: 'A', days: 14 }, { label: 'A', days: '30' }, { label: 'A', days: 30.5 }, { label: 7, days: 30 }, { label: 'A', days: 30, token: 'mine' }, { label: 'A', days: 30, expiresAt: '2030-01-01' }])
      expect((await create(body)).status, JSON.stringify(body)).toBe(400)
    expect((await create({ label: 'x'.repeat(80), days: 90 })).status).toBe(201)
    for (let index = 1; index < STABILITY_SHARES_ACTIVE_MAX; index++) expect((await create({ label: 'Link ' + index, days: 7 })).status).toBe(201)
    const refused = await create({ label: 'One more', days: 7 })
    expect(refused.status).toBe(409)
    expect((await refused.json() as { error: string }).error).toContain('Withdraw one first')
    expect(await list()).toHaveLength(STABILITY_SHARES_ACTIVE_MAX)
  })

  it('keeps every share route to administrators', async () => {
    const { call, create, db, env, admin } = await fixture()
    const made = await (await create({ label: 'Elektron', days: 7 })).json() as StabilityShareCreated
    db.prepare("INSERT INTO users(id,display_name,username,email_verified) VALUES('member','member','member',1)").run()
    db.prepare('INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)').run(await digest('m'.repeat(64)), 'member', Math.floor(Date.now() / 1000) + 600)
    for (const session of ['', 'm'.repeat(64)]) {
      expect((await call('/admin/stability/shares', 'POST', { label: 'Me', days: 7 }, session)).status).toBe(403)
      expect((await call('/admin/stability/shares', 'GET', undefined, session)).status).toBe(403)
      expect((await call('/admin/stability/shares/' + made.id + '/revoke', 'POST', {}, session)).status).toBe(403)
    }
    // A link's secret opens the viewer route only, never an administrator route.
    const headers = new Headers({ 'X-Stability-Share': made.token })
    expect((await handleCommunity(new Request('https://api.example.test/api/admin/stability', { headers }), env)).status).toBe(403)
    expect((await handleCommunity(new Request('https://api.example.test/api/admin/stability/shares', { headers }), env)).status).toBe(403)
    // A post from another site is refused before the administrator check.
    expect((await call('/admin/stability/shares', 'POST', { label: 'Me', days: 7 }, '', admin, 'https://evil.example')).status).toBe(403)
    expect(db.prepare('SELECT COUNT(*) AS n FROM stability_shares WHERE revoked_at IS NULL').get()).toEqual({ n: 1 })
  })

  it('deletes a link 30 days after it expired or was withdrawn', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.parse('2026-11-30T12:00:00Z'))
    const { create, revoke, env, db, login } = await fixture()
    const short = await (await create({ label: 'Short', days: 7 })).json() as StabilityShareCreated
    const withdrawn = await (await create({ label: 'Withdrawn', days: 90 })).json() as StabilityShareCreated
    await create({ label: 'Long', days: 90 })
    vi.setSystemTime(Date.parse('2026-12-01T12:00:00Z')); await login()
    expect((await revoke(withdrawn.id)).status).toBe(200)
    const left = () => (db.prepare('SELECT label FROM stability_shares ORDER BY label').all() as { label: string }[]).map(row => row.label)
    const cleanup = (ms: number) => cleanupOctatrackDiagnostics(env.DB!, new Date(ms))
    await cleanup(Date.parse('2026-12-31T11:00:00Z'))
    expect(left()).toEqual(['Long', 'Short', 'Withdrawn'])
    await cleanup(Date.parse('2026-12-31T13:00:00Z')) // 30 days after the withdrawal
    expect(left()).toEqual(['Long', 'Short'])
    await cleanup(Date.parse(short.expiresAt) + 30 * DAY - HOUR)
    expect(left()).toEqual(['Long', 'Short'])
    await cleanup(Date.parse(short.expiresAt) + 30 * DAY + HOUR) // 30 days after it expired
    expect(left()).toEqual(['Long'])
  })
})
