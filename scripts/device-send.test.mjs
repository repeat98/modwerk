import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const python = process.platform === 'win32' ? 'python' : 'python3'
const source = fileURLToPath(new URL('./device-send.py', import.meta.url))
let root

afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }) })

describe('device-send.py', () => {
  // Windows os.execv joins its arguments unquoted: from a folder with a space ("C:\Users\Jo Doe") Node got a split path.
  it('hands its line to the unit queue intact from a path with a space, and ends with the queue\'s code', () => {
    root = mkdtempSync(join(tmpdir(), 'device send '))
    const scripts = join(root, 'with space', 'scripts')
    mkdirSync(scripts, { recursive: true })
    copyFileSync(source, join(scripts, 'device-send.py'))
    writeFileSync(join(scripts, 'unit-queue.mjs'), 'console.log(JSON.stringify(process.argv.slice(2))); process.exit(3)\n')
    const env = { ...process.env }
    delete env.MODWERK_UNIT_TURN
    delete env.MODWERK_UNIT
    const result = spawnSync(python, ['-B', join(scripts, 'device-send.py'), 'press PLAY', 'a "quoted" word'], { encoding: 'utf8', env })
    expect(result.stderr).toBe('')
    expect(result.status).toBe(3)
    const args = JSON.parse(result.stdout)
    expect(args.slice(0, 4)).toEqual(['run', '--unit', 'octatrack', '--note'])
    expect(args).toContain('press PLAY a "quoted" word')
    expect(args.slice(args.indexOf('--') + 2)).toEqual(['-B', join(scripts, 'device-send.py'), 'press PLAY', 'a "quoted" word'])
  })
})
