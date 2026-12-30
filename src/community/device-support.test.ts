import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import { handleCommunity } from '../../server/transport'
import { digest } from '../../server/security'
import MACHINES from '../devices/machines.generated.json'
import { parseMachineProfile } from '../devices/machine-contract'
import { deviceMaintainers, deviceNames, maintainedDevices, type DeviceSupportSettings, type MaintainerSupport } from './device-support'
import { MaintainerGoal, SupportPage } from '../components/SupportPage'
import { SUPPORT_URL } from '../config/support'

const SITE_TOKEN = 'site-kofi-token-0123456789', MAINTAINER_TOKEN = 'a1b2c3d4-0000-4000-8000-000000000001'
const databases: DatabaseSync[] = []
afterEach(() => { databases.splice(0).forEach(db => db.close()) })

async function fixture(siteToken = SITE_TOKEN) {
  const server = await testServer(); databases.push(server.db)
  Object.assign(server.env, { KOFI_VERIFICATION_TOKEN: siteToken, GITHUB_OAUTH_CLIENT_ID: 'support-test', GITHUB_OAUTH_CLIENT_SECRET: 'synthetic-client-secret', GITHUB_OAUTH_CALLBACK_URL: 'https://api.example.test/api/developer/auth/callback' })
  const sessions: Record<string, string> = {}
  for (const [id, login, index] of [['rytm', 'npp1993', 1], ['owner', 'repeat98', 2], ['other', 'prodbysmolec', 3], ['nobody', 'not-a-maintainer', 4]] as const) {
    server.db.prepare('INSERT INTO users(id,display_name,github_id,github_login) VALUES(?,?,?,?)').run(id, '@' + login, String(100 + index), login)
    sessions[id] = String(index).repeat(64)
    server.db.prepare('INSERT INTO developer_sessions(token_hash,user_id,client_hash,expires) VALUES(?,?,?,?)').run(await digest(sessions[id]), id, await digest('support-test:synthetic-client-secret'), Math.floor(Date.now() / 1000) + 600)
  }
  const call = (path: string, method = 'GET', body?: unknown, who?: string) => {
    const headers = new Headers({ Origin: 'https://octamod.test', 'CF-Connecting-IP': '192.0.2.1' })
    if (body !== undefined) headers.set('Content-Type', 'application/json')
    if (who) headers.set('X-Modwerk-Developer', sessions[who])
    return handleCommunity(new Request('https://api.example.test/api' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), server.env)
  }
  const save = (body: Record<string, unknown>, who = 'rytm') => call('/developer/device-support', 'PATCH', body, who)
  let next = 0
  const pay = (token: string, fields: Record<string, unknown> = {}) => handleCommunity(new Request('https://api.example.test/api/kofi/webhook', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: JSON.stringify({ verification_token: token, message_id: `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`, timestamp: new Date().toISOString(), type: 'Donation', from_name: 'Real Person', amount: '5.00', email: 'person@mail.test', currency: 'USD', ...fields }) }).toString() }), server.env)
  const maintainers = async () => (await (await call('/support/maintainers')).json() as { month: string; maintainers: MaintainerSupport[] })
  const rytm = async () => (await maintainers()).maintainers.find(item => item.login === 'npp1993')!
  const coverage = async () => (await (await call('/support/coverage')).json() as { euros: number | null }).euros
  return { ...server, call, save, pay, maintainers, rytm, coverage }
}

describe('device maintainers', () => {
  it('names each device’s maintainers and groups a person’s devices on one card', () => {
    const people = deviceMaintainers()
    expect(people.map(person => person.login)).toEqual(['Lasl00', 'repeat98', 'btzz5w8w5d-star', 'prodbysmolec', 'GSM1980', 'npp1993', 'durchgemacht', 'themanro'])
    expect(maintainedDevices('NPP1993').map(device => device.id)).toEqual(['analog-rytm-mkii', 'analog-rytm-mki'])
    expect(deviceNames(maintainedDevices('npp1993'))).toEqual(['Analog Rytm'])
    expect(maintainedDevices('lasl00').map(device => device.id)).toEqual(['octatrack'])
    expect(maintainedDevices('someone-else')).toEqual([])
  })

  it('accepts a list of distinct GitHub logins as device maintainers', () => {
    const machine = (MACHINES as unknown[])[0] as Record<string, unknown>
    expect(parseMachineProfile({ ...machine, deviceMaintainers: ['Example-1', 'two'] }).deviceMaintainers).toEqual(['Example-1', 'two'])
    expect(() => parseMachineProfile({ ...machine, deviceMaintainers: 'Example-1' })).toThrow('machine.deviceMaintainers')
    expect(() => parseMachineProfile({ ...machine, deviceMaintainers: [] })).toThrow('machine.deviceMaintainers')
    expect(() => parseMachineProfile({ ...machine, deviceMaintainers: ['one', 'ONE'] })).toThrow('lists a login twice')
    expect(() => parseMachineProfile({ ...machine, deviceMaintainers: ['https://github.com/x'] })).toThrow('expected a GitHub login')
    expect(() => parseMachineProfile({ ...machine, deviceMaintainer: 'Example-1' })).toThrow('deviceMaintainer')
  })
})

