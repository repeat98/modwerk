import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { expect, it } from 'vitest'

it.each(['--help', '-h'])('prints device help for %s without connecting to a bridge', flag => {
  const result = spawnSync(process.execPath, [
    join(import.meta.dirname, 'device.mjs'), flag, '--socket', join(import.meta.dirname, 'absent.sock'),
  ], { encoding: 'utf8' })
  expect(result.status).toBe(0)
  expect(result.stdout).toContain('serve [--share')
  expect(result.stdout).toContain('stats')
  expect(result.stderr).toBe('')
})

it('parses set -FILE,... without failing parseArgs on the leading dash while keeping set -h working', () => {
  const withDash = spawnSync(process.execPath, [
    join(import.meta.dirname, 'device.mjs'), 'set', '-/tmp/old.mwrm,new.mwrm', '--seconds', '0',
  ], { encoding: 'utf8' })
  expect(withDash.status).toBe(2)
  expect(withDash.stderr).toContain('Usage:')
  expect(withDash.stderr).not.toContain('ERR_PARSE_ARGS_UNKNOWN_OPTION')

  const help = spawnSync(process.execPath, [
    join(import.meta.dirname, 'device.mjs'), 'set', '-h',
  ], { encoding: 'utf8' })
  expect(help.status).toBe(0)
  expect(help.stdout).toContain('set FILE,-FILE')
})
