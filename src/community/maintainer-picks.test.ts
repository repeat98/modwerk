import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import { handleCommunity } from '../../server/transport'
import { digest } from '../../server/security'
import { pickIds, MAX_PICKS, type DevicePicks } from './picks'
import { pickOptions, pickSetName } from './maintainer-picks'
import { MaintainerPicksPage } from '../components/MaintainerPicks'
import { usagePage } from './usage-pages'

const databases: DatabaseSync[] = []
afterEach(() => { databases.splice(0).forEach(db => db.close()) })

async function fixture() {
  const server = await testServer(); databases.push(server.db)
  Object.assign(server.env, { GITHUB_OAUTH_CLIENT_ID: 'picks-test', GITHUB_OAUTH_CLIENT_SECRET: 'synthetic-client-secret', GITHUB_OAUTH_CALLBACK_URL: 'https://api.example.test/api/developer/auth/callback' })
  const sessions: Record<string, string> = {}
  for (const [id, login, index] of [['rytm', 'npp1993', 1], ['owner', 'repeat98', 2], ['nobody', 'not-a-maintainer', 3], ['zoom', 'themanro', 4], ['laslo', 'Lasl00', 5]] as const) {
    server.db.prepare('INSERT INTO users(id,display_name,github_id,github_login) VALUES(?,?,?,?)').run(id, '@' + login, String(100 + index), login)
    sessions[id] = String(index).repeat(64)
    server.db.prepare('INSERT INTO developer_sessions(token_hash,user_id,client_hash,expires) VALUES(?,?,?,?)').run(await digest(sessions[id]), id, await digest('picks-test:synthetic-client-secret'), Math.floor(Date.now() / 1000) + 600)
  }
  // Nathaniel's forum account, linked to his GitHub account.
  server.db.prepare('INSERT INTO users(id,username,display_name,avatar_id) VALUES(?,?,?,?)').run('nathaniel-member', 'nathaniel_pavel', 'Nathaniel Pavel', 'pic1')
  server.db.prepare('INSERT INTO developer_member_links(developer_id,member_id) VALUES(?,?)').run('rytm', 'nathaniel-member')
  const call = (path: string, method = 'GET', body?: unknown, who?: string) => {
    const headers = new Headers({ Origin: 'https://octamod.test', 'CF-Connecting-IP': '192.0.2.1' })
    if (body !== undefined) headers.set('Content-Type', 'application/json')
    if (who) headers.set('X-Modwerk-Developer', sessions[who])
    return handleCommunity(new Request('https://api.example.test/api' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), server.env)
  }
  const picks = async () => (await (await call('/community/picks')).json() as { picks: DevicePicks[] }).picks
  return { ...server, call, picks }
}

