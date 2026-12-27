import { describe, expect, it } from 'vitest'
import { execFileSync, execSync, spawnSync } from 'node:child_process'
import { pythonCommand } from './python.mjs'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sleeveProblems, unbuiltUsbRow, unitNameProblem, waitsOnOctatrackRecord } from './module-doctor.mjs'
import { changedModules } from './changed-modules.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const moduleCheckTimeout = 30_000
const catalogCheckTimeout = 120_000
// A draft's doctor runs its own test_*.py, which scripts/module-tests.mjs gives 120 s (runModuleTests' default): give the run that much more.
const hostTestTimeout = 120_000
const doctor = (...args) => spawnSync(process.execPath, ['scripts/module-doctor.mjs', ...args], {
  cwd: root, encoding: 'utf8', timeout: args.includes('--all') ? catalogCheckTimeout : args.includes('--draft') ? moduleCheckTimeout + hostTestTimeout : moduleCheckTimeout,
})

// Owner requirement, 6 October 2026: every module always integrates with the existing workflows. This is that requirement, enforced.
describe('module doctor', () => {
  // Resonator 0.1.1, 19 December 2026: the Digitakt II has a Resonator too, and its line failed step 1 of the Octatrack's run.
  it('does not fail a same-named module of another machine for the Octatrack record its own run rewrites', () => {
    const stale = 'resonator.tests.qualification.moduleVersion: qualification must cover this module version'
    expect(waitsOnOctatrackRecord({ procedure: true, octatrack: true, rulesProblem: stale, id: 'resonator' })).toBe(true)
    expect(waitsOnOctatrackRecord({ procedure: false, octatrack: true, rulesProblem: stale, id: 'resonator' })).toBe(false)
    expect(waitsOnOctatrackRecord({ procedure: true, octatrack: false, rulesProblem: stale, id: 'resonator' })).toBe(false)
    expect(waitsOnOctatrackRecord({ procedure: true, octatrack: true, rulesProblem: 'resonator.access: OT UI captures must document this module version', id: 'resonator' })).toBe(false)
    expect(waitsOnOctatrackRecord({ procedure: true, octatrack: true, rulesProblem: '', id: 'resonator' })).toBe(false)
  })
  it('finds every catalog module and every Digitakt and Digitone module integrated with the existing workflows', () => {
    const result = doctor('--all')
    expect(result.error).toBeUndefined()
    expect(result.stdout + result.stderr).not.toContain('✗')
    expect(result.status).toBe(0)
    for (const id of ['miniverb', 'sidechain-compressor', 'analog-bassdrum', 'euclid', 'digistring', 'kitbank']) expect(result.stdout).toContain(id)
    // The re-test queue is a report at the end: it lists, it never turns the run red.
    expect(result.stdout).toContain('Due for a re-run on the unit (a report: it fails nothing)')
  }, catalogCheckTimeout + 5000)
  // A machine page's controls come from modwerk_page_control(), which picks stock's switch for two to five values; a page written
  // by hand before the helper existed is told, not refused.
  it('tells a module that writes its page descriptor by hand about the shared helper', () => {
    expect(doctor('analog-bassdrum').stdout).toMatch(/· page controls\s+control\.c writes its page descriptor by hand/)
  }, moduleCheckTimeout + 5000)
  // The draft's copy under sdk/octatrack/modules/ is visible to anything reading that folder while it runs, so npm run check defers
  // this test from its parallel stage (SDK suite, other test files, build) and runs it alone afterwards.
  it.skipIf(process.env.MODWERK_DEFER_DRAFT_DOCTOR === '1')('draft doctor (library): checks a draft where every gate looks and leaves no copy behind', () => {
    // Any draft with a manifest that is not also a listed module; the fast loop keeps unqualified work in sdk/drafts/.
    const draft = readdirSync(join(root, 'sdk/drafts')).find(name => existsSync(join(root, 'sdk/drafts', name, 'octamod.module.json')) && !existsSync(join(root, 'sdk/octatrack/modules', name)))
    expect(draft, 'a draft to check').toBeTruthy()
    const result = doctor('--draft', draft)
    expect(result.stdout).toContain(draft + ' (Octatrack)')
    expect(result.stdout).toContain('usb package')
    expect(result.stdout).not.toContain('Node.js v')
    // The gate compares the draft too, so a clash shows before the catalogue lists it.
    expect(result.stdout).toMatch(/[✓✗] cross-compatibility/)
    expect(result.stdout).not.toContain('once it is listed')
    expect(existsSync(join(root, 'sdk/octatrack/modules', draft))).toBe(false)
    expect(doctor('--draft', 'no-such-draft').status).toBe(2)
  }, moduleCheckTimeout + hostTestTimeout + 5000)
  // What npm run module:new writes is where every new author starts: it must pass the draft's experimental lines as it is, and
  // build where the toolchain is (the same tools module-dev.test.mjs looks for). Named so npm run check runs it alone, with the test above.
  it.skipIf(process.env.MODWERK_DEFER_DRAFT_DOCTOR === '1')('draft doctor (library): checks a draft where every gate looks: a fresh module:new draft of each kind', () => {
    const upstream = join(homedir(), '.cache/modwerk-upstream')
    // A Linux build of dsp_asm in the cache (made under WSL into the Windows home) cannot run on Windows.
    const asm = process.env.ELEKLOADER_DSP_ASM ?? join(upstream, 'octabam/vendor/dsp56300/build/source/dsp_host/dsp_asm')
    const tools = existsSync(join(upstream, 'elekloader/elekloader')) && existsSync(asm) && !(process.platform === 'win32' && readFileSync(asm).subarray(0, 4).toString('latin1') === '\x7fELF')
    // A ColdFire draft also needs m68k-elf binutils on PATH (scripts/module-dev-package.py).
    const onPath = tool => (process.env.PATH ?? '').split(delimiter).some(dir => dir && existsSync(join(dir, tool)))
    const binutils = ['as', 'ld', 'readelf', 'objcopy', 'nm'].every(tool => onPath('m68k-elf-' + tool))
    const out = mkdtempSync(join(tmpdir(), 'modwerk-fresh-draft.'))
    for (const kind of ['dsp', 'coldfire']) {
      const id = 'zz-fresh-' + kind + '-' + process.pid
      try {
        const made = spawnSync(process.execPath, ['scripts/scaffold-module.mjs', id, '--kind', kind, '--author', 'example-author'], { cwd: root, encoding: 'utf8', env: { ...process.env, MODWERK_BOARD: 'off' } })
        expect(made.status, made.stderr).toBe(0)
        // the version it will be listed under, so a test procedure run on the draft binds to it
        expect(JSON.parse(readFileSync(join(root, 'sdk/drafts', id, 'octamod.module.json'), 'utf8')).version).toBe('0.1.0-experimental')
        const result = doctor('--draft', id)
        expect(result.stdout).toContain('The experimental lines are green')
        expect(result.status, result.stdout).toBe(0)
        if (tools && (kind === 'dsp' || binutils)) {
          const built = spawnSync(process.execPath, ['scripts/module-dev.mjs', id, '--build-only', '--out', join(out, id + '.mwrm')], { cwd: root, encoding: 'utf8', timeout: 120_000 })
          expect(built.status, built.stdout + built.stderr).toBe(0)
        }
      } finally { rmSync(join(root, 'sdk/drafts', id), { recursive: true, force: true }) }
      expect(existsSync(join(root, 'sdk/octatrack/modules', id))).toBe(false)
    }
    rmSync(out, { recursive: true, force: true })
  }, 2 * moduleCheckTimeout + 2 * 120_000)
  // A draft may share its name with another machine's module (temp-save is on the Octatrack and the Rytm): only the draft is judged.
  it.skipIf(process.env.MODWERK_DEFER_DRAFT_DOCTOR === '1')('draft doctor (tooling): checks a draft named like another machine\'s module as the draft alone', () => {
    const listed = new Set(readdirSync(join(root, 'sdk/octatrack/modules')))
    const id = readdirSync(join(root, 'sdk/analog-rytm-mkii/modules')).find(name => /^[a-z0-9-]+$/.test(name) && existsSync(join(root, 'sdk/analog-rytm-mkii/modules', name, 'modwerk.module.json')) && !listed.has(name) && !existsSync(join(root, 'sdk/drafts', name)))
    expect(id, 'a Rytm module with no Octatrack module or draft of its name').toBeTruthy()
    try {
      const made = spawnSync(process.execPath, ['scripts/scaffold-module.mjs', id, '--kind', 'coldfire', '--author', 'example-author'], { cwd: root, encoding: 'utf8', env: { ...process.env, MODWERK_BOARD: 'off' } })
      expect(made.status, made.stderr).toBe(0)
      const result = doctor('--draft', id)
      // The Octatrack draft alone, and its unlisted record is still to do (○), never a failure of the Rytm module
      expect(result.stdout).toContain(id + ' (Octatrack)')
      expect(result.stdout).not.toContain(id + ' (analog-rytm-mkii)')
      expect(result.stdout).not.toMatch(/✗ module rules/)
    } finally { rmSync(join(root, 'sdk/drafts', id), { recursive: true, force: true }) }
    expect(existsSync(join(root, 'sdk/octatrack/modules', id))).toBe(false)
  }, moduleCheckTimeout + 60_000)
  // A port starts from upstream's files at the commit checked out, a reference model, its host test and gates on the shared harness
  // (sdk/octatrack/tools/dsp_gate.py). As written it must pass the experimental lines; its own host test fails until it is ported.
  it.skipIf(process.env.MODWERK_DEFER_DRAFT_DOCTOR === '1')('draft doctor (library): checks a draft where every gate looks: a module:new port of an Airwindows plugin', () => {
    const clone = mkdtempSync(join(tmpdir(), 'modwerk-airwindows.')), plugin = join(clone, 'plugins/LinuxVST/src/Fakeity')
    const git = (...args) => execFileSync('git', ['-C', clone, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { encoding: 'utf8' })
    mkdirSync(plugin, { recursive: true })
    writeFileSync(join(clone, 'LICENSE'), 'MIT License\n\nCopyright (c) 2018 Example Author\n')
    writeFileSync(join(plugin, 'FakeityProc.cpp'), 'void processReplacing() {}\n')
    git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'one')
    const revision = git('rev-parse', 'HEAD').trim()
    writeFileSync(join(plugin, 'FakeityProc.cpp'), 'an edit not committed\n')
    const id = 'zz-port-' + process.pid, draft = join(root, 'sdk/drafts', id)
    const scaffold = (...args) => spawnSync(process.execPath, ['scripts/scaffold-module.mjs', ...args, '--author', 'example-author'], { cwd: root, encoding: 'utf8', env: { ...process.env, MODWERK_BOARD: 'off' } })
    try {
      expect(scaffold(id, '--kind', 'coldfire', '--port', 'airwindows', '--upstream', plugin).stderr).toContain('--kind dsp --port airwindows')
      expect(scaffold(id, '--kind', 'dsp', '--port', 'airwindows', '--upstream', clone).stderr).toContain('name the plugin\'s folder')
      expect(existsSync(draft)).toBe(false)
      const made = scaffold(id, '--kind', 'dsp', '--port', 'airwindows', '--upstream', plugin)
      expect(made.status, made.stderr).toBe(0)
      // Upstream's bytes at HEAD, not the working tree, each recorded for sdk/imports/.
      expect(readFileSync(join(draft, 'upstream/FakeityProc.cpp'), 'utf8')).toBe('void processReplacing() {}\n')
      const record = JSON.parse(readFileSync(join(draft, 'import-record.json'), 'utf8'))
      expect(record.revision).toBe(revision)
      expect(record.files.map(file => file.path)).toEqual(['upstream/FakeityProc.cpp', 'upstream/LICENSE'])
      expect(readFileSync(join(draft, 'LICENSE'), 'utf8')).toContain('Example Author')
      const manifest = JSON.parse(readFileSync(join(draft, 'octamod.module.json'), 'utf8'))
      expect(manifest.source).toEqual({ repository: 'https://github.com/airwindows/airwindows', revision, path: 'plugins/LinuxVST/src/Fakeity' })
      for (const file of ['reference.py', 'test_reference.py', 'verify.py', 'perf.py', 'engine.asm']) expect(existsSync(join(draft, file)), file).toBe(true)
      expect(readFileSync(join(draft, 'verify.py'), 'utf8')).toContain('import dsp_gate as G')
      const host = spawnSync(pythonCommand(), ['-B', join(draft, 'test_reference.py')], { encoding: 'utf8' })
      expect(host.status).not.toBe(0)
      expect(host.stderr).toContain('set PORTED = True')
      const result = doctor('--draft', id)
      expect(result.stdout).toContain('The experimental lines are green')
      expect(result.status, result.stdout).toBe(0)
    } finally { rmSync(draft, { recursive: true, force: true }); rmSync(clone, { recursive: true, force: true }) }
    expect(existsSync(join(root, 'sdk/octatrack/modules', id))).toBe(false)
  }, moduleCheckTimeout + 30_000)
  // npm run lint's rules on the module's own scripts, before anything is measured or stamped on them.
  it.skipIf(process.env.MODWERK_DEFER_DRAFT_DOCTOR === '1')('draft doctor (tooling): lints a draft\'s own scripts', () => {
    const id = 'zz-lint-' + process.pid, draft = join(root, 'sdk/drafts', id)
    try {
      const made = spawnSync(process.execPath, ['scripts/scaffold-module.mjs', id, '--kind', 'coldfire', '--author', 'example-author'], { cwd: root, encoding: 'utf8', env: { ...process.env, MODWERK_BOARD: 'off' } })
      expect(made.status, made.stderr).toBe(0)
      writeFileSync(join(draft, 'tool.mjs'), "import process from 'node:process'\nprocess.stdout.write(String(1))\n")
      expect(doctor('--draft', id).stdout).toMatch(/✓ lint +1 script pass/)
      writeFileSync(join(draft, 'tool.mjs'), 'console.log(process.argv)\n')
      const result = doctor('--draft', id).stdout
      expect(result).toMatch(/✗ lint +2 errors, first: tool\.mjs:1 'console' is not defined/)
      expect(result).toContain('npx eslint sdk/drafts/' + id)
    } finally { rmSync(draft, { recursive: true, force: true }) }
    expect(existsSync(join(root, 'sdk/octatrack/modules', id))).toBe(false)
  }, 2 * moduleCheckTimeout)
  // Two tiers: a draft is judged on what trying and sharing it needs; what listing it needs reads as still to do until --release.
  it.skipIf(process.env.MODWERK_DEFER_DRAFT_DOCTOR === '1')('draft doctor (tooling): judges a draft as experimental, and as a release with --release', () => {
    const draft = readdirSync(join(root, 'sdk/drafts')).find(name => existsSync(join(root, 'sdk/drafts', name, 'octamod.module.json')) && !existsSync(join(root, 'sdk/octatrack/modules', name)))
    const experimental = doctor('--draft', draft).stdout
    const [now, later] = experimental.split('  Release: before it is listed')
    expect(now).toContain('Experimental: to try it on your unit and share it')
    expect(now).toMatch(/[✓✗] cross-compatibility/)
    expect(now).toContain('npm run module:dev -- ' + draft)
    expect(later).toMatch(/○ catalog entry/)
    expect(later).not.toMatch(/^ {2}✗ /m)
    const strict = doctor('--draft', draft, '--release')
    expect(strict.stdout).not.toContain('Experimental:')
    expect(strict.stdout).toMatch(/✗ catalog entry/)
    expect(strict.status).toBe(1)
    expect(existsSync(join(root, 'sdk/octatrack/modules', draft))).toBe(false)
    expect(doctor('miniverb', '--release').status).not.toBe(0)
  }, 2 * moduleCheckTimeout + 5000)
  it('names the failing integration point and the command that fixes it', () => {
    const result = doctor('no-such-module')
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('No module named no-such-module')
    // Every elemod machine's folder is searched, the Digitakt II's too (it was missing until 13 November 2026).
    for (const folder of ['sdk/digitakt/modules', 'sdk/digitakt-ii/modules', 'sdk/analog-four-mkii/modules']) expect(result.stderr).toContain(folder)
  }, moduleCheckTimeout + 5000)
  // Under "scope": "changed" (scripts/check-policy.json) the module rules judge only what a change reaches; the doctor adds the
  // modules it reports on. A worktree of this checkout, its edits copied, with that policy and a break in an Octatrack module, an
  // elemod module and a Zoom effect committed as the base; the change is a note in a draft. Each module is unchanged against the
  // base, and the doctor must still find its break, named alone and with --all.
  it('judges the module it names when the change does not touch it', () => {
    const tree = mkdtempSync(join(tmpdir(), 'modwerk-doctor-scope.'))
    const broken = { miniverb: 'sdk/octatrack/modules/miniverb', boomkick: 'sdk/digitakt/modules/boomkick', arrakis: 'sdk/zoom/modules/arrakis' }
    const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    const run = (...args) => spawnSync(process.execPath, ['scripts/module-doctor.mjs', ...args, '--base', 'HEAD'], { cwd: tree, encoding: 'utf8', timeout: args.includes('--all') ? catalogCheckTimeout : moduleCheckTimeout })
    try {
      git(root, 'worktree', 'add', '--quiet', '--detach', tree, 'HEAD')
      // What is about to be committed: staged and unstaged edits, deletions, both sides of a rename, and new files.
      const edited = [...git(root, 'diff', '-z', '--name-only', '--no-renames', 'HEAD').split('\0'), ...git(root, 'ls-files', '-z', '--others', '--exclude-standard').split('\0')]
      for (const path of edited.filter(Boolean)) {
        rmSync(join(tree, path), { force: true })
        if (existsSync(join(root, path))) { mkdirSync(dirname(join(tree, path)), { recursive: true }); cpSync(join(root, path), join(tree, path)) }
      }
      // A junction needs no special rights on Windows; elsewhere the type is ignored.
      symlinkSync(join(root, 'node_modules'), join(tree, 'node_modules'), 'junction')
      // Before the breaks: prepare judges every elemod module.
      execSync(JSON.parse(readFileSync(join(tree, 'package.json'), 'utf8')).scripts.prepare, { cwd: tree, stdio: 'ignore', env: { ...process.env, PATH: dirname(process.execPath) + delimiter + process.env.PATH } })
      const policy = JSON.parse(readFileSync(join(tree, 'scripts/check-policy.json'), 'utf8'))
      writeFileSync(join(tree, 'scripts/check-policy.json'), JSON.stringify({ ...policy, scope: 'changed' }, null, 2) + '\n')
      for (const folder of Object.values(broken)) rmSync(join(tree, folder, 'README.md'))
      git(tree, 'add', '-A')
      git(tree, 'commit', '--quiet', '-m', 'Base: changed scope, ' + Object.keys(broken).join(', ') + ' without their READMEs')
      const draft = readdirSync(join(tree, 'sdk/drafts')).find(name => existsSync(join(tree, 'sdk/drafts', name, 'octamod.module.json')) && !existsSync(join(tree, 'sdk/octatrack/modules', name)))
      writeFileSync(join(tree, 'sdk/drafts', draft, 'scope-note.md'), 'A change to another module.\n')
      // The gate would narrow this run: without the doctor's own modules it judges none of the listed ones.
      const changes = changedModules({ root: tree, base: 'HEAD', warn: () => {} })
      expect(changes.all, changes.reason).toBe(false)
      for (const id of Object.keys(broken)) expect(changes.modules.map(module => module.id)).not.toContain(id)
      for (const id of Object.keys(broken)) {
        const result = run(id)
        expect(result.stdout, id).toMatch(new RegExp('✗ module rules +npm run modules:check fails: .*' + id + '/README\\.md'))
        expect(result.status, id).toBe(1)
        // The fix line's command judges the module too, so it stays red until the module is fixed.
        if (id === 'miniverb') expect(result.stdout).toContain('fix what it names, then run npm run modules:check -- --base HEAD --also miniverb')
      }
      // With the Octatrack module whole again, --all must still judge the other machines' modules.
      git(tree, 'checkout', 'HEAD~1', '--', broken.miniverb + '/README.md')
      git(tree, 'commit', '--quiet', '-m', 'Base: miniverb whole again')
      const every = run('--all')
      expect(every.stdout).toMatch(/✗ module rules +npm run modules:check fails: .*(boomkick|arrakis)\/README\.md/)
      expect(every.status).toBe(1)
    } finally {
      spawnSync('git', ['worktree', 'remove', '--force', tree], { cwd: root })
      rmSync(tree, { recursive: true, force: true })
    }
  }, 3 * moduleCheckTimeout + catalogCheckTimeout + 30_000)
  it('validates sleeve SVGs against the recipe and flags >15-char display names without unitName', () => {
    const valid = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-200 -39 700 250"><rect fill="#cfc6b5"/><circle fill="#1e1c1a"/><path fill="#e3a428"/><feTurbulence baseFrequency="0.75"/></svg>'
    expect(sleeveProblems(valid, 'playback')).toEqual([])
    expect(sleeveProblems(valid.replace('viewBox="-200 -39 700 250"', 'viewBox="-130 -14 560 200"'), 'playback')).toEqual(['missing viewBox="-200 -39 700 250"'])
    expect(sleeveProblems(valid.replace('#1e1c1a', '#123456'), 'playback')[0]).toContain('uses disallowed colour #123456')
    expect(sleeveProblems(valid + '<text>hi</text>', 'playback')[0]).toContain('contains disallowed text')
    expect(unitNameProblem('Short Name', {})).toBeNull()
    expect(unitNameProblem('Pickup Free-Loop', {})).toContain('>15-char .mwrm cap')
    expect(unitNameProblem('Pickup Free-Loop', { unitName: 'Pickup FreeLoop' })).toBeNull()
  })
  // A listing writes the package row with its version before octatrack:module-packages builds it: the doctor said "ok" for it,
  // then crashed reading the missing sha256 once the module had a hardware record (#2746).
  it('tells an unbuilt USB package row from a built one', () => {
    expect(unbuiltUsbRow({ version: '0.1.0' }, '0.1.0')).toContain('not built yet')
    expect(unbuiltUsbRow({ version: '0.1.0', sha256: 'ab'.repeat(32) }, '0.1.0')).toBeNull()
    expect(unbuiltUsbRow({ version: '0.0.9' }, '0.1.0')).toBeNull()
    expect(unbuiltUsbRow(undefined, '0.1.0')).toBeNull()
  })
})
