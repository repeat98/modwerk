import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listedModuleTests, moduleTestFiles, passedTestsLine, runModuleTests, stateSeedsLine } from './module-tests.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))

describe('module host tests', () => {
  it('finds test_*.py at any depth in a module folder, and nothing else', () => {
    const dir = mkdtempSync(join(tmpdir(), 'modwerk-module-tests.'))
    try {
      mkdirSync(join(dir, 'm/deeper/__pycache__'), { recursive: true })
      for (const file of ['m/test_a.py', 'm/deeper/test_b.py', 'm/emulator_test.py', 'm/deeper/__pycache__/test_c.py', 'm/test_notes.md']) writeFileSync(join(dir, file), '')
      expect(moduleTestFiles(dir, 'm')).toEqual(['m/deeper/test_b.py', 'm/test_a.py'])
      expect(moduleTestFiles(dir, 'missing')).toEqual([])
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('lists the listed modules\' host tests for sdk:check, never a draft\'s or an emulator script', () => {
    const files = listedModuleTests(root)
    expect(files).toContain('sdk/octatrack/modules/pattern-sample-locks/test_native_commit.py')
    expect(files.some(file => file.startsWith('sdk/drafts/') || file.startsWith('sdk/octabam/'))).toBe(false)
    expect(files.some(file => file.endsWith('emulator_test.py'))).toBe(false)
  })

  it('runs each as a script and names the error of one that fails', () => {
    const dir = mkdtempSync(join(tmpdir(), 'modwerk-module-tests.'))
    try {
      writeFileSync(join(dir, 'test_pass.py'), 'import unittest\nclass T(unittest.TestCase):\n    def test_x(self): pass\nif __name__ == "__main__": unittest.main()\n')
      writeFileSync(join(dir, 'test_fail.py'), 'import unittest\nclass T(unittest.TestCase):\n    def test_x(self): self.assertEqual(1, 2)\nif __name__ == "__main__": unittest.main()\n')
      const [pass, fail] = runModuleTests(dir, ['test_pass.py', 'test_fail.py'])
      expect(pass).toEqual({ file: 'test_pass.py', ok: true, detail: '', skips: [] })
      expect(fail.ok).toBe(false)
      expect(fail.detail).toBe('AssertionError: 1 != 2')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('says whether a DSP module\'s gates render with the state from two seeds, never as a failure', () => {
    expect(stateSeedsLine([['verify.py', 'gate.two_seeds("x", asm, [inst])']])).toEqual({ state: 'ok', detail: 'verify.py renders with the state filled from two seeds' })
    expect(stateSeedsLine([['verify.py', 'gate = G.Gates("m", two_seeds_waiver="init clears all 32 words")']])).toEqual({ state: 'info', detail: 'two-seed state check waived: init clears all 32 words' })
    expect(stateSeedsLine([['verify.py', 'gate.same(...)']]).state).toBe('info')
  })

  it('counts skips and their reasons, and a skip for anything but a toolchain is not a plain pass', () => {
    const dir = mkdtempSync(join(tmpdir(), 'modwerk-module-tests.'))
    try {
      writeFileSync(join(dir, 'test_skip.py'), 'import unittest\nclass T(unittest.TestCase):\n    def test_a(self): pass\n    @unittest.skip("needs the stock firmware")\n    def test_b(self): pass\nif __name__ == "__main__": unittest.main()\n')
      const [run] = runModuleTests(dir, ['test_skip.py'])
      expect(run.skips).toEqual(['needs the stock firmware'])
      expect(passedTestsLine([run])).toEqual({ state: 'info', detail: '1 test_*.py file pass, 1 test skipped: needs the stock firmware' })
    } finally { rmSync(dir, { recursive: true, force: true }) }
    expect(passedTestsLine([{ skips: [] }, { skips: [] }])).toEqual({ state: 'ok', detail: '2 test_*.py files pass, none skipped' })
    expect(passedTestsLine([{ skips: ['no ColdFire compiler', 'no ColdFire compiler'] }]).state).toBe('ok')
  })
})
