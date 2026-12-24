import { describe, expect, it } from 'vitest'
import { ACTIONS_BOT_ID, AUTHOR_RELEASE_REQUEST, AUTHOR_RELEASE_EVIDENCE, authorizeAuthorUpdate, authorReleaseEvent, authorRequestedRelease, changedControls, mayApprove, parseAuthorRegistry, parseTrustedAuthors, requireAuthorChecks, type AuthorChange, type AuthorModule } from './author-updates'

const registry = { schemaVersion: 1 as const, accounts: { devilfish707: 86663946, irpina: 264014615 } }
const author = { login: 'devilfish707', id: 86663946, type: 'User' }, base = 'b'.repeat(40), head = 'a'.repeat(40)
const document = { id: 'tapehead', version: '0.1.2-experimental', author: { github: 'devilfish707' }, license: { spdx: 'MIT' }, compatibility: { effectId: 31 } }
const modules: AuthorModule[] = [{ folder: 'sdk/octatrack/modules/tapehead', document }, { folder: 'sdk/octatrack/modules/quantizer', document: { ...document, id: 'quantizer', author: { github: 'irpina' } } }]
const path = modules[0].folder + '/octamod.module.json'
const change = (path: string, before: unknown, after: unknown, regular = true): AuthorChange => ({ path, before: before === null ? null : JSON.stringify(before), after: after === null ? null : JSON.stringify(after), regular })
const update = () => [change(path, document, { ...document, version: '0.1.3-experimental' }), change(modules[0].folder + '/tapehead.asm', 'old', 'new')]
const body = '- [x] ' + AUTHOR_RELEASE_REQUEST + '\n- [x] ' + AUTHOR_RELEASE_EVIDENCE
describe('module author release authority', () => {
  it('requires both explicit release authorization and evidence review', () => {
    expect(authorRequestedRelease(body)).toBe(true)
    for (const text of [body.replace('[x]', '[ ]'), body.split('\n')[0], '> ' + body, body.replace('no required acceptance check is failed or untested;', 'some tests are pending;'), body.replace('; projects saved with the published version keep their controls and sound, apart from the fixes the release notes name.', '.')]) expect(authorRequestedRelease(text)).toBe(false)
  })
  it('uses immutable IDs from the trusted registry and supports case changes', () => {
    expect(authorizeAuthorUpdate(registry, { ...author, login: 'Devilfish707' }, modules, update()).modules).toEqual(['tapehead'])
    for (const account of [{ ...author, id: 1 }, { ...author, type: 'Bot' }, { ...author, login: 'other' }, { login: 'other', type: 'User' }, { type: 'User' }]) expect(() => authorizeAuthorUpdate(registry, account, modules, update())).toThrow('registered')
    expect(ACTIONS_BOT_ID).toBe(41898282)
    expect(() => parseAuthorRegistry({ ...registry, accounts: { devilfish707: '86663946' } })).toThrow('immutable')
  })
  it('rejects cross-author, new-module and ownership/waiver changes', () => {
    const bad = [
      [...update(), change(modules[1].folder + '/source.s', 'old', 'new')],
      [...update(), change('sdk/octatrack/modules/new-module/source.s', null, 'new')],
      [change(path, document, { ...document, version: '0.1.3-experimental', author: { github: 'other' } })],
      [change(path, document, { ...document, version: '0.1.3-experimental', tests: { releaseWaiver: {} } })],
      [...update(), change('sdk/approvals/module-release-waivers.json', {}, {})],
      [...update(), change('.github/module-authors.json', registry, { ...registry, accounts: { other: author.id } })],
    ]
    for (const changes of bad) expect(() => authorizeAuthorUpdate(registry, author, modules, changes)).toThrow()
  })
  it('sends changed published controls to owner review and lets additive ones through', () => {
    const controls = [{ name: 'TIME', default: 64, count: 128, doc: 'delay time', labels: null }, { name: 'MODE', default: 0, count: 2, doc: 'mode', labels: ['TAPE', 'BBD'] }]
    const published = { ...document, controls }
    const release = (next: unknown[]) => authorizeAuthorUpdate(registry, author, [{ ...modules[0], document: published }], [change(path, published, { ...published, version: '0.1.3-experimental', controls: next })])
    for (const next of [[...controls, { name: 'TONE', default: 0, count: 128, doc: 'new', labels: null }], [{ ...controls[0], default: 32, doc: 'longer delay time' }, controls[1]]]) expect(() => release(next)).not.toThrow()
    expect(changedControls(controls, [controls[0]], true)).toEqual(['MODE removed'])
    expect(changedControls(controls, [controls[1], controls[0]], true)).toEqual(['TIME moved', 'MODE moved'])
    expect(changedControls(controls, [controls[1], controls[0]], false)).toEqual([])
    expect(changedControls(controls, [controls[1]], false)).toEqual(['TIME renamed or removed'])
    expect(changedControls(controls, [{ ...controls[0], name: 'DLY' }, controls[1]], true)).toEqual(['TIME renamed or replaced'])
    expect(changedControls(controls, [{ ...controls[0], count: 64 }, { ...controls[1], labels: ['TAPE', 'DIGI'] }], true)).toEqual(['TIME range or values changed', 'MODE range or values changed'])
    expect(changedControls(controls, [controls[0], { ...controls[1], count: 3, labels: ['TAPE', 'BBD', 'DIGI'] }], true)).toEqual([])
    expect(changedControls(controls, [controls[0], { ...controls[1], count: 1, labels: ['TAPE'] }], true)).toEqual(['MODE range or values changed'])
    expect(() => release([controls[1], controls[0]])).toThrow('Changed controls in tapehead (TIME moved, MODE moved)')
  })
  it('keeps module, upstream and media licence text changes on the owner review path', () => {
    for (const file of ['LICENSE', 'upstream/LICENSE.txt', 'media/LICENSE.md', 'COPYING', 'NOTICE']) expect(() => authorizeAuthorUpdate(registry, author, modules, [...update(), change(modules[0].folder + '/' + file, 'original terms', 'changed terms')])).toThrow('Licence text changes')
  })
  it('rejects unchanged versions, deletions, symlinks, firmware and hidden workflow paths', () => {
    for (const changes of [[change(path, document, document)], [change(path, document, null)], [...update(), change(modules[0].folder + '/source.s', null, 'link', false)], [...update(), change(modules[0].folder + '/firmware.bin', null, 'bytes')], [...update(), change(modules[0].folder + '/.github/x.yml', null, 'x')]]) expect(() => authorizeAuthorUpdate(registry, author, modules, changes)).toThrow()
  })
  it('allows two owned modules and scopes the same ID separately on each machine', () => {
    const owned = [modules[0], { folder: 'sdk/octatrack/modules/playmodes', document: { ...document, id: 'playmodes' } }]
    const changes = [...update(), change(owned[1].folder + '/octamod.module.json', owned[1].document, { ...owned[1].document, version: '0.1.3-experimental' })]
    expect(authorizeAuthorUpdate(registry, author, owned, changes).modules).toEqual(['playmodes', 'tapehead'])
    const digi = ['digitakt', 'digitone'].map(machine => ({ folder: 'sdk/' + machine + '/modules/digihealth', document: { ...document, id: 'digihealth', machine } }))
    const edits = [change(digi[0].folder + '/modwerk.module.json', digi[0].document, { ...digi[0].document, version: '0.1.3-experimental' })]
    expect(authorizeAuthorUpdate(registry, author, digi, edits).modules).toEqual(['digitakt-digihealth'])
  })
  it('permits only owned catalog entries and preserves published notes', () => {
    const catalog = { schemaVersion: 2, revision: head, modules: modules.map(module => module.document) }
    const next = { ...catalog, modules: [{ ...document, version: '0.1.3-experimental' }, modules[1].document] }
    expect(authorizeAuthorUpdate(registry, author, modules, [...update(), change('src/catalog/module-documents.json', catalog, next)]).modules).toEqual(['tapehead'])
    expect(() => authorizeAuthorUpdate(registry, author, modules, [...update(), change('src/catalog/module-documents.json', catalog, { ...next, modules: [next.modules[0], { ...next.modules[1], version: '9.0.0' }] })])).toThrow('Catalog')
    const notes = [{ version: '0.1.2', changes: ['original'] }], added = [{ version: '0.1.3-experimental', changes: ['fixed'] }, ...notes]
    expect(authorizeAuthorUpdate(registry, author, modules, [...update(), change('src/community/module-changelogs/tapehead.json', notes, added)]).modules).toEqual(['tapehead'])
    expect(() => authorizeAuthorUpdate(registry, author, modules, [...update(), change('src/community/module-changelogs/tapehead.json', notes, [])])).toThrow('Preserve')
    expect(() => authorizeAuthorUpdate(registry, author, modules, [...update(), change('src/community/module-changelogs/quantizer.json', notes, added)])).toThrow('another module')
    expect(() => authorizeAuthorUpdate(registry, author, modules, [...update(), change('src/community/module-changelogs/tapehead.json', notes, null)])).toThrow('cannot be removed')
  })
  it('freezes other compiled modules and common runtime even when package reproduction passes', () => {
    const pkg = { schema: 1, sourceCommit: null, moduleVersions: { tapehead: document.version, quantizer: '1.0.0' }, packages: [{ id: 'tapehead', code: 'old' }, { id: 'quantizer', code: 'fixed' }] }
    const next = { ...pkg, sourceCommit: head, moduleVersions: { ...pkg.moduleVersions, tapehead: '0.1.3-experimental' }, packages: [{ id: 'tapehead', code: 'new' }, pkg.packages[1]] }
    expect(authorizeAuthorUpdate(registry, author, modules, [...update(), change('src/engine/assets/dsp-packages.json', pkg, next)]).packages).toBe(true)
    expect(() => authorizeAuthorUpdate(registry, author, modules, [...update(), change('src/engine/assets/dsp-packages.json', pkg, { ...next, packages: [next.packages[0], { id: 'quantizer', code: 'tampered' }] })])).toThrow('common runtime')
    expect(() => authorizeAuthorUpdate(registry, author, modules, [...update(), change('src/engine/assets/bootstrap-package.json', { code: 'old' }, { code: 'new' })])).toThrow('common runtime')
  })
  it('accepts import records whose files resolve inside the module through root (#1541)', () => {
    const record = (extra: Record<string, unknown>) => change('sdk/imports/tapehead-1234567.json', null, { modules: ['tapehead'], ...extra })
    for (const extra of [{ files: [{ path: 'modules/tapehead/a.s' }] }, { root: 'sdk/octabam/modules/tapehead', files: [{ path: 'a.s' }] }, { root: 'sdk/octatrack/modules/tapehead', files: [{ path: 'upstream/b.cpp' }] }])
      expect(authorizeAuthorUpdate(registry, author, modules, [...update(), record(extra)]).modules).toEqual(['tapehead'])
    for (const extra of [{ root: 'sdk/octabam/modules/tapehead', files: [{ path: '../quantizer/a.s' }] }, { root: 'sdk/octabam/modules/quantizer', files: [{ path: 'a.s' }] }, { root: 'sdk/drafts/tapehead', files: [{ path: 'a.s' }] }, { root: 'sdk/octabam/modules/tapehead', files: [{ path: 'modules/tapehead/../../../../x' }] }])
      expect(() => authorizeAuthorUpdate(registry, author, modules, [...update(), record(extra)])).toThrow('Import records')
  })
  it('lets only an author the owner trusts sign their own approval and ship their own Octatrack package', () => {
    const trusted = parseTrustedAuthors({ schemaVersion: 1, authors: [{ login: 'Devilfish707', id: author.id, approvedBy: 'repeat98', approvedOn: '2026-12-02', ownerStatement: 'Trusted.' }] })
    const version = '0.1.3-experimental', signed = { kind: 'owner-approved-update', id: 'tapehead', version, approvedBy: 'devilfish707' }
    const packages = { packages: [{ id: 'tapehead', version: document.version, path: 'octatrack-modules/tapehead/' + document.version + '.mwrm' }, { id: 'quantizer', version: '1.0.0', path: 'octatrack-modules/quantizer/1.0.0.mwrm' }], usbAudio: {} }
    const shipped = { ...packages, packages: [{ id: 'tapehead', version, path: 'octatrack-modules/tapehead/' + version + '.mwrm' }, packages.packages[1]] }
    const costs = { about: 'generated', stock: {}, costs: { tapehead: { first: 3 }, quantizer: { first: 1 } } }
    const release = [...update(), change('sdk/approvals/tapehead-build-approval.json', { ...signed, approvedBy: 'repeat98', version: document.version }, signed), change('public/octatrack-modules/tapehead/' + version + '.mwrm', null, 'bytes'),
      change('src/engine/assets/octatrack-module-packages.json', packages, shipped), change('sdk/machines/octatrack/frame-costs.json', costs, { ...costs, costs: { ...costs.costs, tapehead: { first: 2 } } })]
    expect(authorizeAuthorUpdate(registry, author, modules, release, undefined, trusted)).toMatchObject({ modules: ['tapehead'], packages: true })
    // Without the owner's trust, or with another account's id under the same login, each of those files needs the owner.
    for (const list of [new Map(), new Map([['devilfish707', 1]])]) expect(() => authorizeAuthorUpdate(registry, author, modules, release, undefined, list)).toThrow('Owner review')
    const bad: [AuthorChange, string][] = [
      [change('sdk/approvals/tapehead-build-approval.json', null, { ...signed, approvedBy: 'repeat98' }), 'own login'],
      [change('sdk/approvals/tapehead-build-approval.json', null, { ...signed, id: 'quantizer' }), 'own login'],
      [change('sdk/approvals/quantizer-build-approval.json', null, { ...signed, id: 'quantizer' }), 'Owner review'],
      [change('sdk/approvals/trusted-authors.json', {}, {}), 'Owner review'],
      [change('public/octatrack-modules/quantizer/9.mwrm', null, 'bytes'), 'Owner review'],
      [change('src/engine/assets/octatrack-module-packages.json', packages, { ...shipped, packages: [shipped.packages[0], { ...packages.packages[1], version: '9' }] }), 'other modules'],
      [change('src/engine/assets/octatrack-module-packages.json', packages, { ...shipped, packages: [{ ...shipped.packages[0], path: 'octatrack-modules/quantizer/1.0.0.mwrm' }, packages.packages[1]] }), 'Stale'],
      [change('sdk/machines/octatrack/frame-costs.json', costs, { ...costs, stock: { changed: true } }), 'other modules'],
    ]
    for (const [edit, message] of bad) expect(() => authorizeAuthorUpdate(registry, author, modules, [...update(), edit], undefined, trusted)).toThrow(message)
    expect(mayApprove('Devilfish707', document, trusted)).toBe(true)
    expect(mayApprove('repeat98', document, new Map())).toBe(true)
    for (const [signer, doc] of [['devilfish707', modules[1].document], ['irpina', modules[1].document], [undefined, document]] as const) expect(mayApprove(signer, doc, trusted)).toBe(false)
    expect(() => parseTrustedAuthors({ schemaVersion: 1, authors: [{ login: 'devilfish707', id: author.id, approvedBy: 'devilfish707', approvedOn: '2026-12-02', ownerStatement: 'Self.' }] })).toThrow('Invalid')
  })
})

