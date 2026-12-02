import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DatabaseSync } from 'node:sqlite'
import { testServer } from './test-server'
import { recordModuleReleases } from '../../server/module-updates'
import { cleanupSafetyEmails, sendSafetyEmails } from '../../server/safety-emails'
import { COMMUNITY_MODULES } from './modules'
import { parseReleaseNotes } from './module-release-notes'

type Sent = { to: string[]; subject: string; text: string; headers?: Record<string, string> }
const databases: DatabaseSync[] = [], messages: Sent[] = []
beforeEach(() => {
  messages.length = 0
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    if (url !== 'https://api.resend.com/emails') return new Response('', { status: 404 })
    messages.push(JSON.parse(String(options.body)))
    return Response.json({ id: crypto.randomUUID() })
  }))
})
afterEach(() => { vi.unstubAllGlobals(); for (const db of databases.splice(0)) db.close() })

const [first, second, third] = COMMUNITY_MODULES
const release = (module: typeof first, version: string, safety?: string) => ({ id: module.id, name: module.name, href: module.href, version, notes: { version, date: '2026-12-02', changes: ['Fixes the playback for this version.'], ...(safety ? { safety } : {}) } })
const count = (db: DatabaseSync, table: string) => Number(db.prepare('SELECT COUNT(*) AS n FROM ' + table).get()!.n)

async function fixture() {
  const server = await testServer(); databases.push(server.db)
  server.env.AUTH_BASE_URL = 'https://api.example.test/api/auth'
  const ask = (email: string, moduleIds: string[]) => server.call('/safety-emails', 'POST', { email, moduleIds })
  const confirmLink = () => messages.at(-1)!.text.match(/#account\/safety-emails\/([a-f0-9]{64})/)![1]
  return { ...server, ask, confirmLink }
}

describe('safety-fix emails', () => {
  it('keeps an address only after it is confirmed, and merges a later set', async () => {
    const { ask, call, db, confirmLink } = await fixture()
    expect((await ask('not an address', [first.id])).status).toBe(400)
    expect((await ask('player@example.test', ['no-such-module'])).status).toBe(400)
    expect((await ask('player@example.test', [])).status).toBe(400)
    expect(messages).toHaveLength(0)

    expect((await ask(' Player@Example.test ', [first.id, second.id])).status).toBe(200)
    expect(messages).toHaveLength(1)
    expect(messages[0].to).toEqual(['player@example.test'])
    expect(messages[0].text).toContain(first.name)
    expect(count(db, 'safety_email_subscribers')).toBe(0)

    const token = confirmLink()
    expect(await (await call('/safety-emails/confirm', 'POST', { token })).json()).toEqual({ modules: 2 })
    expect((await call('/safety-emails/confirm', 'POST', { token })).status).toBe(400)

    await ask('player@example.test', [second.id, third.id])
    expect(await (await call('/safety-emails/confirm', 'POST', { token: confirmLink() })).json()).toEqual({ modules: 3 })
    expect(count(db, 'safety_email_subscribers')).toBe(1)
  })

  it('mails a safety fix once to those who asked about the module, and one click deletes the address', async () => {
    const { ask, call, db, env, confirmLink } = await fixture()
    await ask('player@example.test', [first.id]); await call('/safety-emails/confirm', 'POST', { token: confirmLink() })
    await ask('other@example.test', [second.id]); await call('/safety-emails/confirm', 'POST', { token: confirmLink() })
    messages.length = 0

    await recordModuleReleases(env.DB!, [release(first, '1.0.0'), release(second, '1.0.0')])
    await recordModuleReleases(env.DB!, [release(first, '1.0.1'), release(second, '1.0.0')])
    expect(count(db, 'safety_email_deliveries')).toBe(0)
    await recordModuleReleases(env.DB!, [release(first, '1.0.2', 'Fixes the Octatrack freezing when you switch Parts.'), release(second, '1.0.0')])
    expect(count(db, 'safety_email_deliveries')).toBe(1)

    expect(await sendSafetyEmails(env, env.DB!)).toEqual({ sent: 1 })
    expect(await sendSafetyEmails(env, env.DB!)).toEqual({ sent: 0 })
    expect(messages).toHaveLength(1)
    const [mail] = messages
    expect(mail.to).toEqual(['player@example.test'])
    expect(mail.subject).toBe(`Safety fix for ${first.name} 1.0.2 · Modwerk`)
    expect(mail.text).toContain('Fixes the Octatrack freezing when you switch Parts.')
    expect(mail.text).toMatch(/#account\/safety-emails-off\//)

    // Mail clients post the one-click link without a session; the signed token is all it takes.
    const oneClick = new URL(mail.headers!['List-Unsubscribe'].slice(1, -1))
    expect((await call('/safety-emails/unsubscribe' + oneClick.search, 'POST')).status).toBe(200)
    expect(db.prepare("SELECT COUNT(*) AS n FROM safety_email_subscribers WHERE email='player@example.test'").get()!.n).toBe(0)
    expect(count(db, 'safety_email_deliveries')).toBe(0)
    expect(count(db, 'safety_email_modules')).toBe(1)
    expect((await call('/safety-emails/unsubscribe?token=forged.' + 'a'.repeat(64), 'POST')).status).toBe(400)
  })

  it('deletes unconfirmed requests after 7 days and refuses a vague safety line', async () => {
    const { ask, db, env } = await fixture()
    await ask('player@example.test', [first.id])
    db.prepare('UPDATE safety_email_requests SET created_at=created_at-8*86400').run()
    await cleanupSafetyEmails(env.DB!)
    expect(count(db, 'safety_email_requests')).toBe(0)
    expect(() => parseReleaseNotes({ version: '1.0.0', date: '2026-12-02', changes: ['Fixes the playback for this version.'], safety: 'fix' }, first.id)).toThrow(/safety fix/)
  })
})
