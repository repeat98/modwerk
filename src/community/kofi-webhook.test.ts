import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import { handleCommunity } from '../../server/transport'
import { SupportCosts } from '../components/SupportDialog'
import { SupporterBoard } from '../components/SupportPage'
import { sleeveAvatar } from './ForumIdentity'
import { supporterName } from '../../server/kofi'

const TOKEN = 'kofi-test-token-0123456789'
const databases: DatabaseSync[] = []
afterEach(() => { databases.splice(0).forEach(db => db.close()) })

async function fixture(token: string | undefined = TOKEN) {
  const server = await testServer(); databases.push(server.db)
  Object.assign(server.env, { KOFI_VERIFICATION_TOKEN: token })
  // Ko-fi posts server-to-server: form-encoded, no Origin, no session.
  const post = (data: Record<string, unknown> | string) => handleCommunity(new Request('https://api.example.test/api/kofi/webhook', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ data: typeof data === 'string' ? data : JSON.stringify(data) }).toString() }), server.env)
  const coverage = async () => (await handleCommunity(new Request('https://api.example.test/api/support/coverage', { headers: { Origin: 'https://octamod.test' } }), server.env)).json() as Promise<{ month: string; euros: number | null }>
  return { ...server, post, coverage }
}
let next = 0
function payment(fields: Record<string, unknown> = {}) {
  return { verification_token: TOKEN, message_id: `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`, timestamp: new Date().toISOString(), type: 'Donation', is_public: true, from_name: 'Real Person', message: 'Thanks for Modwerk', amount: '5.00', url: 'https://ko-fi.com/Home/CoffeeShop?txid=abc', email: 'person@mail.test', currency: 'EUR', is_subscription_payment: false, is_first_subscription_payment: false, kofi_transaction_id: 'abc', ...fields }
}

describe('Ko-fi webhook', () => {
  it('stays off until the verification token is set', async () => {
    const { post, coverage } = await fixture('')
    expect((await post(payment())).status).toBe(503)
    expect(await coverage()).toEqual({ month: new Date().toISOString().slice(0, 7), euros: null })
  })

  it('refuses a wrong token or a malformed payload and stores nothing', async () => {
    const { post, db } = await fixture()
    expect((await post(payment({ verification_token: 'wrong' }))).status).toBe(401)
    expect((await post('not json')).status).toBe(400)
    expect((await post(payment({ amount: 'lots' }))).status).toBe(400)
    expect(db.prepare('SELECT count(*) AS n FROM kofi_payments').get()).toEqual({ n: 0 })
  })

  it('keeps only the amount, currency, month and message ID, and counts each delivery once', async () => {
    const { post, db, coverage } = await fixture()
    const tip = payment({ amount: '5.00' })
    expect((await post(tip)).status).toBe(200)
    expect((await post(tip)).status).toBe(200) // Ko-fi retries a delivery it thinks failed.
    await post(payment({ type: 'Subscription', amount: '3.50' }))
    await post(payment({ type: 'Shop Order', amount: '20.00' }))
    await post(payment({ email: 'jo.example@example.com', amount: '3.00' })) // Ko-fi's Send test
    await post(payment({ currency: 'USD', amount: '7.00' }))
    expect(await coverage()).toEqual({ month: new Date().toISOString().slice(0, 7), euros: 8.5 })
    // The sidebar's goal chip asks on every page load, so browsers may keep the total for five minutes.
    expect((await handleCommunity(new Request('https://api.example.test/api/support/coverage', { headers: { Origin: 'https://octamod.test' } }), (await fixture()).env)).headers.get('Cache-Control')).toBe('public, max-age=300')
    expect((db.prepare('PRAGMA table_info(kofi_payments)').all() as { name: string }[]).map(column => column.name)).toEqual(['message_id', 'month', 'amount_cents', 'currency', 'counted', 'received_at', 'recipient'])
    const stored = JSON.stringify(db.prepare('SELECT * FROM kofi_payments').all())
    for (const personal of ['Real Person', 'Thanks for Modwerk', 'person@mail.test', 'example.com', 'txid']) expect(stored).not.toContain(personal)
    expect(db.prepare('SELECT count(*) AS n FROM kofi_payments').get()).toEqual({ n: 5 })
  })

  it('counts a payment in the month Ko-fi dated it', async () => {
    const { post, coverage } = await fixture()
    await post(payment({ timestamp: '2025-01-15T10:00:00Z', amount: '50.00' }))
    expect((await coverage()).euros).toBe(0)
  })
})

