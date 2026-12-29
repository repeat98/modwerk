import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parse } from 'yaml'
import { authorReleaseEvent } from '../src/release/author-updates.ts'

const workflow = file => parse(readFileSync(new URL('../.github/workflows/' + file, import.meta.url), 'utf8'))
const sha = 'a'.repeat(40)
const run = { path: '.github/workflows/pr-description.yml', event: 'pull_request', status: 'completed', conclusion: 'success',
  id: 55, head_sha: sha, head_repository: { id: 42 }, head_branch: 'change', pull_requests: [] }

it('runs both privileged jobs from main after the read-only description workflow, including fork edits', () => {
  const description = workflow('pr-description.yml')
  expect(description.on.pull_request.types).toContain('edited')
  for (const file of ['pr-flags.yml', 'module-author-updates.yml']) {
    const job = workflow(file)
    expect(Object.keys(job.on)).toEqual(['workflow_run'])
    expect(job.on.workflow_run.workflows).toContain(description.name)
    expect(job.on.workflow_run.types).toEqual(['completed'])
  }
  const author = workflow('module-author-updates.yml')
  expect(author.on.workflow_run.workflows).toContain(workflow('module-pr.yml').name)
  expect(author.jobs['author-release'].steps[0].with.ref).toBe('main')
})

it('uses a description only to find the live PR, never as the module check run', () => {
  const event = change => authorReleaseEvent({ action: 'completed', workflow_run: { ...run, ...change } })
  expect(event({})).toEqual({ head: sha, source: { id: 42, branch: 'change' } })
  for (const change of [{ head_branch: '' }, { head_repository: null }, { path: 'other' }, { conclusion: 'failure' }])
    expect(() => event(change)).toThrow()
})

it('labels only the matching open main PR and treats a fork title as data', () => {
  const step = workflow('pr-flags.yml').jobs.flag.steps[0]
  const pr = { number: 12, title: 'Fix: $(exit 1) "quoted"', state: 'open', base: { ref: 'main' }, head: { sha, ref: 'change', repo: { id: 42 } } }
  const pulls = [pr, { ...pr, number: 13, base: { ref: 'other' } }, { ...pr, number: 14, state: 'closed' },
    ...[{ sha: 'b'.repeat(40) }, { repo: { id: 1 } }, { ref: 'other' }].map(head => ({ ...pr, number: 15, head: { ...pr.head, ...head } }))]
  const mock = 'gh() { if [[ "$*" == *POST* ]]; then [[ "$*" == "api -X POST repos/owner/repo/issues/12/labels -f labels[]=bug" ]]; else printf "%s" "$PULLS"; fi; }'
  const output = execFileSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', mock + '\n' + step.run], {
    env: { PATH: process.env.PATH, REPOSITORY: 'owner/repo', HEAD_SHA: sha, HEAD_REPO: '42', HEAD_BRANCH: 'change', PULLS: JSON.stringify(pulls) }, encoding: 'utf8',
  })
  expect(output.trim()).toBe('Labelled #12 bug.')
})
