// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { fetchOwnerApproval, releaseIdentity } from '../src/release/approval.ts'

/** Only direct owner merges qualify for automatic production. A later owner merge cannot
 * carry an unreviewed earlier change, even if a commit message claims it was reverted. */
export async function workerOwnerMerges({ repository, ownerId, last, head, token, root, check = fetchOwnerApproval }) {
  releaseIdentity(repository, head, ownerId)
  releaseIdentity(repository, last, ownerId)
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  const commits = git('rev-list', '--first-parent', '--reverse', last + '..' + head).split('\n').filter(Boolean)
  if (!commits.length || git('rev-parse', commits[0] + '^1') !== last) throw new Error('Missing first-parent release boundary.')
  const pulls = []
  for (const sha of commits) {
    // The reviewed merge service also acts under the owner account, on behalf of another reviewer.
    if (git('show', '-s', '--format=%b', sha).startsWith('Modwerk reviewed merge')) throw new Error('Delegated merge.')
    const approval = await check(repository, sha, ownerId, token, sha === head ? 3 : 1, 2000)
    if (approval.sourceCommit !== sha || approval.mergedById !== ownerId || approval.baseRef !== 'main' ||
        approval.repository !== repository || approval.authorization) throw new Error('Independent review required.')
    pulls.push(approval.pullRequest)
  }
  return pulls
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env
  let automatic = false
  try {
    const pulls = await workerOwnerMerges({
      repository: env.GITHUB_REPOSITORY, ownerId: Number(env.GITHUB_REPOSITORY_OWNER_ID),
      last: env.LAST, head: env.GITHUB_SHA, token: env.GITHUB_TOKEN,
    })
    console.log('Verified owner merges for the Worker release: ' + pulls.map(number => '#' + number).join(', '))
    automatic = true
  } catch {
    console.log('Could not verify an uninterrupted series of direct owner merges. Requesting independent review.')
  }
  appendFileSync(env.GITHUB_OUTPUT, 'automatic=' + automatic + '\n')
}
