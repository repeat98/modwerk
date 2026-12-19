import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findTranscript } from './agent-session.mjs'

const active = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const now = new Date()
const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
let home
async function rollout(id, day, recorded = id) {
  const folder = join(home, 'sessions', ...day.split('-'))
  await mkdir(folder, { recursive: true })
  const file = join(folder, 'rollout-' + day + 'T09-00-00-' + id + '.jsonl')
  await writeFile(file, JSON.stringify({ type: 'session_meta', payload: { id: recorded, cwd: process.cwd() } }) + '\n')
  return file
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'modwerk-thread-'))
  vi.stubEnv('CODEX_HOME', home)
  vi.stubEnv('CODEX_THREAD_ID', active)
  vi.stubEnv('CLAUDE_CODE_SESSION_ID', undefined)
  vi.stubEnv('CLAUDE_CONFIG_DIR', home)
  vi.stubEnv('CURSOR_HOME', home)
  vi.stubEnv('ANTIGRAVITY_HOME', home)
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(home, { recursive: true, force: true })
})

it('uses the running thread even if another chat in this checkout wrote last', async () => {
  const file = await rollout(active, '2024-12-01')
  await utimes(file, 1, 1)
  await rollout(other, today)
  expect(await findTranscript()).toEqual({ agent: 'codex', file })
})

it('does not silently switch chats if the active transcript is missing or has the wrong header', async () => {
  await rollout(other, today)
  await expect(findTranscript({ agent: 'codex' })).rejects.toThrow(/--file/)
  await rollout(active, '2024-12-02', other)
  await expect(findTranscript()).rejects.toThrow(/--file/)
})

it('keeps an explicit transcript selection and checkout discovery without a thread id', async () => {
  const file = await rollout(other, today)
  expect(await findTranscript({ file })).toEqual({ agent: 'codex', file })
  vi.stubEnv('CODEX_THREAD_ID', undefined)
  expect(await findTranscript({ agent: 'codex' })).toEqual({ agent: 'codex', file })
})