describe('the supporters wall', () => {
  const wall = async (env: Record<string, unknown>) => {
    const reply = await handleCommunity(new Request('https://api.example.test/api/support/supporters', { headers: { Origin: 'https://octamod.test' } }), env as never)
    return { cache: reply.headers.get('Cache-Control'), body: await reply.json() as { month: string; thisMonth: string[]; allTime: string[] } }
  }
  let tx = 0
  const at = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString()
  const tip = (fields: Record<string, unknown> = {}) => payment({ kofi_transaction_id: 'tx-' + (++tx), ...fields })

  it('names only public counted tips, newest first and unranked, with no amount stored or shown', async () => {
    const { post, db, env } = await fixture()
    await post(tip({ from_name: 'Anna', amount: '50.00', timestamp: at(30) }))
    await post(tip({ from_name: 'Ben', amount: '1.00', timestamp: at(20) }))
    await post(tip({ from_name: 'anna ', amount: '2.00', timestamp: at(10) })) // the same supporter again, spelled differently
    await post(tip({ from_name: 'Cleo', amount: '100.00', is_public: false })) // marked private on Ko-fi
    await post(tip({ from_name: 'Dan', type: 'Shop Order' }))
    await post(tip({ from_name: 'Eve', email: 'jo@example.com' })) // Ko-fi's Send test
    await post(tip({ from_name: 'Fay', timestamp: '2025-01-15T10:00:00Z' })) // an earlier month
    const repeat = tip({ from_name: 'Gus', timestamp: at(40) }); await post(repeat); await post({ ...repeat, message_id: '00000000-0000-4000-8000-999999999999' }) // one transaction, two deliveries
    const { cache, body } = await wall(env)
    expect(cache).toBe('public, max-age=300')
    // Newest first: Anna's big tip does not lift her above Ben; her latest tip (and spelling) decides her place.
    expect(body).toEqual({ month: new Date().toISOString().slice(0, 7), thisMonth: ['anna', 'Ben', 'Gus'], allTime: ['anna', 'Ben', 'Gus', 'Fay'] })
    expect((db.prepare('PRAGMA table_info(kofi_supporters)').all() as { name: string }[]).map(column => column.name)).toEqual(['transaction_id', 'name', 'month', 'tipped_at'])
    expect(db.prepare("SELECT count(*) AS n FROM kofi_supporters WHERE name='Gus'").get()).toEqual({ n: 1 })
    const stored = JSON.stringify(db.prepare('SELECT * FROM kofi_supporters').all())
    for (const personal of ['Thanks for Modwerk', 'person@mail.test', 'Cleo', 'Dan', 'Eve', '50.00', '5000']) expect(stored).not.toContain(personal)
  })

  it('tidies names and draws everyone alike, with an open spot that leads to Ko-fi', () => {
    expect(supporterName('  Jo\u0000  \u200bBloggs\n ')).toBe('Jo Bloggs')
    expect(supporterName('x'.repeat(60))).toHaveLength(40)
    expect(supporterName(42)).toBe('')
    const html = renderToStaticMarkup(createElement(SupporterBoard, { initial: { month: '2026-12', thisMonth: ['Octa Fan', 'Ben'], allTime: ['Octa Fan'] } }))
    expect(html).toContain('December 2026')
    // The forum's default avatar, seeded by the name, so a supporter looks like a member without a picture.
    expect(html).toContain('forum-avatar')
    expect(html).toContain(sleeveAvatar('Octa Fan').slice(4, 80).replace(/"/g, '&quot;'))
    expect(html).toContain('>Octa Fan<')
    expect(html).not.toMatch(/rank|1st|support-goal-diamond/)
    expect(html.match(/Your name here/g)).toHaveLength(1)
    expect(html).toContain('href="https://ko-fi.com/')
    const empty = renderToStaticMarkup(createElement(SupporterBoard, { initial: { month: '2026-12', thisMonth: [], allTime: [] } }))
    expect(empty).toContain('No public supporters yet this month.')
    expect(empty).toContain('Your name here')
  })
})

describe('the costs bar', () => {
  const costs = { monthly: 145 }
  it('shows the webhook total and adds tips entered by hand for the same month', () => {
    const html = renderToStaticMarkup(createElement(SupportCosts, { costs: { ...costs, month: '2026-11', covered: 10 }, coverage: { month: '2026-11', euros: 30 } }))
    expect(html).toContain('Ko-fi covered €40 of €145 in November 2026')
    expect(renderToStaticMarkup(createElement(SupportCosts, { costs: { ...costs, month: '2026-10', covered: 10 }, coverage: { month: '2026-11', euros: 30 } }))).toContain('Ko-fi covered €30 of €145 in November 2026')
  })
  it('falls back to the hand-entered month, or no bar, while the webhook is not connected', () => {
    expect(renderToStaticMarkup(createElement(SupportCosts, { costs: { ...costs, month: '2026-11', covered: 10 }, coverage: { month: '2026-11', euros: null } }))).toContain('Ko-fi covered €10 of €145 in November 2026')
    expect(renderToStaticMarkup(createElement(SupportCosts, { costs, coverage: { month: '2026-11', euros: null } }))).not.toContain('Ko-fi covered')
    expect(renderToStaticMarkup(createElement(SupportCosts, { costs, coverage: { month: '2026-11', euros: 0 } }))).toContain('Ko-fi covered €0 of €145 in November 2026')
  })
})