const run = { repository: { full_name: 'repeat98/modwerk' }, workflow_id: 12, path: '.github/workflows/module-pr.yml', event: 'pull_request', head_sha: head, status: 'completed', conclusion: 'success' }
const jobs = ['scope / ' + base + ' / ' + head, 'module-contract', 'octatrack-source', 'elemod-source'].map(name => ({ name, status: 'completed', conclusion: 'success' }))
const scope = { octatrack: true, packages: false, elemodCompile: true }
describe('exact author release checks', () => {
  it('accepts matching successful jobs without relying on fork PR associations', () => expect(() => requireAuthorChecks(run, jobs, 'repeat98/modwerk', head, base, 12, scope)).not.toThrow())
  it('rejects old base/head, alternate workflows/repositories, incomplete or failed runs', () => {
    for (const mutation of [{ head_sha: base }, { repository: { full_name: 'attacker/fork' } }, { workflow_id: 13 }, { path: '.github/workflows/other.yml' }, { event: 'push' }, { conclusion: 'failure' }, { status: 'in_progress' }]) expect(() => requireAuthorChecks({ ...run, ...mutation }, jobs, 'repeat98/modwerk', head, base, 12, scope)).toThrow()
    expect(() => requireAuthorChecks(run, jobs, 'repeat98/modwerk', head, 'c'.repeat(40), 12, scope)).toThrow('scope')
  })
  it('requires each compilation job once and successful, never skipped', () => {
    for (const name of ['module-contract', 'octatrack-source', 'elemod-source']) for (const conclusion of ['skipped', 'cancelled', 'failure']) expect(() => requireAuthorChecks(run, jobs.map(job => job.name === name ? { ...job, conclusion } : job), 'repeat98/modwerk', head, base, 12, scope)).toThrow(name)
    expect(() => requireAuthorChecks(run, [...jobs, jobs[1]], 'repeat98/modwerk', head, base, 12, scope)).toThrow('module-contract')
    expect(() => requireAuthorChecks(run, jobs.filter(job => job.name !== 'elemod-source'), 'repeat98/modwerk', head, base, 12, { ...scope, elemodCompile: false })).not.toThrow()
  })
})

