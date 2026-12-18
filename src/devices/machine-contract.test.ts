import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseMachineProfile } from './machine-contract'
import GENERATED from './machines.generated.json'

const folder = resolve('sdk/machines')
const profiles = readdirSync(folder, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => JSON.parse(readFileSync(resolve(folder, entry.name, 'machine.json'), 'utf8')))
const octatrack = () => structuredClone(profiles.find(profile => profile.id === 'octatrack'))
// An open machine with no finished steps, kept independent of any profile's live progress.
const syntakt = () => ({ ...structuredClone(profiles.find(profile => profile.id === 'syntakt')), status: 'open', steps: { format: 'open', rebuild: 'open', boot: 'open', core: 'open', mods: 'open' }, firmware: undefined, research: undefined, stack: undefined })

describe('machine profiles', () => {
  it('validates every machine and matches the generated registry', () => {
    const parsed = profiles.map(parseMachineProfile).sort((a, b) => a.order - b.order)
    expect(parsed.map(profile => profile.id)).toEqual(GENERATED.map(profile => profile.id))
    expect(parsed.filter(profile => profile.sdk).map(profile => profile.id)).toEqual(['octatrack', 'digitakt', 'digitone', 'digitakt-ii', 'analog-rytm-mkii', 'analog-rytm-mki', 'analog-four-mkii', 'model-cycles', 'zoom-ms-70cdr'])
  })

  it('keeps status, steps and SDK claims consistent', () => {
    expect(() => parseMachineProfile({ ...octatrack(), sdk: undefined })).toThrow('need firmware and sdk')
    expect(() => parseMachineProfile({ ...octatrack(), steps: { ...octatrack().steps, core: 'started' } })).toThrow('every step done')
    expect(() => parseMachineProfile({ ...syntakt(), steps: { ...syntakt().steps, mods: 'done' } })).toThrow('only machines with mods')
    expect(() => parseMachineProfile({ ...syntakt(), status: 'research' })).toThrow('at least one started step')
    // Maintainers review the machine's first releases: GitHub logins, each once.
    expect(parseMachineProfile({ ...syntakt(), maintainers: ['octo-dev'] }).maintainers).toEqual(['octo-dev'])
    expect(parseMachineProfile({ ...syntakt(), deviceReviewers: [42] }).deviceReviewers).toEqual([42])
    for (const deviceReviewers of [[42,42], ['42'], [0]]) {
      expect(() => parseMachineProfile({ ...syntakt(), deviceReviewers })).toThrow('machine.deviceReviewers')
    }
    expect(() => parseMachineProfile({ ...syntakt(), maintainers: ['@octo-dev'] })).toThrow('expected a GitHub login')
    expect(() => parseMachineProfile({ ...syntakt(), maintainers: ['octo-dev', 'Octo-Dev'] })).toThrow('lists a login twice')
    expect(() => parseMachineProfile({ ...syntakt(), status: 'research', steps: { ...syntakt().steps, format: 'started' } })).toThrow('credit the research')
    expect(() => parseMachineProfile({ ...syntakt(), steps: { ...syntakt().steps, format: 'done' } })).toThrow('in research')
  })

  it('records the stack, open by default, and releases a machine only with all of it', () => {
    expect(parseMachineProfile(syntakt()).stack).toEqual({ base: 'open', link: 'open', flash: 'open', loader: 'open', status: 'open', diagnostics: 'open', tools: 'open' })
    expect(parseMachineProfile({ ...syntakt(), stack: { link: 'started' } }).stack.link).toBe('started')
    expect(() => parseMachineProfile({ ...syntakt(), stack: { emulator: 'done' } })).toThrow('unknown field')
    expect(() => parseMachineProfile({ ...octatrack(), stack: { ...octatrack().stack, diagnostics: 'started' } })).toThrow('every piece of the stack done')
  })

  it('accepts only hashes and safe paths, never firmware contents', () => {
    const profile = octatrack()
    profile.firmware.releases[0].files[0].sha256 = 'not-a-hash'
    expect(() => parseMachineProfile(profile)).toThrow('SHA-256')
    expect(() => parseMachineProfile({ ...octatrack(), sdk: { ...octatrack().sdk, modules: '../outside' } })).toThrow('repository path')
    expect(() => parseMachineProfile({ ...octatrack(), id: 'all' })).toThrow('other than "all"')
    expect(() => parseMachineProfile({ ...octatrack(), dump: 'x' })).toThrow('unknown field')
  })

  it('reads the family and its step set', () => {
    const zoom = () => structuredClone(profiles.find(profile => profile.id === 'zoom-ms-70cdr'))
    expect(parseMachineProfile(octatrack()).family).toBe('elektron')
    expect(parseMachineProfile(zoom()).steps).toEqual({ format: 'done', load: 'done', mods: 'done' })
    expect(() => parseMachineProfile({ ...zoom(), family: 'roland' })).toThrow('machine.family')
    expect(() => parseMachineProfile({ ...zoom(), steps: { ...zoom().steps, core: 'open' } })).toThrow('unknown field')
    expect(() => parseMachineProfile({ ...octatrack(), steps: { ...octatrack().steps, load: 'done' } })).toThrow('unknown field')
    // A Zoom release names no stock file; an Elektron release must name one.
    const withFile = zoom()
    withFile.firmware.releases[0].files = octatrack().firmware.releases[0].files
    expect(() => parseMachineProfile(withFile)).toThrow('machine.firmware.releases[0].files')
    const noFile = octatrack()
    noFile.firmware.releases[0].files = []
    expect(() => parseMachineProfile(noFile)).toThrow('machine.firmware.releases[0].files')

    // Erica Synths machines build from published source: their own road, and no Elektron steps.
    const lxr = () => structuredClone(profiles.find(profile => profile.id === 'lxr-02'))
    expect(parseMachineProfile(lxr()).steps).toEqual({ source: 'started', boot: 'open', core: 'open', mods: 'open' })
    expect(() => parseMachineProfile({ ...lxr(), steps: { ...lxr().steps, rebuild: 'open' } })).toThrow('unknown field')
  })
})
