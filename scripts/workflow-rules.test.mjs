// The rules module-pr.yml relies on, read from the YAML (a workflow cannot run here). Its shell steps that decide a verdict
// run here as CI runs them: bash -eo pipefail, the step's env, a stand-in for gh.
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { planPrChecks } from './pr-check-plan.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const text = name => readFileSync(join(root, '.github/workflows', name), 'utf8')
const workflow = name => parse(text(name))
const { jobs } = workflow('module-pr.yml')
const steps = Object.entries(jobs).flatMap(([job, { steps }]) => steps.map(step => ({ job, ...step })))
const onPullRequests = name => { const on = workflow(name).on; return !!on && typeof on === 'object' && ('pull_request' in on || 'pull_request_target' in on) }
const pin = uses => uses.split('@')[1]

describe('caches', () => {
  it('are only read in a workflow that runs for pull requests, never saved', () => {
    // A pull request's run reads what main's pages.yml saved; a cache it saved would be restored ahead of main's by its later
    // runs. setup-node's own npm cache is not covered here: it holds downloads checked against package-lock.json.
    for (const name of readdirSync(join(root, '.github/workflows')).filter(name => /\.ya?ml$/.test(name) && onPullRequests(name))) {
      for (const job of Object.values(workflow(name).jobs)) for (const step of job.steps ?? []) {
        if (/^actions\/cache(?:\/save)?@/.test(step.uses ?? '')) expect.fail(name + ' saves a cache (' + step.uses + '): use actions/cache/restore at the same commit')
      }
    }
  })

  it('restore with the path list main saves, from the same pinned action, so main\'s cache is the one they find', () => {
    const saved = Object.values(workflow('pages.yml').jobs).flatMap(job => job.steps ?? []).filter(step => /^actions\/cache@/.test(step.uses ?? ''))
    expect(saved).toHaveLength(1)
    const [main] = saved, restores = steps.filter(step => /^actions\/cache\/restore@/.test(step.uses ?? ''))
    expect(restores.map(step => step.job)).toEqual(['module-contract', 'module-suites'])
    // The sleeve cache (scripts/sleeve-cache.mjs) lives in node_modules/.tmp/sleeves on CI: main's frontend job saves it after its build.
    expect(main.with.path.split('\n')).toContain('node_modules/.tmp')
    for (const step of restores) {
      expect(pin(step.uses), step.job).toBe(pin(main.uses))
      expect(step.with.path, step.job).toBe(main.with.path)
      expect(String(step.with['restore-keys']).trim().split('\n'), step.job).toContain(main.with['restore-keys'])
      expect(main.with.key.startsWith(main.with['restore-keys'])).toBe(true)
    }
    const contract = restores.find(step => step.job === 'module-contract')
    expect([contract.with.key, contract.with['restore-keys']]).toEqual([main.with.key, main.with['restore-keys']])
  })
})

describe('pages.yml', () => {
  it('requires every shard of the full SDK suite before publishing', () => {
    const { 'sdk-check': sdk, deploy } = workflow('pages.yml').jobs
    const { leg } = sdk.strategy.matrix
    expect(sdk.needs).toBe('approval')
    expect(sdk.strategy['fail-fast']).toBe(false)
    expect(leg.length).toBeGreaterThan(1)
    expect(leg).toEqual(leg.map((_, i) => `${i + 1}/${leg.length}`))
    const checks = sdk.steps.filter(step => step.run?.includes('npm run sdk:check'))
    expect(checks).toEqual([{ run: 'npm run sdk:check -- --shard ${{ matrix.leg }}' }])
    expect(deploy.needs).toContain('sdk-check')
    expect(deploy.if).toContain("needs.sdk-check.result == 'success'")
  })
})