describe('picks API', () => {
  it('lists every maintained device with the maintainer’s linked forum profile', async () => {
    const { picks } = await fixture()
    const rytm = (await picks()).find(pick => pick.device === 'analog-rytm-mkii')!
    expect(rytm).toMatchObject({ login: 'npp1993', username: 'nathaniel_pavel', displayName: 'Nathaniel Pavel', avatar: 'pic1', moduleIds: [], updatedAt: null })
    expect((await picks()).find(pick => pick.device === 'octatrack' && pick.login === 'repeat98')).toMatchObject({ login: 'repeat98', username: null, avatar: null })
  })

  it('lets only the device’s maintainer save its picks, from its own library', async () => {
    const { call, picks } = await fixture()
    const save = (body: unknown, who?: string) => call('/developer/picks', 'PUT', body, who)
    expect((await save({ device: 'analog-rytm-mkii', moduleIds: ['chorus'] })).status).toBe(401)
    expect((await save({ device: 'analog-rytm-mkii', moduleIds: ['chorus'] }, 'nobody')).status).toBe(401)
    expect((await save({ device: 'octatrack', moduleIds: ['tapeecho'] }, 'rytm')).status).toBe(403)
    expect((await save({ device: 'analog-rytm-mkii', moduleIds: ['tapeecho'] }, 'rytm')).status).toBe(400)
    expect((await save({ device: 'analog-rytm-mkii', moduleIds: ['chorus', 'chorus'] }, 'rytm')).status).toBe(400)
    const saved = await save({ device: 'analog-rytm-mkii', moduleIds: ['improved-machine-browser', 'chorus'] }, 'rytm')
    expect(saved.status).toBe(200)
    expect((await picks()).find(pick => pick.device === 'analog-rytm-mkii')?.moduleIds).toEqual(['improved-machine-browser', 'chorus'])
    expect((await save({ device: 'octatrack', moduleIds: ['tapeecho', 'miniverb'] }, 'owner')).status).toBe(200)
  })

  it('prefers the profile linked in Creator settings over a GitHub sign-in match', async () => {
    const { db, picks } = await fixture()
    // An older member account that signed in to the forum with the same GitHub account; its id sorts first.
    db.prepare('INSERT INTO users(id,username,display_name) VALUES(?,?,?)').run('a-first-member', 'other_account', 'Other Account')
    db.exec('PRAGMA foreign_keys=OFF')
    db.prepare("INSERT INTO auth_accounts(id,accountId,providerId,userId,createdAt,updatedAt) VALUES('acc1','101','github','a-first-member','2026-01-01','2026-01-01')").run()
    db.exec('PRAGMA foreign_keys=ON')
    expect(db.prepare("SELECT COUNT(*) AS n FROM member_developers WHERE developer_id='rytm'").get()).toEqual({ n: 2 })
    expect((await picks()).find(pick => pick.device === 'analog-rytm-mkii')?.username).toBe('nathaniel_pavel')
  })

  it('keeps one row per maintainer when a device has several', async () => {
    const { call, picks } = await fixture()
    const octatrack = async () => (await picks()).filter(pick => pick.device === 'octatrack')
    expect((await octatrack()).map(pick => pick.login)).toEqual(['Lasl00', 'repeat98'])
    expect((await call('/developer/picks', 'PUT', { device: 'octatrack', moduleIds: ['tapeecho'] }, 'laslo')).status).toBe(200)
    expect((await call('/developer/picks', 'PUT', { device: 'octatrack', moduleIds: ['miniverb'] }, 'owner')).status).toBe(200)
    expect((await call('/developer/picks', 'PUT', { device: 'octatrack', moduleIds: ['tapeecho', 'miniverb'] }, 'laslo')).status).toBe(200)
    expect((await octatrack()).map(pick => [pick.login, pick.moduleIds])).toEqual([['Lasl00', ['tapeecho', 'miniverb']], ['repeat98', ['miniverb']]])
  })

  it('takes a pedal maintainer’s effects', async () => {
    const { call, picks } = await fixture()
    expect((await call('/developer/picks', 'PUT', { device: 'zoom-ms-70cdr', moduleIds: ['galactic', 'spool'] }, 'zoom')).status).toBe(200)
    expect((await picks()).find(pick => pick.device === 'zoom-ms-70cdr')?.moduleIds).toEqual(['galactic', 'spool'])
    expect(pickOptions('zoom-ms-70cdr').some(option => option.id === 'galactic')).toBe(true)
  })

  it('reports when the last picks that show were saved, for the sidebar’s dot', async () => {
    const { call } = await fixture()
    const latest = async () => (await (await call('/community/picks/latest')).json() as { latest: string | null }).latest
    expect(await latest()).toBeNull()
    expect((await call('/developer/picks', 'PUT', { device: 'analog-rytm-mkii', moduleIds: [] }, 'rytm')).status).toBe(200)
    expect(await latest()).toBeNull()
    const saved = await (await call('/developer/picks', 'PUT', { device: 'analog-rytm-mkii', moduleIds: ['chorus'] }, 'rytm')).json() as { updatedAt: string }
    expect(await latest()).toBe(saved.updatedAt)
  })

  it('drops a row written under an earlier maintainer', async () => {
    const { db, picks } = await fixture()
    db.prepare('INSERT INTO maintainer_picks(device,user_id,module_ids,updated_at) VALUES(?,?,?,?)').run('analog-rytm-mkii', 'nobody', '["chorus"]', '2026-12-09T00:00:00Z')
    expect((await picks()).find(pick => pick.device === 'analog-rytm-mkii')?.moduleIds).toEqual([])
  })
})

