import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LibrarySelection } from '../components/LibrarySelection'
import { newConfiguration } from '../config/workspace'
import packages from '../engine/assets/digitakt-ii-module-packages.json'
import { DIGI_CORES, DIGI_MODS, estimateCombination } from './digi-mods'

const device = 'digitakt-ii'
const render = (ids: string[]) => renderToStaticMarkup(createElement(LibrarySelection, {
  sets: [newConfiguration('Beats', ids, false, undefined, device)], betaAccess: true,
}))

describe('Digitakt II library memory', () => {
  it('starts with an empty USB pool, keeping the linked area for other machines', () => {
    expect(estimateCombination(device, [])).toMatchObject({ areaBytes: 640 * 1024, usedBytes: 0, fits: true })
    expect(estimateCombination('digitakt', []).usedBytes).toBe(DIGI_CORES.digitakt.ramBytes)
  })

  it('counts the aligned resident image including zero-filled data and the full Midiverb bank', () => {
    let used = 0
    for (const row of packages.packages) {
      const file = readFileSync('public/' + row.path)
      const image = file.readUInt32BE(8), bss = file.readUInt32BE(12), sites = file.readUInt32BE(24)
      const expected = 16 * (Math.ceil((286 + 74 * sites) / 16) + Math.ceil((image + bss) / 16))
      expect(estimateCombination(device, [row.id]).usedBytes, row.id).toBe(expected)
      used += expected
    }
    expect(estimateCombination(device, packages.packages.map(row => row.id)).usedBytes).toBe(used)
  })

  it('reports the selected modules alone for a set that exceeded the linked area', () => {
    const ids = ['airwindows-chorus', 'fet76', 'fuzzbox', 'lofi2', 'mackity', 'scat-johnson']
    const markup = render(ids)
    expect(markup).toContain('Estimated USB module memory')
    expect(markup).toContain('of 640.0 KiB')
    expect(markup).toContain('<strong>9%</strong>')
    expect(markup).not.toContain('Over the shared memory limit')
  })

  it('still warns if a selection actually exceeds the runtime pool', () => {
    const mod = DIGI_MODS.find(item => item.device === device)!
    DIGI_MODS.push({ ...mod, id: 'fills-usb-pool', ramBytes: packages.poolBytes, claims: [] })
    try {
      expect(estimateCombination(device, ['fills-usb-pool']).fits).toBe(true)
      expect(render(['fills-usb-pool', mod.id])).toContain('Over the shared memory limit')
    } finally { DIGI_MODS.pop() }
  })
})