describe('device maintainer Ko-fi support', () => {
  it('lets only a named maintainer read and change their own settings', async () => {
    const { call, save } = await fixture()
    expect((await call('/developer/device-support')).status).toBe(401)
    expect((await call('/developer/device-support', 'GET', undefined, 'nobody')).status).toBe(401)
    const settings = await (await call('/developer/device-support', 'GET', undefined, 'rytm')).json() as DeviceSupportSettings
    expect(settings).toMatchObject({ login: 'npp1993', koFiUrl: '', goal: null, currency: 'EUR', connected: false, owner: false })
    expect(settings.devices.map(device => device.id)).toEqual(['analog-rytm-mkii', 'analog-rytm-mki'])
    expect((await save({ koFiUrl: 'https://example.com/me', goal: 50, currency: 'USD' })).status).toBe(400)
    expect((await save({ koFiUrl: 'https://ko-fi.com/rytm', goal: 0, currency: 'USD' })).status).toBe(400)
    expect((await save({ koFiUrl: 'https://ko-fi.com/rytm', goal: 50, currency: 'XYZ' })).status).toBe(400)
    expect((await save({ koFiUrl: 'https://ko-fi.com/rytm', goal: 50, currency: 'USD', name: 'x' })).status).toBe(400)
    // The owner's devices run on the site's Ko-fi, its webhook and SUPPORT_COSTS.
    expect(await (await call('/developer/device-support', 'GET', undefined, 'owner')).json()).toMatchObject({ owner: true })
    expect((await save({ koFiUrl: 'https://ko-fi.com/other', goal: 10, currency: 'EUR' }, 'owner')).status).toBe(409)
  })

  it('connects a maintainer’s webhook only with consent and keeps the token as a hash', async () => {
    const { save, db } = await fixture()
    expect((await save({ koFiUrl: 'https://ko-fi.com/rytm', goal: 50, currency: 'USD', token: MAINTAINER_TOKEN })).status).toBe(400)
    expect((await save({ koFiUrl: 'https://ko-fi.com/rytm', goal: 50, currency: 'USD', token: SITE_TOKEN, consent: true })).status).toBe(409)
    const saved = await save({ koFiUrl: 'https://ko-fi.com/rytm', goal: 50, currency: 'USD', token: MAINTAINER_TOKEN, consent: true })
    expect(await saved.json()).toMatchObject({ koFiUrl: 'https://ko-fi.com/rytm', goal: 50, currency: 'USD', connected: true })
    expect(JSON.stringify(db.prepare('SELECT * FROM device_support').all())).not.toContain(MAINTAINER_TOKEN)
    // Saving without a token keeps the connection; another account cannot take the same token.
    expect(await (await save({ koFiUrl: 'https://ko-fi.com/rytm', goal: 60, currency: 'USD' })).json()).toMatchObject({ goal: 60, connected: true })
    expect((await save({ koFiUrl: 'https://ko-fi.com/smolec', goal: 20, currency: 'EUR', token: MAINTAINER_TOKEN, consent: true }, 'other')).status).toBe(409)
  })

  it('counts each payment for the Ko-fi it reached, in the goal’s currency', async () => {
    const { save, pay, rytm, coverage, maintainers, db } = await fixture()
    expect((await rytm())).toMatchObject({ koFiUrl: '', goal: null, total: null })
    await save({ koFiUrl: 'https://ko-fi.com/rytm', goal: 50, currency: 'USD', token: MAINTAINER_TOKEN, consent: true })
    expect((await pay(MAINTAINER_TOKEN)).status).toBe(200)
    expect((await pay(MAINTAINER_TOKEN, { amount: '2.50', type: 'Subscription' })).status).toBe(200)
    await pay(MAINTAINER_TOKEN, { currency: 'EUR', amount: '9.00' }) // another currency than the goal's
    await pay(MAINTAINER_TOKEN, { email: 'jo@example.com', amount: '3.00' }) // Ko-fi's Send test
    await pay(SITE_TOKEN, { currency: 'EUR', amount: '4.00' })
    expect((await pay('wrong-token-0000')).status).toBe(401)
    expect(await rytm()).toMatchObject({ koFiUrl: 'https://ko-fi.com/rytm', goal: 50, currency: 'USD', total: 7.5 })
    expect(await coverage()).toBe(4) // the site's own Ko-fi counts only its own tips
    expect((await maintainers()).maintainers.map(item => item.login)).toEqual(['Lasl00', 'btzz5w8w5d-star', 'prodbysmolec', 'GSM1980', 'npp1993', 'durchgemacht', 'themanro'])
    const stored = JSON.stringify(db.prepare('SELECT * FROM kofi_payments').all())
    for (const personal of ['Real Person', 'person@mail.test', MAINTAINER_TOKEN]) expect(stored).not.toContain(personal)
  })

  it('stops counting once the maintainer disconnects', async () => {
    const { save, pay, rytm } = await fixture('')
    await save({ koFiUrl: 'https://ko-fi.com/rytm', goal: 50, currency: 'USD', token: MAINTAINER_TOKEN, consent: true })
    expect((await pay(MAINTAINER_TOKEN)).status).toBe(200) // works without the site's own token
    expect(await (await save({ koFiUrl: 'https://ko-fi.com/rytm', goal: 50, currency: 'USD', disconnect: true })).json()).toMatchObject({ connected: false })
    expect((await pay(MAINTAINER_TOKEN)).status).toBe(503)
    expect(await rytm()).toMatchObject({ koFiUrl: 'https://ko-fi.com/rytm', total: null })
  })
})