describe('picks on the site', () => {
  it('counts the apply link’s Support page as the Support page', () => {
    expect(usagePage('support/maintainers')).toBe(usagePage('support'))
  })

  it('checks the saved list’s shape', () => {
    expect(pickIds(['a', 'b-c'])).toEqual(['a', 'b-c'])
    expect(() => pickIds(['a', 'a'])).toThrow('once')
    expect(() => pickIds(Array.from({ length: MAX_PICKS + 1 }, (_, index) => 'm' + index))).toThrow('at most')
    expect(() => pickIds('chorus')).toThrow()
  })

  it('names a row after the first word of the forum name, else the login', () => {
    expect(pickSetName({ displayName: 'Nathaniel Pavel', username: 'nathaniel_pavel', login: 'npp1993' })).toBe('Nathaniel’s picks')
    expect(pickSetName({ displayName: null, username: null, login: 'themanro' })).toBe('themanro’s picks')
    expect(pickOptions('analog-rytm-mkii').some(option => option.id === 'chorus')).toBe(true)
  })

  it('shows a row per maintainer with picks, linked to their profile, with library cards and a copy button', () => {
    const picks: DevicePicks[] = [
      { device: 'analog-rytm-mkii', login: 'npp1993', username: 'nathaniel_pavel', displayName: 'Nathaniel Pavel', avatar: 'pic1', moduleIds: ['improved-machine-browser', 'chorus'], updatedAt: '2026-12-09T00:00:00Z' },
      { device: 'model-cycles', login: 'durchgemacht', username: 'durchgemacht', displayName: 'durchgemacht', avatar: null, moduleIds: [], updatedAt: null },
    ]
    const html = renderToStaticMarkup(createElement(MaintainerPicksPage, { picks, onCopy: () => {}, renderCard: (device: string, id: string) => createElement('article', { className: 'card-' + device }, id) }))
    expect(html).toContain('<h1>Picks</h1>')
    expect(html).toContain('Want to see your picks here? <a href="#support/maintainers">Apply as a maintainer</a>')
    expect(html).toMatch(/class="button button-primary" aria-label="Copy Nathaniel’s picks/)
    expect(html).toMatch(/<h2 id="picks-analog-rytm-mkii-npp1993"><a href="[^"]*nathaniel_pavel[^"]*">Nathaniel’s picks<\/a><\/h2>/)
    expect(html).toContain('/forum/avatars/pic1')
    expect(html).toContain('<article class="card-analog-rytm-mkii">improved-machine-browser</article>')
    expect(html).toContain('aria-label="Copy Nathaniel’s picks to my configurations"')
    expect(html).toContain('>Analog Rytm MKII</a>')
    expect(html).toContain('2 modules')
    expect(html).toContain('Updated <time')
    expect(html).toMatch(/<ol[^>]*class="picks-list picks-track"/)
    expect(html).not.toContain('picks-model-cycles')
    expect(html).not.toContain('Edit picks')
  })

  it('puts the visitor’s machine first', () => {
    const row = (device: string, login: string, moduleIds: string[]): DevicePicks => ({ device, login, username: null, displayName: null, avatar: null, moduleIds, updatedAt: null })
    const picks = [row('analog-rytm-mkii', 'npp1993', ['chorus']), row('model-cycles', 'durchgemacht', ['maxsaw'])]
    const html = renderToStaticMarkup(createElement(MaintainerPicksPage, { picks, firstDevice: 'model-cycles', onCopy: () => {}, renderCard: (_device: string, id: string) => createElement('article', null, id) }))
    expect(html.indexOf('picks-model-cycles')).toBeLessThan(html.indexOf('picks-analog-rytm-mkii'))
    expect(html).toContain('(opens in a new tab)')
  })
})

describe('back from a module opened on Picks', () => {
  it('returns to the maintainer’s picks and pages through them', async () => {
    const { parseCatalogBrowse, catalogNeighbors } = await import('../catalog/catalog-browse')
    const browse = parseCatalogBrowse(JSON.stringify({ route: 'picks', query: '', family: 'all', sort: 'updated', label: 'Nathaniel’s picks', anchor: 'analog-rytm-mkii:chorus', ids: ['analog-rytm-mkii-improved-machine-browser', 'analog-rytm-mkii-chorus'] }), true)
    expect(browse).toMatchObject({ route: 'picks', anchor: 'analog-rytm-mkii:chorus' })
    expect(catalogNeighbors(browse, 'analog-rytm-mkii-chorus', true)).toMatchObject({ backHref: '#picks', backLabel: 'Back to Nathaniel’s picks', position: 2, total: 2 })
    const results = parseCatalogBrowse(JSON.stringify({ route: 'library', query: '', family: 'all', sort: 'updated', ids: ['tapeecho'] }), true)
    expect(catalogNeighbors(results, 'tapeecho', true)?.backLabel).toBe('Back to results')
  })
})
