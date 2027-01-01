// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { ROOT, STEPS, context, plan, record, recordMarkdown, runProcedure } from './test-procedure.mjs'

const args = { package: '/private/build.syx', identity: '/private/receipt.json', link: true, out: '/private/out' }
const setup = (extra = {}) => context(ROOT, { ...args, ...extra }, ['digitakt-ii:track-names'], {})
const step = (ctx, id) => plan(STEPS.find(s => s.id === id), ctx)
const digest = 'a'.repeat(64)

describe('Digitakt II in the shared test procedure', () => {
  it('uses the controller receipt and passes only explicit runtime trials to the link', () => {
    const linked = setup({ cases: '/private/check.json', 'soak-seconds': '5' })
    expect(linked.passOn).toEqual(['--link', '--cases', '/private/check.json', '--identity', '/private/receipt.json'])
    const [cmd] = step(linked, 'soak').commands
    expect(cmd).toEqual(expect.arrayContaining(['--identity', linked.identity, '--seconds', '5']))
    expect(cmd).not.toContain('--trial')
    const pkg = setup({ package: '/private/names.mwrm', identity: undefined, 'dt2-trial': true })
    expect(pkg.passOn).toContain('--dt2-trial')
    expect(step(pkg, 'unit-pass').commands[0]).toContain('--trial')
    expect(() => setup({ 'dt2-trial': true })).toThrow(/mwrm/)
    expect(() => setup({ identity: undefined })).toThrow(/--identity/)
    for (const seconds of ['0', 'NaN', '-1', '0.5', '86401']) expect(() => setup({ 'soak-seconds': seconds })).toThrow(/seconds/)
  })

  it('links one receipt and keeps the Digikit and Rytm executables separate', () => {
    const ctx = setup({ package: undefined, identity: undefined, stock: '/os.syx', elemod: '/core.elemod', label: 'AB12', emu: '/emu' })
    const receipt = join(ctx.out, 'dt2-identity.json')
    expect(step(ctx, 'build').commands[0]).toEqual(expect.arrayContaining(['--receipt', receipt]))
    expect(ctx.passOn).toContain(receipt)
    expect(step(ctx, 'emulator').commands[0]).toContain(ctx.emu)
    expect(step(setup({ 'no-emulator': true }), 'emulator').skip).toContain('--no-emulator')
    expect(context(ROOT, args, ['digitakt-ii:track-names'], { RYTM_EMU: '/rytm' }).emu).toBeUndefined()
    const published = context(ROOT, { published: true }, ['digitakt-ii:track-names'], {})
    expect(published.pkg).toMatch(/digitakt-ii-modules[/\\]track-names[/\\].*\.mwrm$/)
  })

  it('leaves USB alone without --link or with --no-unit', () => {
    for (const ctx of [setup({ link: false }), setup({ 'no-unit': true })])
      for (const s of STEPS.filter(s => s.unit)) expect(plan(s, ctx).commands).toBeUndefined()
  })

  async function simulate({ fail, changed = false, missing = false } = {}) {
    const ctx = setup()
    ctx.tools.unitQueue = false
    const calls = []
    const results = await runProcedure(ctx, {
      now: () => 0, exists: () => true, sha256: () => digest,
      exec: async argv => {
        if (!argv.includes('scripts/digitakt-ii-bench.py')) return { code: 0 }
        expect(argv).toContain(digest)
        const id = argv[3]
        calls.push(id)
        const output = missing && id === 'unit-read' ? '' : JSON.stringify({ saved: changed && id === 'restore' ? 0 : 1 })
        return { code: id === fail ? 1 : 0, output }
      },
    })
    return { calls, results, md: recordMarkdown(record(ctx, results, { started: 0, finished: 5, command: 'test' })) }
  }

  it('checks restore on failure and refuses missing or changed inventory', async () => {
    const error = await simulate({ fail: 'soak' })
    expect(error.calls).toEqual(['unit-read', 'unit-pass', 'soak', 'restore'])
    expect(error.md).toMatch(/Unit check failed/)
    const changed = await simulate({ changed: true })
    expect(changed.results.find(s => s.id === 'restore').status).toBe('failed')
    expect(changed.md).not.toMatch(/^Tested on a unit:/m)
    expect((await simulate({ missing: true })).calls).toEqual(['unit-read'])
  })

  it('never promotes a read-only observation to a playback or listening pass', async () => {
    const { md, results } = await simulate()
    expect(results.find(s => s.id === 'restore').status).toBe('passed')
    expect(md).toContain('Playback and release checks remain manual')
    expect(md).not.toContain('Part reload')
  })
})

it('keeps USB recording opt-in, separate from runtime trials and gated on a reviewed screen for a trig', () => {
  const values = { 'dt2-audio': true, 'dt2-trig': '1', cases: '/case.json' }
  const ctx = setup(values)
  expect(ctx.passOn).toEqual(expect.arrayContaining(['--dt2-audio', '--dt2-trig', '1']))
  expect(step(ctx, 'soak').commands[0]).toEqual(expect.arrayContaining(['--audio', '--trig', '1']))
  expect(step(setup(), 'soak').commands[0]).not.toContain('--audio')
  for (const invalid of [{ cases: undefined }, { link: false }, { 'dt2-trig': '17' }, { 'dt2-audio': false }, { 'dt2-trial': true }])
    expect(() => setup({ ...values, ...invalid })).toThrow()
})

it('passes the step 3 digest through the queue and rejects a missing inner result', async () => {
  const ctx = setup()
  const queued = []
  const results = await runProcedure(ctx, {
    now: () => 0, exists: path => path === ctx.pkg, sha256: () => digest,
    exec: async argv => {
      if (argv.includes('--unit-phase')) queued.push(argv)
      return { code: 0 }
    },
  })
  expect(queued).toHaveLength(1)
  expect(queued[0]).toEqual(expect.arrayContaining(['--unit', 'digitakt-ii', '--unit-digest', digest, '--identity', ctx.identity]))
  expect(results.find(s => s.id === 'unit-read').status).toBe('failed')
})
