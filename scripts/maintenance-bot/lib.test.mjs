import { describe, expect, it } from 'vitest'
import { checkSummary } from './lib.mjs'

const RULES = [{ type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'module-pr-ok' }, { context: 'describe' }] } }]
const run = (id, name, conclusion, started, status = 'completed') => ({ id, name, status, conclusion, started_at: '2026-12-08T10:' + started + ':00Z' })
const api = runs => async path => path === '/rules/branches/main' ? RULES : path === '/commits/abc/check-runs?per_page=100' ? { check_runs: runs } : expect.fail(path)
const summary = runs => checkSummary(api(runs), 'abc')

describe('checkSummary', () => {
  it('reads the newest run of each check, so a green rerun replaces a failed or superseded one', async () => {
    expect(await summary([run(1, 'module-pr-ok', 'failure', '00'), run(2, 'module-pr-ok', 'success', '05'), run(3, 'describe', 'success', '00')])).toBe('green')
    expect(await summary([run(1, 'module-pr-ok', 'cancelled', '00'), run(2, 'module-pr-ok', 'success', '05'), run(3, 'describe', 'success', '00')])).toBe('green')
  })

  it('is not green when the newest run of a check was cancelled or failed', async () => {
    expect(await summary([run(1, 'module-pr-ok', 'success', '00'), run(2, 'module-pr-ok', 'failure', '05'), run(3, 'describe', 'success', '00')])).toBe('red')
    expect(await summary([run(1, 'module-pr-ok', 'success', '00'), run(2, 'module-pr-ok', 'cancelled', '05'), run(3, 'describe', 'success', '00')])).toBe('red')
    expect(await summary([run(1, 'module-pr-ok', 'success', '00'), run(3, 'describe', 'success', '00'), run(4, 'module-contract', 'failure', '00')])).toBe('red')
  })

  it('waits for a newest run still going, and for a required check that has not reported', async () => {
    expect(await summary([run(1, 'module-pr-ok', 'failure', '00'), run(2, 'module-pr-ok', null, '05', 'in_progress'), run(3, 'describe', 'success', '00')])).toBe('pending')
    expect(await summary([run(1, 'module-pr-ok', 'success', '00')])).toBe('incomplete')
    expect(await summary([])).toBe('none')
  })
})
