import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// A member acts as a GitHub developer identity through their GitHub sign-in or a verification finished while signed in
// (#2546). Both are in the member_developers view; a query that joins auth_accounts to a developer's github_id itself
// misses the second, and the member's profile, badges or notifications quietly lose their modules again.
describe('member and developer identity links', () => {
  it('reach a developer identity only through the member_developers view', () => {
    const folder = new URL('../../server/', import.meta.url)
    const direct = readdirSync(folder).filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts'))
      .filter(name => /accountId\s*=\s*\w+\.github_id|\.github_id\s*=\s*\w+\.accountId/.test(readFileSync(new URL(name, folder), 'utf8')))
    expect(direct, 'join member_developers (migrations/0112_developer_member_links.sql) instead').toEqual([])
  })
  it('push alerts reach a member for their developer identity through the view, in the latest trigger', () => {
    const folder = new URL('../../migrations/', import.meta.url)
    const latest = readdirSync(folder).filter(name => name.endsWith('.sql')).sort().map(name => readFileSync(new URL(name, folder), 'utf8'))
      .flatMap(text => text.match(/CREATE TRIGGER push_activity_fanout[\s\S]*?END;/g) ?? []).at(-1)
    expect(latest).toMatch(/FROM member_developers/)
    expect(latest).not.toMatch(/auth_accounts/)
  })
})