describe('module-pr.yml', () => {
  it('never lets a job or step fail without failing', () => {
    expect(text('module-pr.yml')).not.toMatch(/continue-on-error/)
  })

  it('declares every scope output a job reads, and each comes from a step that writes it', () => {
    const outputs = jobs.scope.outputs
    const read = [...text('module-pr.yml').matchAll(/needs\.scope\.outputs\.([\w-]+)/g)].map(match => match[1])
    expect(read.length).toBeGreaterThan(10)
    for (const name of new Set(read)) expect(Object.keys(outputs), name).toContain(name)
    // The planner's lines (module-pr.yml appends them to GITHUB_OUTPUT); the other outputs come from a step that echoes them.
    const planner = jobs.scope.steps.find(step => step.id === 'scope').run.match(/^node (scripts\/[\w.-]+) (.*) --base "\$OCTAMOD_PR_BASE" --head HEAD >> "\$GITHUB_OUTPUT"$/)
    const printed = execFileSync(process.execPath, [planner[1], ...planner[2].split(' '), '--base', 'HEAD', '--head', 'HEAD'], { cwd: root, encoding: 'utf8' })
      .trim().split('\n').map(line => line.split('=')[0])
    for (const [name, value] of Object.entries(outputs)) {
      const [, id, key] = value.match(/^\$\{\{ steps\.([\w-]+)\.outputs\.([\w-]+) \}\}$/)
      const step = jobs.scope.steps.find(step => step.id === id)
      expect(step, name).toBeTruthy()
      if (id === 'scope') expect(printed, name).toContain(key)
      else expect(step.run, name).toMatch(new RegExp('echo "' + key + '=.*>> "\\$GITHUB_OUTPUT"'))
    }
    for (const key of printed) expect(Object.values(outputs), key).toContain('${{ steps.scope.outputs.' + key + ' }}')
  })

  it('splits the SDK suite into the planner\'s two parts', () => {
    const planner = jobs.scope.steps.find(step => step.id === 'scope').run
    expect(planner).toMatch(/ --sdk-shards 2 /)
    const lines = execFileSync(process.execPath, ['scripts/pr-check-plan.mjs', '--sdk-shards', '2', '--base', 'HEAD', '--head', 'HEAD'], { cwd: root, encoding: 'utf8' })
    expect(JSON.parse(lines.match(/^parts=(.*)$/m)[1])).toEqual(['test:1/2', 'test:2/2', 'sdk:1/2', 'sdk:2/2'])
    expect(jobs['module-suites'].strategy.matrix.part).toBe('${{ fromJSON(needs.scope.outputs.parts) }}')
  })

  it('generates without judging only in the suites, on their own step', () => {
    const where = steps.filter(step => step.env && 'MODWERK_GENERATE_ONLY' in step.env)
    expect(where.map(step => [step.job, step.env.MODWERK_GENERATE_ONLY])).toEqual([['module-suites', '1']])
    expect(where[0].run).toMatch(/^npm run check -- .*--part "\$PART"$/)
    expect(JSON.stringify(jobs['module-contract'])).not.toContain('MODWERK_GENERATE_ONLY')
    expect(workflow('module-pr.yml').env).toBeUndefined()
    for (const [name, job] of Object.entries(jobs)) expect(job.env?.MODWERK_GENERATE_ONLY, name).toBeUndefined()
  })

  it('judges the catalogue and the release gates in module-contract alone, with the contract part', () => {
    // The suites only generate the catalogue, so any other part here (a suite's skips the gates) would leave no job judging it.
    expect(steps.filter(step => step.job === 'module-contract' && step.run).map(step => step.run))
      .toEqual(['npm ci --prefer-offline', 'npm run check -- --base "$(git rev-parse HEAD^1)" --part contract'])
  })

  it('judges a draft by the scope job\'s live flag, in every job that judges modules', () => {
    expect(text('module-pr.yml')).not.toMatch(/pull_request\.draft/)
    const judging = Object.entries(jobs).filter(([, job]) => job.steps.some(step => /\bnpm run (?:check|modules:check|sdk:check)\b/.test(step.run ?? '')))
    expect(judging.map(([name]) => name)).toEqual(['module-contract', 'module-suites', 'module-paths-windows'])
    for (const [name, job] of judging) expect(job.env?.MODWERK_EVIDENCE_PENDING, name).toBe('${{ needs.scope.outputs.draft }}')
  })

  it('runs Windows in two legs with the commands of the one job it replaced', () => {
    const windows = jobs['module-paths-windows']
    expect(windows.strategy).toEqual({ 'fail-fast': false, matrix: { leg: ['1/2', '2/2'] } })
    const run = leg => windows.steps.filter(step => step.run && (!step.if || step.if === 'matrix.leg == \'' + leg + '\'')).map(step => step.run)
    expect(run('1/2')).toEqual(['npm ci --prefer-offline', 'npm run modules:check -- --base "$(git rev-parse HEAD^1)"', 'npm run test -- src/catalog/module-folder.test.ts',
      'npm run sdk:check -- --shard ${{ matrix.leg }}'])
    expect(run('2/2')).toEqual(['npm ci --prefer-offline', 'npm run sdk:check -- --shard ${{ matrix.leg }}'])
  })

  it('installs octatrack-source\'s packages with the prepare script, whose mirror the import check reads', () => {
    expect(jobs['octatrack-source'].steps.filter(step => /\bnpm ci\b/.test(step.run ?? '')).map(step => step.run)).toEqual(['npm ci --prefer-offline'])
  })
})

