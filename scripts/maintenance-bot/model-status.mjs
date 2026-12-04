// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// Prints how the maintenance bot's model run ended, without any of its text: the job log is public
// (docs/MAINTENANCE_BOT.md). Adds the run's schema-checked proposals to the file given second, each action marked
// with the lane given third, and exits non-zero when the run did not finish cleanly or returned none.
import { readFileSync, writeFileSync } from 'node:fs'

// The kinds of error the CLI reports before the model reads anything, each with what the owner changes. The run's text
// never reaches the log; only the matching kind's fixed words do.
const CAUSES = [
  [/oauth|invalid api key|authenticat|unauthori[sz]ed|\b401\b|\/login|token (has )?expired|revoked/i, 'the credential was refused: renew the CLAUDE_CODE_OAUTH_TOKEN secret (claude setup-token)'],
  [/usage limit|rate.?limit|\b429\b|credit balance|quota|billing/i, 'a usage or rate limit: wait for it to reset, or raise it'],
  [/model|not.?found|\b404\b/i, 'the model name was not accepted: check MAINTENANCE_BOT_MODEL and MAINTENANCE_BOT_HARD_MODEL'],
  [/overloaded|\b5\d\d\b|timed? ?out|network|ECONN|ENOTFOUND/i, 'the API could not be reached or was overloaded: the next pass retries'],
]
/** A fixed description of why a run that read nothing failed, or '' when it read something or the error is unknown. */
export function failureCause(run) {
  const read = Number(run.usage?.input_tokens ?? 0) + Number(run.usage?.cache_read_input_tokens ?? 0) + Number(run.usage?.cache_creation_input_tokens ?? 0)
  if (!run.is_error || read > 0) return ''
  const text = typeof run.result === 'string' ? run.result : ''
  return ' It failed before reading anything: ' + (CAUSES.find(([pattern]) => pattern.test(text))?.[1] ?? 'the CLI gave an error this script does not know; run the same claude -p command with the secret locally to read it') + '.'
}

export function modelStatus(raw) {
  let run
  try { run = JSON.parse(raw) } catch { return { line: 'The model printed no result (' + raw.length + ' bytes, not shown).', ok: false } }
  const usage = run.usage ?? {}, n = value => Number(value ?? 0).toLocaleString('en')
  const line = 'Model run: ' + (run.subtype ?? 'unknown') + (run.is_error ? ' (error)' : '') + ', ' + n(run.num_turns) + ' turns, ' + Math.round(Number(run.duration_ms ?? 0) / 1000) + ' s; tokens: '
    + n(usage.input_tokens) + ' in, ' + n(usage.cache_read_input_tokens) + ' cache read, ' + n(usage.cache_creation_input_tokens) + ' cache write, ' + n(usage.output_tokens) + ' out.'
  const proposals = run.structured_output, returned = proposals !== null && typeof proposals === 'object'
  const tokens = Number(usage.input_tokens ?? 0) + Number(usage.cache_read_input_tokens ?? 0) + Number(usage.cache_creation_input_tokens ?? 0)
  return { line: line + (returned ? '' : ' No proposals returned.') + failureCause(run), ok: run.subtype === 'success' && !run.is_error && returned, proposals, cost: { tokens, out: Number(usage.output_tokens ?? 0) } }
}

/** Only the three lists are taken from the model's answer; the lane mark is what the executor trusts. `cost` is what the lane's run read and wrote. */
export function addLane(all, proposals, lane, cost) {
  const merged = { ...all, ...(cost && lane ? { usage: { ...all?.usage, [lane]: cost } } : {}) }
  for (const key of ['actions', 'todos', 'drop']) merged[key] = [...(Array.isArray(all?.[key]) ? all[key] : []), ...(Array.isArray(proposals[key]) ? proposals[key] : []).map(item => key === 'actions' && item && typeof item === 'object' ? { ...item, lane } : item)]
  return merged
}
const readJson = path => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return {} } }

if (import.meta.url === 'file://' + process.argv[1]) {
  let raw
  try { raw = readFileSync(process.argv[2], 'utf8') } catch { raw = '' }
  const { line, ok, proposals, cost } = modelStatus(raw), lane = process.argv[4] ?? ''
  console.log((lane ? lane + ' lane. ' : '') + line)
  if (ok) writeFileSync(process.argv[3], JSON.stringify(addLane(readJson(process.argv[3]), proposals, lane, cost)))
  else process.exitCode = 1
}
