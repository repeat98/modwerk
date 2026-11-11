import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const python = process.platform === 'win32' ? 'python' : 'python3'
function metadataCheck(body) {
  // Loading these standard-library-only definitions never evaluates SDK manifests or assembles code.
  const setup = `import runpy, json
r = runpy.run_path('scripts/build-module-packages.py')
ORDER, REQUESTED = r['ORDER'], r['REQUESTED']
scope, retain = r['requested_release_scope'], r['retain_pending_requested']
`
  return execFileSync(python, ['-B', '-c', setup + body], { cwd: root, encoding: 'utf8' }).trim()
}
describe('source compilation with standalone MIDISC2.0', () => {
  it('excludes the local-stock recipe from compilation while retaining the reviewed requested modules', () => {
    const actual = metadataCheck(`catalog = json.load(open('sdk/catalog.json'))
usb_only = r['cardless_modules'](json.load(open('src/engine/assets/octatrack-module-packages.json')))
ids = [m['id'] for m in catalog['modules'] if json.load(open('sdk/octatrack/modules/' + m['id'] + '/octamod.module.json')).get('build', {}).get('status') != 'pending' and m['id'] not in usb_only]
print(json.dumps(scope(ids)))
`)
    expect(JSON.parse(actual)).toEqual(['analog-bassdrum', 'usb-audio-out-tracks-main-cue', 'quantizer', 'synth', 'vector', 'playmodes', 'mute-modes', 'recorder-loop-fix', 'poly8', 'output-matrix', 'quantize-live-rec-toggle', 'apply-scene', 'direct-jump-kyoti', 'dejavu', 'arp-key-locks', 'temp-save', 'tuner', 'slow-lfo', 'bar-led', 'stem-rec'])
  })
  it('leaves explicitly USB-only packages out of the card scope, as the build does', () => {
    // The build reads the card scope from cardless_modules; a check that kept only C sources would refuse the first usbOnly module.
    expect(JSON.parse(metadataCheck(`print(json.dumps(sorted(r['cardless_modules'](dict(packages=[dict(id='c-runtime', sources=['x.c']), dict(id='usb-asm', usbOnly=True), dict(id='card', usbOnly=False), dict(id='plain')])))))`))).toEqual(['c-runtime', 'usb-asm'])
  })
  it('removes legacy 8.2 objects and preserves the other authored package inventory', () => {
    expect(metadataCheck(`baseline = json.load(open('src/engine/assets/requested-packages.json'))
ids = [id for id in REQUESTED if id != 'midi-scenes']
compiled = {field: [dict(row, compiled=True) for row in baseline[field]] for field in ['objects', 'groups']}
for field in ['objects', 'groups']:
    baseline[field].append({'moduleId': 'midi-scenes', 'label': 'legacy-8.2'})
result = retain(compiled, baseline, ids, standalone=True)
for field in ['objects', 'groups']:
    assert all(row['moduleId'] != 'midi-scenes' and row['compiled'] is True for row in result[field])
    assert len(result[field]) == len(baseline[field]) - 1
print('preserved')
`)).toBe('preserved')
  })
  it('fails closed on unsupported scope, changed active object inventory, and a pending version pin', () => {
    expect(metadataCheck(`def rejects(action):
    try: action()
    except ValueError: return
    raise AssertionError('Expected rejection')
for invalid in [ORDER + ['unknown'], ORDER[:-1], ORDER + REQUESTED + ['midi-scenes'], ORDER + ['midi-scenes']]:
    rejects(lambda: scope(invalid))
baseline = json.load(open('src/engine/assets/requested-packages.json'))
ids = [id for id in REQUESTED if id != 'midi-scenes']
compiled = {field: [row for row in baseline[field] if row['moduleId'] != 'midi-scenes'] for field in ['objects', 'groups']}
compiled['objects'] = compiled['objects'][1:]
rejects(lambda: retain(compiled, baseline, ids))
baseline['moduleVersions']['midi-scenes'] = 'unverified'
rejects(lambda: retain(compiled, baseline, ids))
print('rejected')
`)).toBe('rejected')
  })
})