describe('the support page', () => {
  it('shows every maintainer’s card, with the site’s Ko-fi on the owner’s', () => {
    const html = renderToStaticMarkup(createElement(SupportPage))
    expect(html).toContain('<h1>')
    expect(html).toContain('Device maintainers')
    // The site's Ko-fi card leads, before the ways to help, so a phone shows it in the first screen.
    expect(html.indexOf('support-site-title')).toBeLessThan(html.indexOf('support-ways-title'))
    for (const text of ['Octatrack', 'Analog Rytm', 'Model:Cycles', 'Digitone II', 'Jannik Aßfalg', 'https://github.com/npp1993', 'https://github.com/durchgemacht', 'https://github.com/prodbysmolec']) expect(html).toContain(text)
    // A tile's photo and title open its maintainer's Ko-fi, never the library; until that link loads, the title is plain.
    expect(html).toMatch(new RegExp('<h3><a href="' + SUPPORT_URL.replace(/[.?/]/g, '\\$&') + '"[^>]*>Octatrack</a></h3>'))
    expect(html.match(/<h3>Analog Rytm<\/h3>/g)).toHaveLength(1)
    expect(html).not.toMatch(/class="support-tile-art" href="#/)
    expect(html).toContain('href="' + SUPPORT_URL + '"')
    // Devices nobody maintains yet, one per name, each with a mail to apply.
    expect(html).toContain('Looking for maintainers')
    expect(html).toContain('mailto:support@modwerk.app?subject=Maintainer%20application%3A%20Tonverk')
    expect(html.match(/subject=Maintainer%20application%3A%20Analog%20Four"/g)).toHaveLength(1)
    expect(html).not.toContain('body=')
    expect(html).not.toContain('subject=Maintainer%20application%3A%20Analog%20Rytm')
    expect(html).not.toContain('subject=Maintainer%20application%3A%20Octatrack')
  })

  it('draws a maintainer’s bar against their own goal', () => {
    expect(renderToStaticMarkup(createElement(MaintainerGoal, { support: { goal: 50, currency: 'USD', month: '2026-11', total: 7.5 } }))).toContain('$8 of $50 goal in November 2026')
    expect(renderToStaticMarkup(createElement(MaintainerGoal, { support: { goal: 50, currency: 'USD', month: '2026-11', total: 7.5 } }))).toContain('November 2026 · $43 still needed')
    expect(renderToStaticMarkup(createElement(MaintainerGoal, { support: { goal: 50, currency: 'USD', month: '2026-11', total: 62 } }))).toContain('November 2026 · $12 over the goal')
    // A past month is over, so its colour is final: red short of the goal, green covered, a rainbow and a diamond from 150%.
    expect(renderToStaticMarkup(createElement(MaintainerGoal, { support: { goal: 50, currency: 'USD', month: '2026-11', total: 7.5 } }))).toContain('data-state="behind"')
    expect(renderToStaticMarkup(createElement(MaintainerGoal, { support: { goal: 50, currency: 'USD', month: '2026-11', total: 62 } }))).toContain('data-state="covered"')
    const rainbow = renderToStaticMarkup(createElement(MaintainerGoal, { support: { goal: 50, currency: 'USD', month: '2026-11', total: 80 } }))
    expect(rainbow).toContain('data-state="rainbow"')
    expect(rainbow).toContain('support-goal-diamond')
    expect(renderToStaticMarkup(createElement(MaintainerGoal, { support: { goal: null, currency: 'EUR', month: '2026-11', total: 12 } }))).not.toContain('data-state')
    expect(renderToStaticMarkup(createElement(MaintainerGoal, { support: { goal: null, currency: 'EUR', month: '2026-11', total: 12 } }))).toContain('<strong>€12</strong> <span>in tips</span>')
    expect(renderToStaticMarkup(createElement(MaintainerGoal, { support: { goal: 50, currency: 'EUR', month: '2026-11', total: null } }))).toBe('')
  })
})