// The shell of a step as GitHub runs it on Linux, with a gh that answers what the case needs. Like the real one, it fails
// without the token, and here also without the pull request's number, which only the step's env gives it.
const scratch = mkdtempSync(join(tmpdir(), 'workflow-rules-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))
writeFileSync(join(scratch, 'gh'), '#!/bin/sh\n[ "$GH_TOKEN" = fake-token ] && [ "$3" = 7 ] || { echo "gh: no GH_TOKEN or no pull request number" >&2; exit 4; }\n'
  + 'if [ -n "$FAKE_GH_FAIL" ]; then echo "HTTP 502" >&2; exit 1; fi\necho "$FAKE_GH_DRAFT"\n')
chmodSync(join(scratch, 'gh'), 0o755)
// The contexts GitHub fills in a step's env; the needs.* values come from each case.
const CONTEXT = { '${{ github.token }}': 'fake-token', '${{ github.event.pull_request.number }}': '7' }
function runStep(step, env) {
  expect(step.run).not.toContain('${{')
  const output = join(scratch, 'output'), script = join(scratch, 'step.sh')
  writeFileSync(output, '')
  writeFileSync(script, step.run)
  const given = Object.entries(step.env ?? {}).filter(([, value]) => value in CONTEXT).map(([name, value]) => [name, CONTEXT[value]])
  const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', script], {
    encoding: 'utf8', env: { PATH: scratch + ':' + process.env.PATH, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: 'repeat98/modwerk', ...Object.fromEntries(given), ...env },
  })
  return { status: result.status, out: result.stdout + result.stderr, output: readFileSync(output, 'utf8') }
}

