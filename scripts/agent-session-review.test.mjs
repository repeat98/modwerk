import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { formatProcesses, formatReview, heavyProcesses, readCalls, readShared, reviewSession } from './agent-session-review.mjs'
import { main } from './agent-session.mjs'

const at = seconds => new Date(Date.UTC(2026, 10, 20, 9, 0, seconds)).toISOString()
const claude = rows => rows.map(row => JSON.stringify(row))
const use = (id, name, input, seconds, extra = {}) => ({ type: 'assistant', timestamp: at(seconds), message: { content: [{ type: 'tool_use', id, name, input }] }, ...extra })
const result = (id, seconds, failed = false) => ({ type: 'user', timestamp: at(seconds), message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'secret output', is_error: failed }] } })
const prompt = (text, seconds, extra = {}) => ({ type: 'user', timestamp: at(seconds), message: { content: text }, ...extra })

describe('session review', () => {
  it('times each Claude Code tool call from its request to its result', () => {
    const read = readCalls(claude([
      prompt('Fix the check', 0),
      use('a', 'Bash', { command: 'npm run check', description: 'Run the check' }, 10),
      result('a', 250, true),
      use('b', 'Read', { file_path: 'docs/SDK.md' }, 260),
      result('b', 261),
      prompt('injected', 262, { isMeta: true }),
      use('c', 'Bash', { command: 'sleep 9' }, 270, { isSidechain: true }),
      use('d', 'Bash', { command: 'never returns' }, 300),
    ]))
    expect(read.prompts).toBe(1)
    expect(read.minutes).toBe(5)
    expect(read.calls.map(call => [call.tool, call.seconds, call.failed])).toEqual([['Bash', 240, true], ['Read', 1, false], ['Bash', null, false]])
    expect(read.calls[0].label).toBe('Bash: Run the check · npm run check')
  })

  it('keeps the wait for the developer out of the tool time and finds what was repeated', () => {
    const rows = [use('q', 'AskUserQuestion', {}, 0), result('q', 600)]
    for (let index = 0; index < 3; index++) rows.push(use('r' + index, 'Bash', { command: 'npm run pr:ready' }, 700 + index * 100), result('r' + index, 760 + index * 100, index === 0))
    const review = reviewSession(readCalls(claude(rows)))
    expect(review).toMatchObject({ calls: 3, seconds: 180, questions: 1, questionSeconds: 600 })
    expect(review.byTool).toEqual([{ tool: 'Bash', calls: 3, seconds: 180, failed: 1 }])
    expect(review.repeated).toEqual([{ label: 'Bash: npm run pr:ready', times: 3 }])
    const text = formatReview(review).join('\n')
    expect(text).toContain('Tools: 3 calls, 3.0 min of wall time, 1 failed.')
    expect(text).toContain('Questions to the developer: 1, 10.0 min until answered')
    expect(text).toContain('3×  Bash: npm run pr:ready')
    expect(text).not.toContain('secret output')
  })

  it('reads a Codex rollout', () => {
    const row = (seconds, payload) => JSON.stringify({ type: 'response_item', timestamp: at(seconds), payload })
    const read = readCalls([
      JSON.stringify({ type: 'session_meta', timestamp: at(0), payload: { cwd: '/work' } }),
      row(1, { type: 'message', role: 'user', content: [{ text: '<environment_context>…' }] }),
      row(2, { type: 'message', role: 'user', content: [{ text: 'Build the module' }] }),
      row(5, { type: 'function_call', name: 'shell', call_id: 'x', arguments: JSON.stringify({ command: ['make', 'all'] }) }),
      row(65, { type: 'function_call_output', call_id: 'x', output: '{"metadata":{"exit_code":2}}' }),
    ], 'codex')
    expect(read.prompts).toBe(1)
    expect(read.calls).toEqual([{ tool: 'shell', label: 'shell: make all', start: Date.parse(at(5)), seconds: 60, failed: true }])
  })

  it('names Codex code-mode calls and keeps their approval waits out of tool time', () => {
    const row = (seconds, payload) => JSON.stringify({ type: 'response_item', timestamp: at(seconds), payload })
    const exec = cmd => `const r = await tools.exec_command({cmd:${JSON.stringify(cmd)},workdir:"/work",sandbox_permissions:"require_escalated"});`
    const read = readCalls([
      row(0, { type: 'custom_tool_call', name: 'exec', call_id: 'a', input: exec('npm run device -- status') }),
      row(600, { type: 'custom_tool_call_output', call_id: 'a', output: 'ok' }),
      row(601, { type: 'custom_tool_call', name: 'exec', call_id: 'b', input: 'const r = await tools.exec_command({cmd:"rg -n \\"seq\\" docs"});' }),
      row(631, { type: 'custom_tool_call_output', call_id: 'b', output: 'ok' }),
      row(632, { type: 'custom_tool_call', name: 'exec', call_id: 'c', input: 'const r = await tools.write_stdin({session_id:1,chars:""});' }),
      row(633, { type: 'custom_tool_call_output', call_id: 'c', output: 'ok' }),
    ], 'codex')
    expect(read.calls.map(call => call.label)).toEqual(['exec: npm run device -- status', 'exec: rg -n "seq" docs', 'exec: write_stdin'])
    const review = reviewSession(read)
    expect([review.calls, review.seconds, review.approvals, review.approvalSeconds]).toEqual([3, 31, 1, 600])
    expect(review.slowest.map(call => call.label)).toEqual(['exec: rg -n "seq" docs', 'exec: write_stdin'])
    expect(formatReview(review)[2]).toBe('Calls the developer had to allow: 1, 10.0 min until allowed and run (not counted as tool time).')
  })

  it('reads a Cursor agent-transcripts jsonl', () => {
    const cursor = row => JSON.stringify(row)
    const read = readCalls([
      cursor({ role: 'user', message: { content: [{ type: 'text', text: '<timestamp>Sat, 28 Nov 2026 09:00:00 GMT</timestamp>\n<user_query>\nRun checks\n</user_query>' }] } }),
      cursor({ role: 'assistant', message: { content: [
        { type: 'tool_use', name: 'Shell', input: { command: 'npm run pr:ready', description: 'Run pr:ready' } },
        { type: 'tool_use', name: 'Shell', input: { command: 'npm run pr:ready', description: 'Run pr:ready' } },
        { type: 'tool_use', name: 'Shell', input: { command: 'npm run pr:ready', description: 'Run pr:ready' } },
      ] } }),
      cursor({ role: 'user', message: { content: [{ type: 'text', text: '<timestamp>Sat, 28 Nov 2026 09:10:00 GMT</timestamp>\n<user_query>\nci failed???\n</user_query>' }] } }),
    ], 'cursor')
    expect(read.prompts).toBe(2)
    expect(read.calls.length).toBe(3)
    expect(read.calls.every(call => call.seconds === 200)).toBe(true)
    expect(reviewSession(read).repeated).toEqual([{ label: 'Bash: Run pr:ready · npm run pr:ready', times: 3 }])
  })

  it('CAPs/reads Antigravity CLI transcripts with Completed At wall times and failures', () => {
    const ag = row => JSON.stringify(row)
    const read = readCalls([
      ag({ step_index: 0, type: 'USER_INPUT', created_at: '2026-12-06T01:19:49Z', content: '<USER_REQUEST>\nFix bug\n</USER_REQUEST>\n<ADDITIONAL_METADATA>ignored</ADDITIONAL_METADATA>' }),
      ag({ step_index: 1, type: 'USER_INPUT', created_at: '2026-12-06T01:19:50Z', content: '<CONTEXT_SUMMARY>\nresumed\n</CONTEXT_SUMMARY>' }),
      ag({ step_index: 2, type: 'PLANNER_RESPONSE', created_at: '2026-12-06T01:19:55Z', tool_calls: [{ name: 'run_command', args: { CommandLine: '"npm run check"', toolSummary: '"Check"' } }] }),
      ag({ step_index: 3, type: 'GENERIC', created_at: '2026-12-06T01:19:55Z', content: 'Created At: 2026-12-06T01:19:55Z\nCompleted At: 2026-12-06T01:20:07Z\nCommand exited with code 1.' }),
    ], 'antigravity')
    expect(read.prompts).toBe(1)
    expect(read.calls).toHaveLength(1)
    expect(read.calls[0]).toMatchObject({ tool: 'Bash', label: 'Bash: Check · npm run check', seconds: 12, failed: true })
  })

  it('caps Cursor tool timing when the developer is away for hours', () => {
    const cursor = row => JSON.stringify(row)
    const read = readCalls([
      cursor({ role: 'user', message: { content: [{ type: 'text', text: '<timestamp>Sat, 28 Nov 2026 09:00:00 GMT</timestamp>\n<user_query>\nRun checks\n</user_query>' }] } }),
      cursor({ role: 'assistant', message: { content: [{ type: 'tool_use', name: 'Shell', input: { command: 'npm run check' } }] } }),
      cursor({ role: 'user', message: { content: [{ type: 'text', text: '<timestamp>Sat, 28 Nov 2026 19:00:00 GMT</timestamp>\n<user_query>\ndone?\n</user_query>' }] } }),
    ], 'cursor')
    expect(read.calls[0].seconds).toBe(15 * 60)
  })

  it('finds what the developer corrected, interrupted and refused', () => {
    const refused = { type: 'user', timestamp: at(30), message: { content: [{ type: 'tool_result', tool_use_id: 'b', content: "The user doesn't want to proceed with this tool use.", is_error: true }] } }
    const review = reviewSession(readCalls(claude([
      prompt('Build the reverb page', 0),
      use('a', 'Bash', { command: 'npm run check' }, 5), result('a', 20),
      prompt([{ type: 'text', text: '[Request interrupted by user]' }], 21),
      prompt('No, the menu row, I said that already', 22),
      use('b', 'Bash', { command: 'git push --force' }, 25), refused,
      prompt('Warum dauert das so lange?', 40),
      prompt('Reply to this <pasted_content id="a1">it still doesn\'t work!</pasted_content>', 50),
    ])))
    expect(review).toMatchObject({ prompts: 4, interrupts: 1 })
    expect(review.denied.map(call => call.label)).toEqual(['Bash: git push --force'])
    expect(review.friction.map(said => said.text)).toEqual(['No, the menu row, I said that already', 'Warum dauert das so lange?'])
    const text = formatReview(review).join('\n')
    expect(text).toContain('stopped the agent 1 times and refused 1 tool calls')
    expect(text).toContain('> No, the menu row, I said that already')
    expect(text).not.toContain('Build the reverb page')
  })

  it('lists development processes that cost much processor time', () => {
    const rows = heavyProcesses([
      '  812  98.1  79:12.40    01:55:49 /Users/x/.vscode/extensions/ms-vscode.cpptools-1.35.6/bin/cpptools',
      '  901   2.0 1-02:00:00 2-00:00:00 /System/Library/WindowServer -daemon',
      '  77   60.0   0:03.00       00:05 node /work/modwerk/node_modules/.bin/vitest run',
      '  78    0.0   0:30.00    10:00 node scripts/agent-board.mjs',
      'garbage',
    ].join('\n'))
    expect(rows.map(row => [row.pid, row.seconds])).toEqual([[812, 4752.4], [77, 3]])
    expect(formatProcesses(rows).join('\n')).toContain('79.2 min   98.1 % now, up 01:55:49  pid 812')
  })

  // A session pulled from the site: made-up entries in its format, no tool output.
  const pulled = [
    { who: 'developer', text: 'Add a delay module', at: at(0) },
    { who: 'tool', text: 'Bash: Run the check · npm run check', at: at(10), failed: true },
    { who: 'tool', text: 'Read: docs/SDK.md', at: at(10) },
    { who: 'agent', text: 'The check failed on the manifest.', at: at(70) },
    { who: 'developer', text: '[Request interrupted by user]', at: at(100) },
    { who: 'developer', text: "No, that's not what I asked <pasted_content id=\"1\">a tester's log</pasted_content>", at: at(120) },
    { who: 'tool', text: 'TodoWrite', at: at(130) },
    { who: 'agent', text: 'Fixed.', at: at(190) },
    { who: 'tool', text: 'Bash: npm run pr:ready', at: at(240) },
  ]

  it('estimates the calls of a pulled shared session from its entry times', () => {
    const read = readShared(pulled)
    expect(read).toMatchObject({ prompts: 2, interrupts: 1, minutes: 4, estimated: true })
    expect(read.calls.map(call => [call.tool, call.seconds, call.failed])).toEqual([['Bash', 60, true], ['Read', 60, false], ['TodoWrite', 60, false], ['Bash', null, false]])
    expect(read.said[1].text).toBe("No, that's not what I asked [pasted]")
    const review = reviewSession(read)
    expect(review).toMatchObject({ calls: 4, seconds: 180 })
    expect(review.friction).toHaveLength(1)
    const text = formatReview(review).join('\n')
    expect(text).toContain('Call times are estimated from entry times')
    expect(text).not.toContain("a tester's log")
  })

  it('reviews a pulled file named with --file, without this computer\'s processes', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'pulled-')), file = join(folder, 'pulled.json')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      await writeFile(file, JSON.stringify({ id: 'made-up', agent: 'claude-code', session: { format: 1, entries: pulled } }, null, 2))
      expect(await main(['review', '--file', file])).toBe(0)
      const text = log.mock.calls.map(args => args.join(' ')).join('\n')
      expect(text).toContain('Tools: 4 calls, 3.0 min of wall time, 1 failed.')
      expect(text).toContain('Call times are estimated from entry times')
      expect(text).not.toContain('Processor time now')
    } finally { log.mockRestore(); await rm(folder, { recursive: true, force: true }) }
  })

  it('says so when a session ran no tools', () => {
    expect(formatReview(reviewSession(readCalls(claude([prompt('Hello', 0)]))))).toEqual(['Session: 0 min from first to last entry (time away included), 1 prompts from the developer.', 'Tools: 0 calls, 0.0 s of wall time, 0 failed.'])
  })
})