const workflowEvent = { action: 'completed', workflow_run: { ...run, id: 77 } }
const pullEvent = { action: 'edited', pull_request: { number: 9, state: 'open', draft: false, head: { sha: head }, base: { ref: 'main' } } }
describe('trusted author release event selection', () => {
  it('selects exact successful CI or the open PR whose release boxes were edited', () => {
    expect(authorReleaseEvent(workflowEvent)).toEqual({ head, runId: 77 })
    expect(authorReleaseEvent(pullEvent)).toEqual({ head, number: 9 })
  })
  it('rejects incomplete/failed/non-PR workflow events and malformed identity', () => {
    for (const mutation of [{ event: 'push' }, { conclusion: 'failure' }, { status: 'in_progress' }, { id: 0 }, { id: '77' }, { head_sha: 'invalid' }]) expect(() => authorReleaseEvent({ ...workflowEvent, workflow_run: { ...workflowEvent.workflow_run, ...mutation } })).toThrow()
    expect(() => authorReleaseEvent({ ...workflowEvent, action: 'requested' })).toThrow()
    expect(() => authorReleaseEvent({ ...pullEvent, workflow_run: null })).toThrow()
  })
  it('rejects closed/draft/non-main PRs, unrelated actions and malformed identity', () => {
    for (const mutation of [{ state: 'closed' }, { draft: true }, { base: { ref: 'other' } }, { number: 0 }, { number: '9' }, { head: { sha: 'invalid' } }]) expect(() => authorReleaseEvent({ ...pullEvent, pull_request: { ...pullEvent.pull_request, ...mutation } })).toThrow()
    expect(() => authorReleaseEvent({ ...pullEvent, action: 'closed' })).toThrow()
  })
})