describe.skipIf(process.platform === 'win32')('the steps that decide a verdict', () => {
  const draftStep = jobs.scope.steps.find(step => step.id === 'draft')
  const [guard, verdict] = jobs['module-pr-ok'].steps

  it('give gh the token and the pull request\'s number in both steps that read the draft flag', () => {
    for (const step of [draftStep, guard]) expect(step.env, step.name).toMatchObject({ GH_TOKEN: '${{ github.token }}', PR: '${{ github.event.pull_request.number }}' })
  })

  it('read the live draft flag in the scope job, and judge as ready when the read fails', () => {
    expect(runStep(draftStep, { FAKE_GH_DRAFT: 'true' })).toMatchObject({ status: 0, output: 'draft=1\n' })
    expect(runStep(draftStep, { FAKE_GH_DRAFT: 'false' })).toMatchObject({ status: 0, output: 'draft=0\n' })
    const failed = runStep(draftStep, { FAKE_GH_FAIL: '1' })
    expect(failed).toMatchObject({ status: 0, output: 'draft=0\n' })
    expect(failed.out).toMatch(/::warning::.*judges it as ready for review/)
    expect(runStep(draftStep, { FAKE_GH_DRAFT: '' }).output).toBe('draft=0\n')
  })

  it('flag the SDK suite for coldfire-cases exactly when the planner\'s parts hold it', () => {
    const sdkStep = jobs.scope.steps.find(step => step.id === 'sdk')
    expect(sdkStep.env.PARTS).toBe('${{ steps.scope.outputs.parts }}')
    // A full plan, an SDK test, the suites without the SDK part (worker.ts), and no part at all.
    const plans = ['scripts/check.mjs', 'sdk/tests/test_x.py', 'worker.ts', 'docs/x.md'].map(file => planPrChecks({ files: [file] }, { sdkShards: 2 }))
    expect(plans.map(plan => [plan.sdk, plan.parts.length > 0])).toEqual([[true, true], [true, true], [false, true], [false, false]])
    for (const plan of plans) expect(runStep(sdkStep, { PARTS: JSON.stringify(plan.parts) }), plan.parts.join()).toMatchObject({ status: 0, output: 'sdk=' + plan.sdk + '\n' })
    expect(runStep(sdkStep, { PARTS: '["sdk"]' }).output).toBe('sdk=true\n')
    expect(runStep(sdkStep, { PARTS: '' }).output).toBe('sdk=false\n')
  })

  it('fail a draft\'s run once the pull request is ready, on a fresh read', () => {
    expect(guard.if).toBe('needs.scope.outputs.draft == \'1\'')
    expect(runStep(guard, { FAKE_GH_DRAFT: 'true' }).status).toBe(0)
    expect(runStep(guard, { FAKE_GH_DRAFT: 'false' }).status).toBe(1)
    expect(runStep(guard, { FAKE_GH_FAIL: '1' }).status).toBe(1)
  })

  // A run where scope planned everything and every job passed; each case changes what it names.
  const RESULT = { scope: 'SCOPE_RESULT', 'module-contract': 'CONTRACT_RESULT', 'module-suites': 'SUITES_RESULT', 'module-paths-windows': 'WINDOWS_RESULT',
    'core-logger-host': 'LOGGER_RESULT', 'elemod-source': 'ELEMOD_RESULT', 'octatrack-source': 'OCTATRACK_RESULT', 'coldfire-cases': 'COLDFIRE_RESULT' }
  const green = { DRAFT: '0', PARTS: '["test:1/2","test:2/2","sdk:1/2","sdk:2/2"]', WINDOWS: 'true', LOGGER: 'true', ELEMOD: 'true', MODULES: 'true',
    ...Object.fromEntries(Object.values(RESULT).map(name => [name, 'success'])) }
  const judge = env => runStep(verdict, { ...green, ...env })

  it('read every job module-pr-ok needs, and each plan flag from the scope', () => {
    expect(Object.keys(RESULT)).toEqual(jobs['module-pr-ok'].needs)
    for (const [job, name] of Object.entries(RESULT)) expect(verdict.env[name], job).toBe('${{ needs.' + job + '.result }}')
    for (const name of ['DRAFT', 'PARTS', 'WINDOWS', 'LOGGER', 'ELEMOD', 'MODULES']) expect(verdict.env[name]).toBe('${{ needs.scope.outputs.' + name.toLowerCase() + ' }}')
    // The plan flag each conditional job's `if` reads is the one the verdict takes for it.
    expect(jobs['module-suites'].if).toBe('needs.scope.outputs.parts != \'[]\'')
    for (const [job, flag] of [['module-paths-windows', 'windows'], ['core-logger-host', 'logger'], ['elemod-source', 'elemod'], ['octatrack-source', 'modules']]) {
      expect(jobs[job].if, job).toBe('needs.scope.outputs.' + flag + ' == \'true\'')
      expect(verdict.run, job).toMatch(new RegExp(job + ' "\\$' + RESULT[job] + '" "\\$\\(plans "\\$' + flag.toUpperCase() + '"\\)"'))
    }
    // coldfire-cases runs on the scope's sdk flag, which a step derives from the parts; the verdict takes it from the parts.
    expect(jobs['coldfire-cases'].if).toBe('needs.scope.outputs.sdk == \'true\'')
    expect(verdict.run).toContain('coldfire-cases "$COLDFIRE_RESULT" "$sdk"')
    expect(verdict.env.SDK).toBeUndefined()
  })

  it('fail when the sdk flag skips coldfire-cases while the planner\'s parts hold the SDK suite', () => {
    const wired = judge({ SDK: 'false', COLDFIRE_RESULT: 'skipped' })
    expect(wired).toMatchObject({ status: 1, out: expect.stringContaining('::error::coldfire-cases did not pass: skipped, but the plan runs it.\n') })
    for (const PARTS of ['["test:1/2","test:2/2","sdk:1/2","sdk:2/2"]', '["sdk"]']) expect(judge({ PARTS, COLDFIRE_RESULT: 'skipped' }).status, PARTS).toBe(1)
    for (const PARTS of ['["test:1/2","test:2/2"]', '[]']) expect(judge({ PARTS, COLDFIRE_RESULT: 'skipped', SUITES_RESULT: PARTS === '[]' ? 'skipped' : 'success' }).status, PARTS).toBe(0)
  })

  it('pass when every planned job passed and only unplanned jobs were skipped', () => {
    expect(judge({})).toMatchObject({ status: 0 })
    const skipped = { PARTS: '[]', WINDOWS: 'false', LOGGER: 'false', ELEMOD: 'false', MODULES: 'false' }
    expect(judge({ ...skipped, ...Object.fromEntries(Object.values(RESULT).slice(2).map(name => [name, 'skipped'])) })).toMatchObject({ status: 0 })
    expect(judge({ DRAFT: '1' }).status).toBe(0)
  })

  // What leaves each conditional job out of the plan; scope and module-contract always run.
  const UNPLANNED = { 'module-suites': { PARTS: '[]' }, 'module-paths-windows': { WINDOWS: 'false' }, 'core-logger-host': { LOGGER: 'false' },
    'elemod-source': { ELEMOD: 'false' }, 'octatrack-source': { MODULES: 'false' }, 'coldfire-cases': { PARTS: '["test:1/2","test:2/2"]' } }

  it('judge every result of every job, planned or not: only success, or a skip the plan allows, passes', () => {
    expect(Object.keys(UNPLANNED)).toEqual(Object.keys(jobs).filter(job => jobs[job].if && job !== 'module-pr-ok'))
    // needs.<job_id>.result is one of these four (GitHub's needs context).
    for (const [job, name] of Object.entries(RESULT)) for (const result of ['success', 'failure', 'cancelled', 'skipped']) for (const planned of [true, false]) {
      if (!planned && !UNPLANNED[job]) continue
      const run = judge({ ...(planned ? {} : UNPLANNED[job]), [name]: result }), label = job + ': ' + result + (planned ? '' : ', not planned')
      if (result === 'success' || (result === 'skipped' && !planned)) {
        expect(run, label).toMatchObject({ status: 0, out: expect.stringMatching(/Every check the plan runs passed\./) })
      } else if (result === 'cancelled') {
        expect(run, label).toMatchObject({ status: 1, out: expect.stringMatching(/::error::Superseded by a newer push or event; this run does not count\./) })
        expect(run.out, label).not.toMatch(/Fix this first/)
      } else {
        const why = result === 'skipped' ? 'skipped, but the plan runs it' : 'failure'
        expect(run, label).toMatchObject({ status: 1, out: expect.stringContaining('::error::' + job + ' did not pass: ' + why + '.\n') })
        expect(run.out, label).toMatch(new RegExp('::error::Fix this first: ' + job + '\\n'))
      }
    }
  })

  it('name the first red job in the order scope, contract, suites, sources', () => {
    expect(judge({ OCTATRACK_RESULT: 'failure', SUITES_RESULT: 'failure' }).out).toMatch(/::error::Fix this first: module-suites\n/)
    expect(judge({ OCTATRACK_RESULT: 'failure', CONTRACT_RESULT: 'failure' }).out).toMatch(/::error::Fix this first: module-contract\n/)
    expect(judge({ ELEMOD_RESULT: 'failure' })).toMatchObject({ status: 1, out: expect.stringMatching(/::error::Fix this first: elemod-source\n/) })
    // An empty plan exits 1 in the planner, so scope fails and every job it plans is skipped: scope comes first.
    expect(judge({ SCOPE_RESULT: 'failure', SUITES_RESULT: 'skipped', CONTRACT_RESULT: 'skipped', DRAFT: '' }).out).toMatch(/::error::Fix this first: scope\n/)
  })

  it('fail without a draft flag of 0 or 1', () => {
    for (const DRAFT of ['', 'true', '2']) expect(judge({ DRAFT }), DRAFT).toMatchObject({ status: 1, out: expect.stringMatching(/no draft flag[\s\S]*Fix this first: scope/) })
  })

})
