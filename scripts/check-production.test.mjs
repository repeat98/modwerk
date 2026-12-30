import { execFileSync } from 'node:child_process'
import { expect, it } from 'vitest'

it('keeps Vite’s sleeve inspection from setting the mode for the check’s later steps', () => {
  // Start like npm run check, outside Vitest’s own Vite runner and NODE_ENV=test.
  const result = execFileSync(process.execPath, ['--input-type=module', '-e', `
    import { changedSleeves } from './scripts/check-entry.mjs'
    delete process.env.NODE_ENV
    const count = await changedSleeves(process.cwd())
    if (!Number.isInteger(count)) throw new Error('Sleeve inspection did not run')
    console.log(JSON.stringify({ value: process.env.NODE_ENV }))
  `], { encoding: 'utf8' })
  expect(JSON.parse(result.trim().split('\n').at(-1))).toEqual({})
})
