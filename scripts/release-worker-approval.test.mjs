import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { workerOwnerMerges } from './release-worker-approval.mjs'

const roots = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

function release(body = 'Ordinary owner merge') {
  const root = mkdtempSync(join(tmpdir(), 'worker-approval-'))
  roots.push(root)
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 'Release test')
  git('config', 'user.email', 'test@example.invalid')
  function commit(message, details) {
    git('commit', '--allow-empty', '-qm', message, '-m', details)
    return git('rev-parse', 'HEAD')
  }
  const last = commit('Published', ''), prior = commit('Pending', body)
  const head = commit('Current', 'This reverts commit ' + prior)
  const check = vi.fn(async (repository, sourceCommit, mergedById) => ({
    repository, sourceCommit, mergedById, baseRef: 'main', pullRequest: sourceCommit === prior ? 12 : 13,
  }))
  return { root, repository: 'owner/project', ownerId: 7, last, head, prior, check }
}

it('checks every pending first-parent commit even if a later commit claims a revert', async () => {
  const batch = release()
  await expect(workerOwnerMerges(batch)).resolves.toEqual([12, 13])
  expect(batch.check.mock.calls.map(args => args[1])).toEqual([batch.prior, batch.head])
})

it('requires independent review on missing evidence, mixed ownership or an invalid baseline', async () => {
  const batch = release()
  const wrong = { repository: batch.repository, sourceCommit: batch.prior, mergedById: 8, baseRef: 'main' }
  batch.check.mockResolvedValueOnce(wrong)
  await expect(workerOwnerMerges(batch)).rejects.toThrow()
  batch.check.mockRejectedValueOnce(new Error('GitHub unavailable'))
  await expect(workerOwnerMerges(batch)).rejects.toThrow()
  await expect(workerOwnerMerges({ ...batch, last: undefined })).rejects.toThrow()
  await expect(workerOwnerMerges({ ...batch, last: batch.head })).rejects.toThrow()
})

it('distinguishes merges on behalf of reviewers from owner decisions', async () => {
  const batch = release('Modwerk reviewed merge\nBase: example')
  await expect(workerOwnerMerges(batch)).rejects.toThrow(/Delegated/)
  expect(batch.check).not.toHaveBeenCalled()
})

it('keeps manual dispatches, incomplete proof and the independent review separate from production access', () => {
  const { jobs } = parse(readFileSync('.github/workflows/worker.yml', 'utf8'))
  const owner = jobs.scope.steps.find(step => step.id === 'owner')
  expect(owner.if).toContain("github.event_name == 'push'")
  expect(owner.if).toContain('github.actor_id == github.repository_owner_id')
  expect(owner.if).toContain('github.repository_owner_id == vars.MODULE_APPROVER_GITHUB_ID')
  expect(jobs.review.environment).toBe('worker-independent-review')
  expect(jobs.review.if).toContain("needs.scope.outputs.automatic != 'true'")
  expect(jobs.review.steps[0].run).toContain('/approvals')
  expect(jobs.review.steps[0].run).toContain('(.user.id | tostring) == env.GITHUB_REPOSITORY_OWNER_ID or')
  expect(jobs.review.steps[0].run).toContain('(.user.id | tostring) != env.GITHUB_ACTOR_ID')
  expect(JSON.stringify(jobs.review)).not.toContain('secrets.')
  expect(jobs.verify.needs).toEqual(['scope', 'review'])
  expect(jobs.verify.if).toContain("needs.scope.outputs.automatic == 'true' && needs.review.result == 'skipped'")
  expect(jobs.verify.if).toContain("needs.review.result == 'success'")
  expect(jobs.deploy.if).toContain("needs.verify.result == 'success'")
  const steps = jobs.deploy.steps.map(step => step.run ?? '')
  const guard = steps.findIndex(step => step.includes('/git/ref/heads/main') && step.includes('$GITHUB_SHA'))
  expect(guard).toBeGreaterThan(-1)
  expect(guard).toBeLessThan(steps.findIndex(step => step.includes('d1 migrations apply')))
})
