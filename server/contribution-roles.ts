import registry from '../.github/module-authors.json'
import machines from '../src/devices/machines.generated.json'
import type { MachineProfile } from '../src/devices/machine-contract'
import type { ContributionRoles } from '../src/community/member-standing'
import type { Database, Env } from './platform'

const authors = new Set<number>(Object.values(registry.accounts))
const profiles: readonly Pick<MachineProfile, 'id' | 'deviceReviewers'>[] = machines
export function contributionRoles(ids: readonly number[], collaborators: ReadonlySet<number>, devices = profiles): ContributionRoles {
  const reviews = devices.filter(machine => machine.deviceReviewers?.some(id => ids.includes(id))).map(machine => machine.id)
  const roles: ContributionRoles['roles'] = []
  if (ids.some(id => authors.has(id))) roles.push('modder')
  if (reviews.length) roles.push('device-reviewer')
  if (ids.some(id => collaborators.has(id))) roles.push('maintainer')
  return { roles: roles.length ? roles : ['contributor'], reviewDevices: reviews }
}

// Public badges only. The merge job always checks the approving account's current permission on GitHub.
let cache: { repo: string; expires: number; ids: Promise<Set<number>> } | undefined
async function collaboratorIds(env?: Env) {
  const token = env?.MAINTENANCE_BOT_GITHUB_TOKEN, repo = env?.GITHUB_REPOSITORY ?? 'repeat98/modwerk'
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return new Set<number>()
  if (cache?.repo === repo && cache.expires > Date.now()) return cache.ids
  const ids = (async () => {
    const result = new Set<number>()
    for (let page = 1; ; page++) {
      const reply = await fetch('https://api.github.com/repos/' + repo + '/collaborators?per_page=100&page=' + page, {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'modwerk-role-badges' },
        redirect: 'manual', signal: AbortSignal.timeout(3000),
      })
      if (!reply.ok) throw new Error('Collaborator lookup failed')
      const rows = await reply.json() as { id: number; permissions?: { push?: boolean } }[]
      for (const row of rows) if (row.permissions?.push) result.add(row.id)
      if (rows.length < 100) return result
    }
  })().catch(() => new Set<number>())
  cache = { repo, expires: Date.now() + 300_000, ids }
  return ids
}

export async function contributionBadges(db: Database, members: string[], env?: Env) {
  const ids = [...new Set(members)], badges = new Map<string, ContributionRoles>()
  if (!ids.length) return badges
  // A member's GitHub IDs: their own developer identity's, their GitHub sign-in's and those of the developer identities
  // linked to them (developer_member_links). The IDs travel as one JSON parameter, so a page of authors stays in D1's 100.
  const { results } = await db.prepare(`WITH m(id) AS (SELECT value FROM json_each(?))
    SELECT u.id, u.github_id AS github FROM users u JOIN m ON m.id=u.id WHERE u.suspended=0
    UNION SELECT u.id, a.accountId FROM users u JOIN m ON m.id=u.id JOIN auth_accounts a ON a.userId=u.id WHERE u.suspended=0 AND a.providerId='github'
    UNION SELECT u.id, d.github_id FROM users u JOIN m ON m.id=u.id JOIN developer_member_links l ON l.member_id=u.id JOIN users d ON d.id=l.developer_id
    WHERE u.suspended=0 AND d.suspended=0`).bind(JSON.stringify(ids)).all<{ id: string; github: string | null }>()
  const collaborators = results.some(row => row.github) ? await collaboratorIds(env) : new Set<number>()
  for (const member of ids) {
    const identity = results.filter(row => row.id === member)
    if (identity.length) badges.set(member, contributionRoles(identity.flatMap(row => row.github ? [Number(row.github)] : []), collaborators))
  }
  return badges
}
