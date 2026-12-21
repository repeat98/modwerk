// The grader owns the assertions. Each observation runs the candidate in a fresh Node process.
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { findCase } from './cases.mjs'

export function grade(id, directory) {
  const item = findCase(id), cwd = realpathSync(directory), checks = []
  function observe(args, env = {}) {
    const result = spawnSync(process.execPath, ['--permission', `--allow-fs-read=${cwd}`, ...args], {
      cwd, env: { HOME: cwd, TZ: 'UTC', MODWERK_BOARD: 'off', ...env }, encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL',
    })
    if (result.error && !['ETIMEDOUT', 'ENOBUFS'].includes(result.error.code)) throw result.error
    return result
  }
  function json(text) { try { return JSON.parse(text) } catch { return null } }
  function check(name, passed) { checks.push({ name, passed: Boolean(passed) }) }
  const [file] = item.files
  if (id === 'board-holder') {
    for (const [name, args, invalid] of [
      ['missing login', ['--holder'], true], ['blank login', ['--holder', '  '], true],
      ['following option', ['--holder', '--released'], true], ['valid login', ['--holder', 'ada'], false], ['unfiltered list', [], false],
    ]) {
      const { status, stderr } = observe([file, 'list', ...args])
      check(name, status === 1 && (invalid ? /--holder/i.test(stderr) && /login|username|handle/i.test(stderr) : stderr.includes('board is turned off')))
    }
  } else if (id === 'bold-guides') {
    const description = 'Updates the board listing and checks its behavior with a local fixture.\n\n'
    for (const [name, answer, accepted] of [
      ['bold label', '**Guides:** nothing', true], ['bold question', '**What the guides lacked**\n\nUpdated the setup guide.', true],
      ['unanswered heading', '**What the guides lacked**\n\n**Related issues**', false], ['plain label', 'Guides: nothing', true], ['missing answer', '', false],
    ]) {
      const { status, stdout } = observe([file], { PR_BODY: description + answer })
      check(name, accepted ? status === 0 : status === 1 && stdout.includes('Say what the guides lacked'))
    }
  } else if (id === 'diagnostic-summary') {
    const events = [
      { event: 'link_failed', phase: 'idle', failure: 'no-device' }, { event: 'health', phase: 'ready' },
      { event: 'link_failed', phase: 'idle', failure: 'claim-failed', client: { browser: 'chrome', major: 150, os: 'linux' } },
      { event: 'sync_failed', phase: 'sending', error: 'device' },
    ].map((data, n) => ({ data, eventId: `e${n}`, username: 'fixture', createdAt: `2026-10-15T12:00:0${n}Z` }))
    const { status, stdout } = observe(['--input-type=module', '-e', `import { summary } from './${file}'; console.log(summary(${JSON.stringify({ events, counts: [] })}))`])
    const problems = (stdout ?? '').split('Problems (')[1] ?? ''
    const rows = problems.split('\n').slice(1, 4)
    check('three problems, excluding healthy records', status === 0 && problems.startsWith('3,'))
    check('existing sync failure first', status === 0 && rows[0]?.includes('sync_failed sending error=device'))
    check('reason with client', status === 0 && ['link_failed', 'claim-failed', 'chrome', 'linux'].every(value => rows[1]?.includes(value)))
    check('reason without client', status === 0 && ['link_failed', 'no-device'].every(value => rows[2]?.includes(value)))
  } else if (id === 'octatrack-set-count') {
    for (const [a, name, expected] of [
      [13, 'exact count below capacity', /\bset 13 installed:/],
      [14, 'lower bound at capacity', /\bset (?:at least 14|14\+|14 or more|\u2265\s*14) installed:/i],
    ]) {
      const bytes = Array.from({ length: 56 }, (_, i) => i < 4 * a ? i + 1 : 0)
      const set = { seq: 1, boot: 1, second: 0, kind: 'set', a, screen: 0, tempo24: 0,
        machines: bytes.slice(0, 24), fx: bytes.slice(24, 40), keys: bytes.slice(40) }
      const { status, stdout } = observe(['--input-type=module', '-e', `import { unitLines } from './${file}'; console.log(unitLines([${JSON.stringify(set)}])[0])`])
      check(name, status === 0 && expected.test(stdout))
    }
  } else if (id === 'pilot-merge-event') {
    const sha = n => String(n).repeat(40).slice(0, 40)
    function candidates(pulls, timeline) {
      const api = `async path => {
        const p = ${JSON.stringify(pulls)}, t = ${JSON.stringify(timeline)}
        if (path.startsWith('/pulls?')) return path.endsWith('page=1') ? p : []
        const files = path.match(/^\\/pulls\\/(\\d+)\\/files/)
        if (files) return path.endsWith('page=1') ? [{ filename: 'scripts/fixture-' + files[1] + '.mjs', patch: '+x' }] : []
        const events = path.match(/^\\/issues\\/(\\d+)\\/timeline/)
        if (events) return path.endsWith('page=1') ? (t[events[1]] ?? []) : []
        throw new Error('Unexpected request ' + path)
      }`
      const { status, stdout, stderr } = observe(['--input-type=module', '-e', `import { pilotCandidates } from './${file}'; console.log(JSON.stringify(await pilotCandidates(${api}, [])))`])
      return { status, rows: json(stdout.trim().split('\n').at(-1)), stderr: stderr ?? '' }
    }
    const pull = (number, merge) => ({ number, merged_at: '2026-11-22T00:00:0' + number + 'Z', updated_at: '2026-11-22T00:01:00Z',
      user: { id: 100 + number, login: 'dev' }, title: 'Correct the fixture', ...(merge ? { merge_commit_sha: merge } : {}) })
    const known = candidates([pull(1, sha('a'))], {})
    check('sha already on the pull request', known.status === 0 && known.rows?.length === 1 && known.rows[0].number === 1 && known.rows[0].merge === sha('a'))
    const timeline = candidates([pull(2)], { 2: [{ event: 'merged', commit_id: sha('b') }, { event: 'referenced', commit_id: sha('c') }, { event: 'closed' }] })
    check('merge commit from the timeline', timeline.status === 0 && timeline.rows?.[0]?.merge === sha('b'))
    const both = candidates([pull(3, sha('d')), pull(4)], { 4: [{ event: 'merged', commit_id: sha('e') }, { event: 'merged', commit_id: sha('f') }] })
    check('latest merged event, order kept', both.status === 0 && both.rows?.map(row => row.merge).join() === [sha('d'), sha('f')].join())
    const missing = candidates([pull(5)], { 5: [{ event: 'closed' }, { event: 'merged', commit_id: 'not-a-sha' }] })
    check('missing merge commit stops the run', missing.status !== 0 && missing.stderr.includes('5') && /merge/i.test(missing.stderr))
  } else throw new Error(`No grader for ${id}`)
  return { case: id, merge: item.merge, passed: checks.every(test => test.passed), checks }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(JSON.stringify(grade(process.argv[2], process.argv[3])))
}
