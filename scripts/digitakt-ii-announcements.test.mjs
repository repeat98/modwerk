// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, it } from 'vitest'
import { testDatabase } from '../src/community/test-server.ts'
import { recordModuleReleases } from '../server/module-updates.ts'
import { moduleReleases } from './module-releases.ts'

it('labels Digitakt II releases for beta followers while the library stays public', async () => {
  const files = new Map()
  await moduleReleases().generateBundle.call({ emitFile: file => files.set(file.fileName, file.source) })
  const { modules } = JSON.parse(files.get('module-releases.json'))
  const unit = modules.filter(mod => mod.href.startsWith('#digitakt-ii/module/'))
  expect(unit.length).toBeGreaterThan(0)
  expect(unit.every(mod => mod.beta === true)).toBe(true)
  expect(modules.find(mod => mod.id === 'digitakt-digiperform')).not.toHaveProperty('beta')
})

it('keeps Digitakt II announcements private across a stale inventory and a new module unknown to the Worker', async () => {
  const { db, adapter } = testDatabase()
  const release = id => ({ id, href: id.startsWith('digitakt-ii-') ? '#digitakt-ii/module/' + id.slice(12) : '#module/' + id,
    name: id, version: '1.0.0', notes: { version: '1.0.0', date: '2026-12-12', changes: ['Shape the decay.'] } })
  try {
    await recordModuleReleases(adapter, [release('miniverb')])
    const id = 'digitakt-ii-next-effect'
    for (const [member, beta, admin] of [['tester', 1, 0], ['admin', 0, 1], ['ordinary', 0, 0]]) {
      db.prepare('INSERT INTO users(id,display_name,username,email_verified,beta_tester,is_admin) VALUES(?,?,?,1,?,?)').run(member, member, member, beta, admin)
      db.prepare('INSERT INTO auth_users(id,name,email,emailVerified,createdAt,updatedAt) VALUES(?,?,?,1,0,0)').run(member, member, member + '@example.test')
      db.prepare('INSERT INTO module_update_subscriptions(user_id,module_id,after_version) VALUES(?,?,?)').run(member, id, '0.1.0')
    }
    const items = [release(id), { ...release('digitakt-ii-chord-arp'), beta: false }, release('tapeecho')]
    await recordModuleReleases(adapter, items)
    await recordModuleReleases(adapter, items)
    expect(db.prepare('SELECT module_id FROM announcements WHERE module_id IS NOT NULL').all().map(row => row.module_id)).toEqual(['tapeecho'])
    expect(db.prepare("SELECT user_id FROM notifications WHERE kind='module_update' AND module_id=? ORDER BY user_id").all(id).map(row => row.user_id)).toEqual(['admin', 'tester'])
  } finally { db.close() }
})
