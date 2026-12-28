// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { hostLeft, machineSummary, members, pullAll, refusedLines, reportsByMember, saveFailure, shedLines, summary, unitLines, when } from './diagnostics-pull.mjs'

const entry = (n, username = 'tester', data = { event: 'health', phase: 'ready' }) =>
  ({ eventId: 'e' + n, username, createdAt: new Date(Date.UTC(2026, 9, 15, 0, 0, n)).toISOString(), data })

describe('diagnostics pull', () => {
  it('initializes the delegate separately and prints only the selected key’s digest', () => {
    const owner = '1'.repeat(64), delegate = '2'.repeat(64)
    const init = (...args) => execFileSync(process.execPath, ['scripts/diagnostics-pull.mjs', '--init', ...args], {
      encoding: 'utf8', env: { ...process.env, MODWERK_DIAGNOSTICS_KEY: owner, MODWERK_DIAGNOSTICS_DELEGATE_KEY: delegate },
    })
    const hash = key => createHash('sha256').update(key).digest('hex')
    const result = init('--delegate')
    expect(result).toContain(hash(delegate))
    for (const text of [owner, delegate, hash(owner), 'DIAGNOSTICS_READ_KEY_SHA256']) expect(result).not.toContain(text)
    expect(init()).toContain('DIAGNOSTICS_READ_KEY_SHA256 = ' + hash(owner))
  })
  it('distinguishes a missing DT2 reply from a reboot or a crash in the report', () => {
    const data = { event: 'dt2_status', machine: 'digitakt-ii', phase: 'ready', set: { crc: 1, bytes: 42 },
      dt2: { signal: 'missing', ticks: 111, ageSeconds: 6, cpu: { mean: 120, peak: 700 }, dsp: { measured: 120, peak: 600 },
        modules: [{ id: 'flanger', live: false, on: false }], unknown: 1 } }
    const text = summary({ events: [entry(1, 'tester', data)], counts: [] })
    expect(text).toContain('Digitakt II · 00000001/42 · missing · last read 6 s earlier')
    expect(text).toContain('playback unknown · CPU 12.0% mean 70.0% peak · DSP 60.0% peak (120/750 blocks)')
    expect(text).toContain('flanger (version unknown) off inactive, 1 unlisted')
    expect(text).toContain('Problems (1, newest first')
    expect(text).not.toContain('crash record')
    expect(text).not.toContain('no load records')
  })
  it('shows the age of the audio clock and highlights a failed restore or a high first sample', () => {
    const status = dt2 => ({ event: 'dt2_status', machine: 'digitakt-ii', phase: 'ready', set: {crc: 1, bytes: 42},
      dt2: { signal: 'connected', ticks: 99, windows: 501, ageSeconds: 0, ...dt2 } })
    const events = [{ restore: 'skipped' }, { restore: 'waiting' }, { restore: 'incomplete' }, { cpu: {mean: 250, peak: 900} }]
      .map((dt2, i) => entry(i, 'tester', status(dt2)))
    const text = summary({ events, counts: [] })
    expect(text).toContain('250.5 s of audio windows · restore incomplete')
    expect(text).toContain('Problems (2, newest first')
  })
  it('prints the staging command, byte offset and measured residual, including zero', () => {
    const failure = { event: 'sync_failed', phase: 'sending', step: 'stage', error: 'transport' }
    const events = [{command: 'chunk', chunkOffset: 0, remainingBytes: 0}, {command: 'verify'}]
      .map((upload, i) => entry(i, 'tester', {...failure, upload}))
    const text = summary({events, counts: []})
    expect(text).toContain('command=chunk chunkOffset=0 remainingBytes=0')
    expect(text).toMatch(/command=verify($|\n)/)
  })
  it('pages from the last record of a full page and drops the overlap', async () => {
    const all = Array.from({ length: 700 }, (_, n) => entry(n))
    const asked = []
    const result = await pullAll(async since => {
      asked.push(since)
      return { events: all.filter(row => row.createdAt >= since).slice(0, 500), counts: [{ day: '2026-10-15', event: 'usb_sync_kept', count: 2 }] }
    }, '2026-09-15T00:00:00.000Z')
    expect(asked).toEqual(['2026-09-15T00:00:00.000Z', all[499].createdAt])
    expect(result.events).toHaveLength(700)
    expect(result.counts).toHaveLength(1)
  })
  it('stops when a full page cannot move the cursor', async () => {
    let calls = 0
    const same = Array.from({ length: 500 }, (_, n) => ({ ...entry(0), eventId: 'e' + n }))
    await pullAll(async () => { calls++; return { events: same, counts: [] } }, same[0].createdAt)
    expect(calls).toBe(1)
  })
  it('lists members and problems, newest first', () => {
    const failed = entry(5, 'other', { event: 'sync_failed', phase: 'sending', error: 'device', refusal: 3, modules: [{ id: 'poly8', catalogVersion: '0.3.0' }] })
    const text = summary({ events: [entry(1), failed, entry(9, 'tester', { event: 'selftest', phase: 'testing', result: 'ok' })], counts: [{ day: '2026-10-15', event: 'usb_sync_failed', count: 1 }] })
    expect(text).toContain('3 records from 2 members')
    expect(text).toContain(`@tester  last ${when(entry(9).createdAt)}\n  health 1, selftest 1`)
    expect(text).toContain('Self-test peaks are measured only while DSP modules run')
    expect(text).toContain('Problems (1, newest first')
    expect(text).toContain(`${when(failed.createdAt)} @other sync_failed sending error=device refusal=3 poly8@0.3.0`)
    expect(text).toContain('2026-10-15  failed 1')
  })
  it('lists an Analog Rytm MKII’s log apart, in its own units, and keeps it out of the Octatrack’s', () => {
    const load = { seq: 3, boot: 1, minute: 5, cpu: [585, 636], dsp1to4: [0, 0], dsp5to8: [0, 0], samples: 600, playing: 0, frameGap: 0, tickGap: 76 }
    const record = (seq, kind, a) => ({ seq, boot: 1, second: 90, kind, a, cpu: 585, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0), fx: Array(16).fill(0), keys: [...Array(15).fill(255), 0x31], screen: 0, tempo24: 0, playing: false })
    const rytm = { event: 'device_log', phase: 'ready', machine: 'analog-rytm-mkii', set: { crc: 0xf92cbc54, bytes: 237004 } }
    const events = [entry(1, 'rytmer', { ...rytm, id: 'a', log: { loads: [load], incidents: [record(1, 'start', 0), record(2, 'base', 0xf92cbc54), record(4, 'freeze', 7500)] } }),
      entry(2, 'rytmer', { ...rytm, id: 'a', log: { loads: [load], incidents: [record(1, 'start', 0), record(2, 'base', 0xf92cbc54), record(4, 'freeze', 7500)] } }), // sent twice: kept once
      entry(3, 'rytmer', { ...rytm, id: 'b', log: { loads: [load, { ...load, seq: 4, minute: 10 }], incidents: [] } }), // regrouped with a newer one: once
      entry(4, 'rytmer', { ...rytm, id: 'c', log: { loads: [{ ...load, seq: 2, minute: 0, cpu: [580, 600] }], incidents: [] } })] // a lower seq: the next boot's
    const member = members(events).get('rytmer')
    expect(member.incidents).toBeUndefined()
    const text = summary({ events, counts: [] })
    expect(text).toContain("  Analog Rytm MKII's log (set f92cbc54, 237004 bytes): 3 five-minute records, CPU peak 63.6%, mean 58.3%")
    expect(text).toContain('  analog-rytm-mkii: #2 +1m30s base set f92cbc54')
    expect(text).toContain('  analog-rytm-mkii: #4 +1m30s freeze 5.0 s, cpu 58.5%, stopped, keys 31')
    expect(text).not.toContain('unit: ')
  })
  it('lists a Model:Cycles log apart, without a playing state its records do not keep', () => {
    const record = (seq, kind, a) => ({ seq, boot: 1, second: 90, kind, a, cpu: 740, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0), fx: Array(16).fill(0), keys: [...Array(15).fill(255), 0x12], screen: 0, tempo24: 0, playing: false })
    const cycles = { event: 'device_log', phase: 'ready', machine: 'model-cycles', set: { crc: 0xf2fe7324, bytes: 5764 } }
    const text = summary({ events: [entry(1, 'cycler', { ...cycles, id: 'm', log: { loads: [], incidents: [record(1, 'start', 0), record(3, 'freeze', 7500)] } })], counts: [] })
    expect(text).toContain("  Model:Cycles's log (set f2fe7324, 5764 bytes): no load records")
    expect(text).toContain('  model-cycles: #3 +1m30s freeze 5.0 s, cpu 74.0%, keys 12')
  })
  it('keeps Digitakt II controllers apart and reports UI gaps without inventing load or playback readings', () => {
    const upload = (n, set, loads, incidents = []) => entry(n, 'tester', { event: 'device_log', phase: 'ready', machine: 'digitakt-ii', set, log: { loads, incidents } })
    const load = { seq: 2, boot: 1, minute: 5, cpu: [0, 0], dsp1to4: [0, 0], dsp5to8: [0, 0], samples: 9000, playing: 0, frameGap: 0, tickGap: 51 }
    const freeze = { seq: 3, boot: 1, second: 360, kind: 'freeze', a: 8250, cpu: 0, playing: false, keys: [255, 0x12] }
    const first = { crc: 1, bytes: 100 }, second = { crc: 1, bytes: 200 }
    const events = [upload(1, first, [load]), upload(2, first, [load, { ...load, seq: 4, minute: 10, tickGap: 8250 }], [freeze]),
      upload(3, second, [load]), upload(4, undefined, [{ ...load, tickGap: undefined }])]
    const text = summary({ events, counts: [] })
    const lines = text.split('\n').filter(line => /Digitakt II|digitakt-ii/.test(line))
    expect(lines).toEqual([
      "  Digitakt II's log (controller 00000001, 100 bytes): 2 five-minute records, longest UI tick gap 5500 ms",
      '  digitakt-ii: #3 +6m0s freeze 5.5 s, keys 12',
      "  Digitakt II's log (controller 00000001, 200 bytes): 1 five-minute record, longest UI tick gap 34 ms",
      "  Digitakt II's log: 1 five-minute record",
    ])
  })
  it('reports the anonymous Digitakt II setup counts once across pages, apart from member logs', async () => {
    const all = Array.from({ length: 501 }, (_, n) => entry(n))
    const result = await pullAll(async since => ({
      events: all.filter(row => row.createdAt >= since).slice(0, 500), counts: [],
      steps: [{ day: '2026-10-15', event: 'dt2_base_guide_step', detail: 'confirmed', count: 2 },
        { day: '2026-10-14', event: 'dt2_base_guide_step', detail: 'confirmed', count: 1 },
        { day: '2026-10-15', event: 'dt2_base_guide_step', detail: 'send-failed', count: 1 },
        { day: '2026-10-15', event: 'base_guide_step', detail: 'opened', count: 19 }],
    }), '2026-09-15T00:00:00.000Z')
    expect(summary(result)).toContain('Digitakt II setup (anonymous step counts): send-failed 1, confirmed 3\n')
    expect(summary({ events: [], counts: [] })).not.toContain('Digitakt II setup')
  })
  it('shows how a disconnected trial ended in Problems', () => {
    const event = entry(1, 'tester', { event: 'sync_failed', phase: 'trial', error: 'disconnected', step: 'trial', reconnect: 'closed' })
    expect(summary({ events: [event], counts: [] }).split('Problems (')[1]).toContain('error=disconnected step=trial reconnect=closed')
  })
  it('fits a burst of matching browser failures on one line without losing the previous USB failure', () => {
    const browser = { event: 'unhandled_rejection', phase: 'browser', kind: 'TypeError', area: 'configuration', client: { browser: 'chrome', major: 150, os: 'macos' } }
    const burst = Array.from({ length: 41 }, (_, i) => entry(i + 3, 'tester', browser))
    const events = [entry(1, 'tester', { event: 'sync_failed', phase: 'sending', step: 'activate', error: 'transport' }),
      entry(2, 'other', browser), ...burst, entry(44, 'tester', { ...browser, area: 'forum' }),
      entry(45, 'tester', { ...browser, client: { ...browser.client, os: 'windows' } }),
      entry(46, 'tester', { ...browser, kind: 'RangeError' }), entry(47, 'tester', { ...browser, event: 'browser_error' }),
      entry(110, 'tester', browser)]
    const text = summary({ events, counts: [] })
    const problems = text.split('Problems (')[1].split('Stability')[0]
    expect(problems).toContain('48, newest first')
    expect(problems).toContain('41 reports in 40 s')
    expect(problems).toContain('@tester sync_failed')
    expect(problems).toContain('@other unhandled_rejection')
    expect(problems.match(/@tester unhandled_rejection/g)).toHaveLength(5)
    expect(problems).toContain('@tester browser_error')
    expect(text).toContain('unhandled_rejection 45')
  })
  it('lists failures before a USB connection with the reported reason and optional client', () => {
    const link = (n, failure, client) => entry(n, 'tester', { event: 'link_failed', phase: 'idle', failure, client })
    const text = summary({ events: [link(1, 'no-device'), entry(2), link(3, 'claim-failed', { browser: 'chrome', major: 150, os: 'linux' })], counts: [] })
    const problems = text.split('Problems (')[1]
    expect(problems.split('\n').slice(0, 3)).toEqual([
      '2, newest first, up to 30):',
      `  ${when(entry(3).createdAt)} @tester link_failed idle failure=claim-failed chrome 150/linux`,
      `  ${when(entry(1).createdAt)} @tester link_failed idle failure=no-device`,
    ])
  })
  it('counts restarts from the unit’s log and names what each boot’s restore did, once per change', () => {
    const base = 'a'.repeat(64)
    const start = (seq, boot) => ({ seq, boot, second: 0, kind: 'start', a: 0, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: [], fx: [], keys: [], screen: 0, tempo24: 0, playing: false })
    const health = (n, saved, savedCount, live) => entry(n, 'tester', { event: 'health', phase: 'ready', base, active: base, reading: { saved, savedCount, live } })
    const at = (n, event) => entry(n, 'tester', { event, phase: 'ready', base, active: base })
    const events = [at(1, 'connected'), health(2, 2, 0, 0), health(3, 7, 6, 6), at(4, 'connected'), health(5, 1, 6, 6),
      at(6, 'connected'), health(7, 1, 6, 6), at(8, 'connected'), health(9, 4, 0, 0),
      entry(10, 'tester', { event: 'device_log', phase: 'ready', log: { loads: [], incidents: [start(1, 5), start(4, 6), start(9, 7)] } })]
    const found = members(events).get('tester')
    // The first reading after each connection only; a repeat of the same result (a plain reconnect) is not listed again.
    expect(found.reloads.map(r => [r.at, r.saved])).toEqual([[entry(2).createdAt, 2], [entry(5).createdAt, 1], [entry(9).createdAt, 4]])
    expect(found.bases).toEqual([base])
    const text = summary({ events, counts: [] })
    expect(text).toContain("  restarts 2 (the unit's log, starts 5-7)")
    expect(text).toContain(`  set reloads at boot: ${when(entry(2).createdAt)} nothing saved, ${when(entry(5).createdAt)} RESTORED 6/6, ${when(entry(9).createdAt)} another base’s set`)
  })
  it('reports card write failures after Keep and skips repeat readings of the same failure', () => {
    const health = (n, saved) => entry(n, 'tester', { event: 'health', phase: 'ready', reading: { saved, savedCount: 3, live: 3 } })
    const events = [
      entry(1, 'tester', { event: 'kept', phase: 'ready' }),
      health(2, 7), health(3, 8), health(4, 8), health(5, 7), health(6, 8), health(7, 9),
    ]
    const text = summary({ events: [...events].reverse(), counts: [] })
    expect(text).toContain('Problems (3, newest first')
    const problems = text.split('Problems (')[1].split('\n').slice(1, 4)
    expect(problems).toEqual([
      `  ${when(entry(7).createdAt)} @tester health ready card=too big`,
      `  ${when(entry(6).createdAt)} @tester health ready card=save failed`,
      `  ${when(entry(3).createdAt)} @tester health ready card=save failed`,
    ])
  })
  it('keeps a lost claim out of the problems when the sync was kept within ten seconds', () => {
    const lost = (second, user) => entry(second, user, { event: 'link_failed', phase: 'trial', failure: 'claim-failed' })
    const text = summary({ events: [lost(0, 'tester'), entry(3, 'tester', { event: 'kept', phase: 'ready' }), lost(20, 'tester'), lost(1, 'other')], counts: [] })
    expect(text).toContain('Problems (2, newest first')
    expect(text.split('Problems (')[1]).toContain('@other link_failed trial')
  })
  it('tells a host that suspended the port from a port that is stuck', () => {
    // A field record: settled, then four samples of a configured, suspended port with VBUS and the pull-up on.
    const slept = { kind: 'usb_gone', a: 0x8200d00, screen: 0xa8000a85, tempo24: 0x80001, cpu: 0, dsp1to4: 0, dsp5to8: 0,
      machines: [16, 0, 0, 0, 0, 0, 44, 147, 0, 0, 0, 0, 3, 0, 180, 180, 180, 0, 0, 0, 8, 32, 13, 0],
      fx: [168, 0, 10, 133, 1, 0, 3, 0, 8, 32, 13, 0, 168, 0, 10, 133], keys: [1, 0, 3, 0, 8, 32, 13, 0, 168, 0, 10, 133, 1, 0, 3, 0] }
    expect(hostLeft(slept)).toBe(true)
    const unplugged = { ...slept, a: 0x8202100, screen: 0xac000004, tempo24: 0x80000, machines: slept.machines.map((v, i) => i < 20 ? v : 0), fx: slept.fx.map(() => 0), keys: slept.keys.map(() => 0) }
    expect(hostLeft(unplugged)).toBe(true)
    const reconnecting = { ...slept, machines: slept.machines.with(13, 2) } // off the bus when the frames stopped
    expect(hostLeft(reconnecting)).toBe(false)
    const attached = { ...slept, screen: 0xa8000a05 } // enabled and not suspended: the host is there and silent
    expect(hostLeft(attached)).toBe(false)
  })
  it('keeps the card build’s refused selections out of the problems', () => {
    const check = n => entry(n, 'tester', { event: 'build_failed', phase: 'preparing', buildKind: 'octatrack-firmware', error: 'selection' })
    const text = summary({ events: [check(1), check(2), entry(3, 'other', { event: 'build_failed', phase: 'building', buildKind: 'octatrack-base', error: 'build' })], counts: [] })
    expect(text).toContain('Problems (1, newest first')
    expect(text).toContain('Card-build checks that refused a selection (on every module change; not failures): @tester 2')
  })
  it('names each base against the site’s, the last self-test’s peaks and the member’s reports', () => {
    const old = 'a'.repeat(64), current = 'd'.repeat(64)
    const reading = { state: 3, failed: 64, ran: 3, cpu: 879, tracks1to4: 418, tracks5to8: 573 }
    const events = [entry(1, 'tester', { event: 'connected', phase: 'ready', base: old, active: old }),
      entry(2, 'tester', { event: 'selftest', phase: 'testing', base: current, reading }),
      entry(3, 'tester', { event: 'selftest', phase: 'testing', base: current, reading: { state: 2, failed: 0, ran: 0, cpu: 0, tracks1to4: 0, tracks5to8: 0 } })]
    const reports = reportsByMember([{ number: 646, title: '[poly8] freezes', state: 'OPEN', body: 'Reported on [Modwerk](https://modwerk.app/) by [tester](https://modwerk.app/forum/profile/tester/) · @repeat98' },
      { number: 1, title: 'no profile', state: 'OPEN', body: 'GitHub only' }])
    expect([...reports.keys()]).toEqual(['tester'])
    const text = summary({ events, counts: [] }, { base: current, reports })
    expect(text).toContain('base aaaaaaaa (older than the site’s dddddddd) → dddddddd (the site’s current base)')
    const post = 'e'.repeat(64)
    expect(summary({ events: [...events, entry(4, 'tester', { event: 'connected', phase: 'ready', base: post, active: post })], counts: [] }, { base: current, layouts: { 'tracks-main-cue': current, 'tracks-post': post } }))
      .toContain('→ eeeeeeee (the site’s current base, tracks-post layout)')
    expect(text).toContain('  report #646 open: [poly8] freezes')
    expect(text).toContain('  last self-test passed, no DSP module ran')
    expect(text).toContain(`  highest self-test peaks ${when(entry(2).createdAt)}: CPU 87.9%, DSP T1-4 41.8%, T5-8 57.3%`)
  })
  it('shows live load, a stopped unit and the unit’s own log once each', () => {
    const freeze = { seq: 9, boot: 4, second: 125, kind: 'freeze', a: 13781, cpu: 950, dsp1to4: 400, dsp5to8: 500, machines: Array(24).fill(0),
      fx: [33, ...Array(15).fill(0)], keys: [...Array(14).fill(255), 0x28, 0x1c], screen: 0x400cbf2c, tempo24: 2880, playing: true }
    const load = { seq: 8, boot: 4, minute: 5, cpu: [400, 870], dsp1to4: [200, 250], dsp5to8: [300, 350], samples: 600, playing: 300 }
    const log = { loads: [load], incidents: [freeze] }
    const events = [entry(1, 'tester', { event: 'load', phase: 'ready', live: { samples: 10, cpu: [500, 940] } }),
      entry(2, 'tester', { event: 'unresponsive', phase: 'ready', reason: 'ui', live: { samples: 3 } }),
      entry(3, 'tester', { event: 'device_log', phase: 'ready', log }), entry(4, 'tester', { event: 'device_log', phase: 'ready', log })]
    const text = summary({ events, counts: [] })
    expect(text).toContain('live load')
    expect(text).toContain('CPU 50.0% mean, 94.0% peak')
    expect(text).toContain("unit's load log: 1 five-minute records, CPU peak 87.0%")
    expect(text.match(/unit: #9 start 4 \+2m5s freeze 5\.0 s, cpu 95\.0%/g)).toHaveLength(1)
    expect(text).toContain('playing at 120.0 BPM, screen 0x400cbf2c, keys 28 1c, fx 21 0')
    expect(text).toContain('unresponsive ready reason=ui')
  })
  it('names the stall record’s report words that help triage', () => {
    const report = Array.from({ length: 85 }, (_, i) => i) // synthetic: each word is its own index
    report[66] = 973 // cpu, per mille
    const text = summary({ events: [entry(1, 'tester', { event: 'device_log', phase: 'ready', log: { loads: [], incidents: [], stall: { count: 2, reason: 1, ticks: 400, report } } })], counts: [] })
    expect(text).toContain('  stall record 2: reason 1 (1 frames stopped, 2 eDMA refused) at tick 400\n' +
      '    report: frames 1, watchTicks 15, rejected0 8, rejected1 9, errors 10, edmaErrors 42, missed 59, setModules 64, cpu 97.3%\n')
    expect(summary({ events: [entry(1, 'tester', { event: 'device_log', phase: 'ready', log: { loads: [], incidents: [], stall: { count: 1, reason: 2, ticks: 9, report: [11, 5] } } })], counts: [] }))
      .toContain('at tick 9\n    report: frames 5\n') // a short report names what it holds
  })
  it('names what a refused restore dropped', () => {
    const mods = ids => ids.map(id => ({ id, catalogVersion: '0.1.0' }))
    const events = [entry(1, 'tester', { event: 'connected', phase: 'ready' }),
      entry(2, 'tester', { event: 'health', phase: 'ready', reading: { saved: 7, savedCount: 3, live: 3 }, modules: mods(['miniverb', 'ring-sc', 'poly8']) }),
      entry(3, 'tester', { event: 'connected', phase: 'ready' }),
      entry(4, 'tester', { event: 'health', phase: 'ready', reading: { saved: 6, savedCount: 2, live: 2 }, modules: mods(['miniverb', 'poly8']) })]
    expect(summary({ events, counts: [] })).toContain('refused (missing ring-sc)')
    // A base with RESTORE names every module it left out and why, instead of the guess.
    events.push(entry(5, 'tester', { event: 'connected', phase: 'ready' }),
      entry(6, 'tester', { event: 'health', phase: 'ready', reading: { saved: 10, savedCount: 3, live: 1 }, modules: mods(['poly8']),
        restore: [{ id: 'miniverb', refusal: 0x100, check: 0 }, { id: 'other', refusal: 2, check: 1 }] }))
    expect(summary({ events, counts: [] })).toContain('left out after a failed start (left out miniverb: the last start crashed or froze loading it, other: module memory)')
  })
  it('reports a full set incident as a lower bound because the log holds fourteen IDs', () => {
    const set = { seq: 1, boot: 1, second: 0, kind: 'set', screen: 0, tempo24: 0,
      machines: Array(24).fill(1), fx: Array(16).fill(2), keys: Array(16).fill(3) }
    expect(unitLines([{ ...set, a: 13 }])[0]).toContain('set 13 installed:')
    expect(unitLines([{ ...set, a: 14 }])[0]).toContain('set at least 14 installed:')
  })
  it('says where a failed save stopped, from its set record (#2255)', () => {
    // A sector write on MODWERK1.SET (check 2) gave 0 at sector 330: 198 KiB to write (12,672 units), the file 30 KiB before.
    const set = { seq: 9, boot: 3, second: 40, kind: 'set', a: 6, machines: Array(24).fill(0), fx: Array(16).fill(0), keys: Array(16).fill(0),
      screen: (330 << 16) | 3, tempo24: 0x104, cpu: 12672, dsp5to8: 1920, dsp1to4: 2, playing: false }
    expect(saveFailure(set)).toBe('save to MODWERK1.SET failed at writing a sector (sector 330); 198 KiB to write, the file 30 KiB before')
    expect(unitLines([set])[0]).toContain('; save to MODWERK1.SET failed at writing a sector (sector 330)')
    // Opening the file failed with stock's -5 (its low byte), on MODWERK0.SET: no sector.
    expect(saveFailure({ ...set, screen: (0xfb << 8) | 1, dsp1to4: 1, dsp5to8: 0 }))
      .toBe('save to MODWERK0.SET failed at opening the file to write, stock gave -5; 198 KiB to write, the file 0 KiB before')
  })
  it('names a restore’s refused package from its set record', () => {
    const set = { seq: 4, boot: 3, second: 5, kind: 'set', a: 1, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: [0x3c, 0xbe, 0xdc, 0x9c, ...Array(20).fill(0)],
      fx: Array(16).fill(0), keys: Array(16).fill(0), screen: 0x773c84aa, tempo24: 5, playing: false }
    expect(unitLines([set])[0]).toContain('1 installed: Mini Verb; refused SC Ringmod (busy)')
    // Base 0.7.10 adds the loader's check that refused it and the module pool then, in 16-byte units.
    expect(unitLines([{ ...set, tempo24: 2, dsp1to4: 2, cpu: 10084, dsp5to8: 39068 }])[0])
      .toContain('refused SC Ringmod (module memory, by its DSP claims meeting a delay buffer, module memory 158 KiB used, largest free block 610.4 KiB)')
    expect(unitLines([{ ...set, tempo24: 2, dsp1to4: 1, cpu: 48640, dsp5to8: 96 }])[0])
      .toContain('refused SC Ringmod (module memory, by the module pool, module memory 760 KiB used, largest free block 1.5 KiB)')
    // The 2 MiB pool: bits 16-19 of each in dsp1's top nibbles.
    expect(unitLines([{ ...set, tempo24: 2, dsp1to4: 0x1101, cpu: 32714, dsp5to8: 3214 }])[0])
      .toContain('refused SC Ringmod (module memory, by the module pool, module memory 1535 KiB used, largest free block 1074.2 KiB)')
  })
  it('names the USB Audio package in both the installed list and a refused restore', () => {
    const set = { seq: 1, boot: 1, second: 0, kind: 'set', a: 1,
      machines: [0xb1, 0x28, 0x8f, 0x29], fx: [], keys: [], screen: 0, tempo24: 0 }
    expect(unitLines([set])[0]).toContain('1 installed: USB Audio')
    expect(unitLines([{ ...set, a: 0, screen: 0xb1288f29, tempo24: 5 }])[0]).toContain('refused USB Audio (busy)')
  })
  it('calls a stall found at a start on another base an OS upgrade, and one on the same base nothing', () => {
    const at = (seq, boot, kind, a = 0) => ({ seq, boot, second: 0, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 0, playing: false })
    const lines = unitLines([at(1, 1, 'base', 0xb5fae2ae), at(2, 2, 'base', 0x049efc39), at(3, 2, 'stall', 1), at(4, 3, 'base', 0x049efc39), at(5, 3, 'stall', 1)])
    expect(lines.filter(l => l.includes('stall'))).toEqual([
      '  unit: #3 start 2 +0m0s stall reason 1 (an OS upgrade: this start runs another base; not a hang)', '  unit: #5 start 3 +0m0s stall reason 1'])
  })
  it('calls a stopped freeze until a restart before a start on another base an OS upgrade, and no other freeze', () => {
    const at = (seq, boot, kind, a = 0, more = {}) => ({ seq, boot, second: 0, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 0, playing: false, ...more })
    const note = ' (an OS upgrade: the next start runs another base; not a hang)'
    // diag.c adds the freeze at the next start but keeps the boot it happened in: starts 1 and 3 froze before a new base, 2 and 4 did not.
    const lines = unitLines([at(1, 1, 'base', 0xb5fae2ae), at(2, 2, 'base', 0x049efc39), at(3, 1, 'freeze'), at(4, 2, 'freeze'), at(5, 3, 'base', 0x049efc39),
      at(6, 4, 'base', 0x27c9d36f), at(7, 3, 'freeze', 0, { playing: true }), at(8, 3, 'freeze', 25919), at(9, 3, 'freeze'), at(10, 4, 'freeze')])
    expect(lines.filter(l => l.includes('freeze')).map(l => [l.match(/#(\d+)/)[1], l.endsWith(note)])).toEqual(
      [['3', true], ['4', false], ['7', false], ['8', false], ['9', true], ['10', false]])
  })
  it('calls a stopped freeze after PROJ … YES YES before a start on the same base a likely OS upgrade of that base', () => {
    const walk = [...Array(12).fill(255), 0x1c, 0x20, 0x31, 0x31], other = [...Array(12).fill(255), 0x1c, 0x20, 0x31, 0x32]
    const at = (seq, boot, kind, a = 0, more = {}) => ({ seq, boot, second: 0, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: walk, screen: 0, tempo24: 0, playing: false, ...more })
    const note = ' (likely an OS upgrade of the same base: PROJ … YES YES before it; not a hang)'
    const lines = unitLines([at(1, 1, 'base', 0x049efc39), at(2, 2, 'base', 0x049efc39), at(3, 1, 'freeze'), at(4, 1, 'freeze', 0, { keys: other }),
      at(5, 1, 'freeze', 0, { playing: true }), at(6, 1, 'freeze', 25919), at(7, 2, 'freeze')])
    expect(lines.filter(l => l.includes('freeze')).map(l => [l.match(/#(\d+)/)[1], l.endsWith(note)])).toEqual(
      [['3', true], ['4', false], ['5', false], ['6', false], ['7', false]])
  })
  it('calls a freeze whose processor sat in stock’s flash routines an OS upgrade, and only names the USB DISK reply wait', () => {
    const at = (seq, boot, kind, a = 0, more = {}) => ({ seq, boot, second: 0, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 0, playing: false, ...more })
    // An MKI's walk (no PROJ key) on the same base: the keys alone say nothing.
    const pc = (seq, a, screen) => at(seq, 1, 'freeze_pc', a, { screen, cpu: 0x2000, dsp5to8: 0x2000 })
    const lines = unitLines([at(1, 1, 'base', 0xddb56b72), at(2, 2, 'base', 0xddb56b72), at(3, 1, 'freeze'), pc(4, 0x40020672, 0x40020852),
      at(5, 1, 'freeze'), pc(6, 0x4001d078, 0x4001d078), at(7, 1, 'freeze'), pc(8, 0x40020672, 0x40032468)])
    expect(lines.filter(l => / freeze /.test(l)).map(l => [l.match(/#(\d+)/)[1], l.endsWith('(an OS upgrade or reflash: the processor sat in stock’s flash routines; not a hang)')]))
      .toEqual([['3', true], ['5', false], ['7', false]])
    expect(lines.find(l => l.includes('#6 '))).toContain('0x4001d078 level 0 in TCB 0x0 (stock’s USB DISK reply wait)')
  })
  it('counts a freeze in the USB interrupt’s own reply wait, even after the keys that open USB DISK MODE', () => {
    const at = (seq, kind, a = 0, more = {}) => ({ seq, boot: 1, second: 0, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: [...Array(12).fill(255), 0x1c, 0x20, 0x21, 0x31], screen: 0, tempo24: 0, playing: false, ...more })
    const pc = (seq, a, sr) => at(seq, 'freeze_pc', a, { screen: a, cpu: sr, dsp5to8: sr })
    const lines = unitLines([at(1, 'freeze'), pc(2, 0x4001d078, 0x2400), at(3, 'freeze'), pc(4, 0x4001cc70, 0x2400), at(5, 'freeze'), pc(6, 0x4001d6d8, 0x2400), at(7, 'freeze'), pc(8, 0x4001d078, 0x2700)])
    expect(lines.filter(l => / freeze /.test(l)).map(l => [l.match(/#(\d+)/)[1], l.endsWith('not a hang)')])).toEqual([['1', false], ['3', false], ['5', false], ['7', true]])
  })
  it.each([
    [0x3ffffffe, false], [0x40000000, true], [0x40fffffc, true], [0x41000000, false],
  ])('only prints instruction bytes the crash handler captured at PC %i', (pc, captured) => {
    const crash = { count: 1, vector: 4, pc, code: [0x12345678], memory: [0x87654321] }
    const events = [entry(1, 'tester', { event: 'device_log', log: { crash } })]
    const text = summary({ events, counts: [] })
    expect(text).toContain(`crash record 1: vector 4 pc 0x${pc.toString(16)}`)
    if (captured) expect(text).toContain('code 12345678 uncached 87654321')
    else {
      expect(text).toContain('instruction bytes unavailable (PC outside SDRAM)')
      expect(text).not.toMatch(/12345678|87654321/)
    }
  })
  it('names a crash incident’s program counter from the symbols kept for its base, and from no other base’s', () => {
    const at = (seq, kind, a) => ({ seq, boot: 1, second: 0, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 0, playing: false })
    const names = base => base === 'b5fae2ae' ? address => address === 0x40a00004 ? 'tick+0x4' : '' : undefined
    expect(unitLines([at(1, 'base', 0xb5fae2ae), at(2, 'crash', 0x40a00004)], names).at(-1)).toBe('  unit: #2 start 1 +0m0s crash pc 0x40a00004 (tick+0x4)')
    expect(unitLines([at(1, 'base', 0x049efc39), at(2, 'crash', 0x40a00004)], names).at(-1)).toBe('  unit: #2 start 1 +0m0s crash pc 0x40a00004')
    // A freeze from base 0.8.6 on: the frozen code's stack, its return address named; an older base's record has none.
    const stack = [0, 0, 0, 2, 0x40, 0x05, 0x51, 0x4e, ...Array(24).fill(0)]
    const frozen = { ...at(3, 'freeze_pc', 0x4003246a), fx: stack.slice(0, 16), keys: stack.slice(16) }
    const knob = base => base === 'b5fae2ae' ? address => address === 0x4005514e ? 'knob routine+0x146' : '' : undefined
    expect(unitLines([at(1, 'base', 0xb5fae2ae), frozen], knob).at(-1)).toContain('; its stack held 0x2 0x4005514e (knob routine+0x146) 0x0')
    expect(unitLines([at(1, 'base', 0xb5fae2ae), at(3, 'freeze_pc', 0x4003246a)], knob).at(-1)).not.toContain('stack')
  })
  it('keeps an earlier log apart from the one a new base restarts at start 1', () => {
    const at = (seq, boot, kind, a = 0, more = {}) => ({ seq, boot, second: 60 * seq, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 2880, playing: false, ...more })
    const log = (n, base, incidents) => entry(n, 'tester', { event: 'device_log', phase: 'ready', base, log: { loads: [], incidents } })
    const old = 'a'.repeat(64), next = 'b'.repeat(64)
    const events = [log(1, old, [at(1, 1, 'start'), at(2, 2, 'start'), at(3, 3, 'start')]), log(2, old, [at(4, 3, 'hot', 10, { cpu: 920 })]),
      log(3, old, [at(4, 3, 'hot', 10, { cpu: 920 }), at(5, 4, 'start')]), // sent again by another browser: the same log
      log(4, next, [at(1, 1, 'start'), at(2, 1, 'base', 0xbbbbbbbb), at(3, 1, 'set')]), log(5, next, [at(4, 2, 'start'), at(5, 2, 'base', 0xbbbbbbbb)])]
    const text = summary({ events, counts: [] })
    expect(text).toContain("  restarts 3 (the unit's earlier log, from base aaaaaaaa, starts 1-4)\n  restarts 1 (the unit's log, from base bbbbbbbb, starts 1-2)")
    expect(text).toContain('  unit: #4 start 3 +4m0s hot (10 half-seconds at 90 %+), cpu 92.0%')
    expect(text).toContain('machines ' + Array(24).fill(0).join(' ') + ' (an earlier log, base aaaaaaaa)\n  unit: #2 start 1 +2m0s base bbbbbbbb\n')
  })
  it('puts each machine\'s skipped renders beside what admission books for it, most first', () => {
    const machines = Array(24).fill(0); machines.splice(0, 3, 1, 0x46, 0x4d); machines.splice(6, 3, 1, 0x46, 0x4d); machines.splice(15, 3, 1, 0x55, 0x47) // T1, T3 FM, T6 UG
    const vector = Array(24).fill(0), other = Array(24).fill(1); vector.splice(3, 3, 0, 0x53, 0x32)
    const at = (seq, boot, kind, a) => ({ seq, boot, second: seq, kind, a, cpu: 800, dsp1to4: 0, dsp5to8: 0, machines, fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 2880, playing: true })
    const member = (...records) => ({ incidents: new Map(records.map(r => ['0/' + r.seq, { ...r, epoch: 0 }])) })
    const found = new Map([
      ['a', member(at(1, 1, 'shed', (0b101 << 24 | 40) >>> 0), at(2, 1, 'shed', (0b101 << 24 | 900) >>> 0), at(3, 2, 'shed', 1 << 24 | 50))], // FM on T1 and T3 shed; a second start, T1 only
      ['b', member(at(1, 1, 'shed', (1 << 29 | 7) >>> 0))], // only T6 (UG) shed
      // VECTOR on T2, named by a CPU record; what a set, a detail and a start record hold in that field names no machine.
      ['c', member({ ...at(1, 1, 'cpu', 1), machines: vector }, { ...at(2, 1, 'set', 3), machines: other }, { ...at(3, 1, 'detail', 3), machines: other }, { ...at(4, 2, 'start', 0), machines: other })],
      ['repeat98', member(at(1, 1, 'shed', (0b101 << 24 | 99999) >>> 0))]])
    const lines = shedLines(found, { synth: { first: 31.3, each: 26.9 } }, new Map([['FM', 'synth'], ['UG', 'ungemach'], ['S2', 'vector']]))
    // Every log's track list names T6's UG, and b's names FM: only units and starts whose shed tracks held it dropped it.
    expect(lines).toEqual([
      '  synth (FM): dropped on 1 of 2 units whose log names it, 2 of 3 starts, 950 renders skipped, 1 of those starts with two or more of its tracks; booked first 31.3, each 26.9',
      '  ungemach (UG): dropped on 1 of 2 units whose log names it, 1 of 3 starts, 7 renders skipped; not booked',
      '  vector (S2): dropped on 0 of 1 unit whose log names it, 0 of 1 start, 0 renders skipped; not booked'])
  })
  it('names the last refused picks, each once, and which were taken while stopped', () => {
    const at = (seq, boot, name, a, why = 1, stopped = 0) => ({ epoch: 0, seq, boot, second: seq, kind: 'detail', a, cpu: 0, dsp1to4: 0, dsp5to8: 0,
      machines: [...Array(10).fill(0), stopped, ...Array(13).fill(0)], fx: Array(16).fill(0), keys: Array(16).fill(255), screen: Buffer.from(name).readUInt32BE(0), tempo24: why, playing: false })
    const member = (...records) => ({ incidents: new Map(records.map(r => ['0/' + r.seq, r])) })
    expect(refusedLines(new Map([
      ['a', member(at(1, 1, 'TAPE', 1, 1, 1), at(2, 1, 'TAPE', 1), at(3, 1, 'TAPE', 2), at(4, 2, 'FM S', 1, 1 << 16), at(5, 3, 'NONE', 0))], // the second beside a LATE record: the same refusal
      ['b', member(at(1, 1, 'TAPE', 1))], ['repeat98', member(at(1, 1, 'TAPE', 1))]]))).toEqual([
      '  TAPE (effect): last refused pick 3 times on 2 units, 1 while stopped',
      '  FM S (machine): last refused pick 1 time on 1 unit, 0 while stopped'])
  })
  it('names the machines a CPU record refused this time, and keeps an older base’s record as it was', () => {
    const machines = Array(24).fill(0); machines.splice(6, 3, 1, 0x46, 0x4d); machines.splice(15, 3, 0, 0x47, 0x52) // T3 FM, T6 GR
    const at = a => ({ seq: 7, boot: 2, second: 75, kind: 'cpu', a, cpu: 600, dsp1to4: 0, dsp5to8: 0, machines,
      fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 2880, playing: true })
    expect(unitLines([at((0x24 << 24 | 0x24 << 16 | 5) >>> 0)])[0]).toContain(' cpu 5 machines refused for CPU since the start, this time T3 FM, T6 GR, cpu 60.0%')
    expect(unitLines([at(0x04 << 24 | 3)])[0]).toContain(' cpu 3 machines refused for CPU, tracks 3, cpu 60.0%')
  })
  it('leaves short hot spells of a stopped unit out and counts them, keeping long and playing ones', () => {
    const at = (seq, kind, a, playing = false) => ({ seq, boot: 1, second: 0, kind, a, cpu: 950, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 2880, playing })
    const lines = unitLines([at(1, 'hot', 2), at(2, 'hot', 9), at(3, 'hot', 10), at(4, 'hot', 2, true)])
    expect(lines[0]).toBe('  unit: 2 hot spells under 5 s while stopped left out (key presses and project loads)')
    expect(lines.slice(1).map(l => l.slice(0, 12))).toEqual(['  unit: #3 s', '  unit: #4 s'])
  })
  it('calls a stopped freeze until a restart after PROJ … RIGHT YES likely USB disk mode, and no other freeze', () => {
    const walk = [...Array(10).fill(255), 0x1c, 0x20, 0x33, 0x20, 0x21, 0x31], other = [...Array(14).fill(255), 0x27, 0x28]
    const at = (seq, boot, kind, a = 0, more = {}) => ({ seq, boot, second: 0, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: walk, screen: 0, tempo24: 0, playing: false, ...more })
    const note = ' (likely USB disk mode or an upgrade prompt, beta finding 72: PROJ … RIGHT YES before it; not a hang)'
    const lines = unitLines([at(1, 1, 'base', 0x049efc39), at(2, 2, 'base', 0x049efc39), at(3, 1, 'freeze'), at(4, 1, 'freeze', 0, { playing: true }),
      at(5, 1, 'freeze', 0, { keys: other }), at(6, 1, 'freeze', 25919)])
    expect(lines.filter(l => l.includes('freeze')).map(l => [l.match(/#(\d+)/)[1], l.endsWith(note)])).toEqual([['3', true], ['4', false], ['5', false], ['6', false]])
  })
  it('leaves a start’s own brake and late-entry records out and counts them, keeping one while playing', () => {
    const at = (seq, kind, a, more = {}) => ({ seq, boot: 1, second: 0, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 2880, playing: false, ...more })
    const lines = unitLines([at(1, 'start', 0), at(2, 'brake', 1), at(3, 'late', 0xac000000), at(4, 'brake', 0x800001, { second: 255, cpu: 463, playing: true })])
    expect(lines[0]).toBe('  unit: 2 brake or late-entry records at a start left out (the start\'s own frame lag)')
    expect(lines.slice(1).map(l => l.slice(0, 12))).toEqual(['  unit: #4 s'])
  })
  it('adds up each version’s starts, logged hours, hangs and syncs, without the owner’s unit or an OS upgrade', () => {
    const at = (seq, boot, kind, a = 0, more = {}) => ({ seq, boot, second: 0, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 0, playing: false, ...more })
    const load = seq => ({ seq, boot: 1, minute: 5 * seq, cpu: [500, 520], dsp1to4: [300, 310], dsp5to8: [300, 310], samples: 600, playing: 300 })
    const incidents = [at(1, 1, 'start'), at(2, 1, 'base', 0xaaaaaaaa), at(3, 2, 'start'), at(4, 2, 'base', 0xaaaaaaaa), at(5, 2, 'stall', 1), // start 1's session stalled
      at(6, 3, 'start'), at(7, 3, 'base', 0xbbbbbbbb), at(8, 3, 'stall', 1), // found after an OS upgrade: no hang
      at(9, 3, 'freeze', 0, { playing: true }), at(10, 3, 'freeze', 25919)] // one until a restart, one that passed
    const log = (n, username) => entry(n, username, { event: 'device_log', phase: 'ready', log: { incidents, loads: Array.from({ length: 12 }, (_, i) => load(i + 1)) } })
    const sync = (n, event, more = {}) => entry(n, 'tester', { event, phase: 'sending', base: 'a'.repeat(64), ...more })
    const events = [log(1, 'tester'), log(2, 'repeat98'), sync(3, 'sync_started'), sync(4, 'kept'), sync(5, 'sync_started'), sync(6, 'sync_failed', { error: 'transport' })]
    const text = summary({ events, counts: [] }, { versions: new Map([['aaaaaaaa', '0.8'], ['bbbbbbbb', '0.8.1']]) })
    expect(text.split('Stability per base')[1].split('\n').slice(1, 3)).toEqual([
      '  0.8: units 1, starts 2, 1.0 h logged (0.5 playing); stalls 1, crashes 0, freezes until a restart 0 (0 playing); syncs kept 1 of 2, link lost 1',
      '  0.8.1: units 1, starts 1, 0.0 h logged (0.0 playing); stalls 0, crashes 0, freezes until a restart 1 (1 playing); syncs kept 0 of 0, link lost 0'])
  })
  it('calls a stall after a stopped PROJ … RIGHT YES walk at 95 %+ with nothing installed likely an OS upgrade or USB disk mode', () => {
    const at = (seq, boot, kind, a = 0, more = {}) => ({ seq, boot, second: 0, kind, a, cpu: 0, dsp1to4: 0, dsp5to8: 0, machines: Array(24).fill(0),
      fx: Array(16).fill(0), keys: Array(16).fill(255), screen: 0, tempo24: 0, playing: false, ...more })
    const walk = [...Array(12).fill(255), 0x1c, 0x20, 0x21, 0x31]
    const run = (set, hot) => unitLines([at(1, 1, 'start'), at(2, 1, 'base', 0xcd39c494), at(3, 1, 'set', set), at(4, 1, 'hot', 2, { cpu: 1000, keys: walk, ...hot }),
      at(5, 2, 'start'), at(6, 2, 'base', 0xcd39c494), at(7, 2, 'stall', 1)]).at(-1)
    expect(run(0)).toBe('  unit: #7 start 2 +0m0s stall reason 1 (likely an OS upgrade or USB disk mode, beta finding 72: the session before ended stopped at 95 %+ CPU after PROJ … RIGHT YES, no module installed)')
    expect(run(0, { keys: [...Array(14).fill(0x20), 0x21, 0x31] })).toContain('likely') // PROJ has left the 16 keys the unit keeps
    // FUNC PROJ NO PROJ DOWN RIGHT DOWN UP YES: the DOWN and UP between RIGHT and YES cancel, the cursor ends on the same row.
    expect(run(0, { keys: [...Array(7).fill(255), 0x2d, 0x1c, 0x32, 0x1c, 0x20, 0x21, 0x20, 0x33, 0x31] })).toContain('likely')
    for (const [set, hot] of [[1], [0, { playing: true }], [0, { cpu: 940 }], [0, { keys: [...Array(14).fill(255), 0x21, 0x31] }],
      [0, { keys: [...Array(9).fill(255), 0x1c, 0x20, 0x21, 0x20, 0x20, 0x33, 0x31] }], // one row down: maybe another item
      [0, { keys: [...Array(11).fill(255), 0x1c, 0x21, 0x32, 0x31] }]]) expect(run(set, hot)).toBe('  unit: #7 start 2 +0m0s stall reason 1')
  })
})

describe('device diagnostics', () => {
  const record = (n, data) => entry(n, 'private-name', data)
  const build = (buildKind, error = 'build') => ({ event: 'build_failed', buildKind, error })
  const log = (machine, kind, peak) => ({ event: 'device_log', machine, log: {
    loads: [{ seq: 1, cpu: [200, peak], tickGap: 150 }],
    incidents: [{ seq: 2, kind, a: 12, keys: [], playing: true, boot: 1 }],
  } })
  const events = [
    record(1, { event: 'sync_failed', error: 'device', refusal: 3 }),
    record(2, build('elekloader')), record(3, build('elekloader-digitakt')), record(4, build('octatrack-base')),
    record(5, build('elekloader-digitakt-ii')), record(6, build('elekloader-analog-rytm-mkii')),
    record(7, build('elekloader-digitakt-ii', 'selection')),
    record(8, { event: 'dt2_status', machine: 'digitakt-ii', dt2: { signal: 'missing' } }),
    record(9, log('model-cycles', 'hot', 910)), record(10, log('analog-rytm-mkii', 'freeze', 620)),
    record(11, log('analog-rytm-mkii', 'freeze', 620)), record(12, log('digitakt-ii', 'freeze', 0)),
    record(13, log(undefined, 'stall', 730)), record(14, { event: 'browser_error', area: 'forum' }),
  ]
  const read = machine => machineSummary({ events, steps: [{ event: 'dt2_base_guide_step', detail: 'send-failed', count: 2 }] }, machine)

  it('keeps USB and legacy device logs on Octatrack and excludes generic failures and other builds', () => {
    const text = read('octatrack')
    expect(text).toContain('3 reports')
    expect(text).toContain('sync_failed device refusal 3')
    expect(text).toContain('log stall × 1')
    expect(text).toContain('octatrack-base')
    expect(text).not.toMatch(/elekloader|private-name|browser_error|Setup steps|dt2|freeze/)
  })

  it('distinguishes live Digitakt II signals, setup counts and logged UI gaps', () => {
    const text = read('digitakt-ii')
    expect(text).toContain('dt2_status missing × 1')
    expect(text).toContain('Setup steps · send-failed 2')
    expect(text).toContain('longest UI tick gap 100 ms')
    expect(text).toContain('build_failed elekloader-digitakt-ii build × 1')
    expect(text).not.toMatch(/CPU peak|private-name|crash|selection|sync_failed/)
  })

  it('counts an uploaded Rytm incident once, separately from the same member’s Cycles', () => {
    const rytm = read('analog-rytm-mkii'), cycles = read('model-cycles')
    expect(rytm).toContain('log freeze × 1 · latest upload ' + events[10].createdAt)
    expect(rytm).toContain('CPU peak 62.0%')
    expect(rytm).toContain('elekloader-analog-rytm-mkii')
    expect(rytm).not.toMatch(/private-name|log hot|Setup steps/)
    expect(cycles).toContain('1 report ·')
    expect(cycles).toContain('log hot × 1')
    expect(cycles).toContain('CPU peak 91.0%')
    expect(cycles).not.toMatch(/private-name|freeze|elekloader|playing|Setup steps/)
  })

  it('reports missing coverage and refuses a typo instead of showing the full pull', () => {
    expect(machineSummary({ events: [] }, 'model-cycles')).toContain('0 reports')
    expect(() => read('digitakt')).toThrow('Choose --machine')
  })
})
