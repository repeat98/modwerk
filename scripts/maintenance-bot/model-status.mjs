// SPDX-License-Identifier: Elastic-2.0
// Copyright (c) 2026 Jannik Aßfalg (repeat98)
// Prints how the maintenance bot's model run ended, without any of its text: the job log is public
// (docs/MAINTENANCE_BOT.md). Adds the run's schema-checked proposals to the file given second, each action marked
// with the lane given third, and exits non-zero when the run did not finish cleanly or returned none.
// A run that read nothing failed in the CLI or at the API before the model saw any input, so its error is printed
// with the fix: a refused token, a usage limit, a refused model or a CLI too old.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'

const CAUSES = [
  [/usage limit|rate limit|limit reached|quota|credit balance|overloaded|\b429\b|\b529\b/i, 'the Claude account hit a usage limit; the bot runs again once it resets'],
  [/oauth|api key|authenticat|unauthori[sz]ed|\/login|setup-token|token (has )?expired|revoked|\b401\b|\b403\b/i, 'the Claude token was refused; run `claude setup-token`, then `gh secret set CLAUDE_CODE_OAUTH_TOKEN`'],
  [/model|not_found_error|\b404\b/i, 'the model was refused; check the variables MAINTENANCE_BOT_MODEL and MAINTENANCE_BOT_HARD_MODEL'],
  [/update|upgrade|version/i, 'the Claude CLI is too old; raise @anthropic-ai/claude-code in maintenance-bot.yml'],
]

/** Why a run failed before the model read anything, from the CLI's own error, which holds none of the bot's input. */
export function failureCause(text) {
  const said = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
  return { said, cause: CAUSES.find(([pattern]) => pattern.test(said))?.[1] ?? 'the Claude CLI stopped before the model read anything' }
}

export function modelStatus(raw) {
  let run
  try { run = JSON.parse(raw) } catch { return { line: 'The model printed no result (' + raw.length + ' bytes, not shown).', ok: false } }
  const usage = run.usage ?? {}, n = value => Number(value ?? 0).toLocaleString('en')
  const line = 'Model run: ' + (run.subtype ?? 'unknown') + (run.is_error ? ' (error)' : '') + ', ' + n(run.num_turns) + ' turns, ' + Math.round(Number(run.duration_ms ?? 0) / 1000) + ' s; tokens: '
    + n(usage.input_tokens) + ' in, ' + n(usage.cache_read_input_tokens) + ' cache read, ' + n(usage.cache_creation_input_tokens) + ' cache write, ' + n(usage.output_tokens) + ' out.'
  const proposals = run.structured_output, returned = proposals !== null && typeof proposals === 'object'
  const tokens = Number(usage.input_tokens ?? 0) + Number(usage.cache_read_input_tokens ?? 0) + Number(usage.cache_creation_input_tokens ?? 0)
  const ok = run.subtype === 'success' && !run.is_error && returned
  const failed = !ok && tokens === 0 && Number(usage.output_tokens ?? 0) === 0 ? failureCause(run.result) : null
  return { line: line + (returned ? '' : ' No proposals returned.') + (failed ? ' Before the model read anything' + (failed.said ? ', the CLI said: ' + failed.said : '') + '. Cause: ' + failed.cause + '.' : ''), ok, proposals, cost: { tokens, out: Number(usage.output_tokens ?? 0) }, ...(failed ? { cause: failed.cause } : {}) }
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
  const { line, ok, proposals, cost, cause } = modelStatus(raw), lane = process.argv[4] ?? ''
  console.log((lane ? lane + ' lane. ' : '') + line)
  // The owner's urgent to-do names the cause (act.mjs), so a red bot says what to fix.
  if (cause && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'cause=' + cause + '\n')
  if (ok) writeFileSync(process.argv[3], JSON.stringify(addLane(readJson(process.argv[3]), proposals, lane, cost)))
  else process.exitCode = 1
}
