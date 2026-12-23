import { describe, expect, it, vi } from 'vitest'
import { sha } from '../elektron/bytes.ts'
import { BUILDER_CATALOG, MACHINE_DEVICE, planBuild, prepareBuild, prepareLocalBuild, type Builder } from './machine-build.ts'

const stock = new File([new Uint8Array(4)], 'OCTATRACK_OS1.40C.bin')
const pin = (value: unknown) => {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  return { file: new File([bytes], 'test.elemod'), sha256: sha(bytes) }
}
const client = () => ({ load: vi.fn(async () => ({ protocol: 1 })), setStock: vi.fn(), addMod: vi.fn(), tick: vi.fn(), check: vi.fn() })
const localClient = () => {
  const fake = client()
  fake.setStock.mockResolvedValue({ ok: true, os: '1.40C', dev: { key: 'octatrack' } })
  fake.addMod.mockImplementation(async (file: File) => ({ ok: true, mod: { path: '/work/mods/' + file.name } }))
  return fake
}
const catalogClient = (device: string, os: string, ...coreFiles: string[]) => {
  const fake = {
    ...client(),
    addCatalogMod: vi.fn(async (file: string) => ({ ok: true, mod: { path: '/work/mods/' + file } })),
    mods: vi.fn(async () => coreFiles.map(file => ({ id: 'core', builtin: true, file, path: '/work/core/' + file, fits: true }))),
  }
  fake.setStock.mockResolvedValue({ ok: true, os, dev: { key: device } })
  fake.tick.mockImplementation(async (enabled: string[], path: string) => [...enabled, path])
  fake.check.mockResolvedValue({ ok: true })
  return fake
}

describe('one Elekloader builder for machine extensions', () => {
  it('uses the same device keys and fails closed until an Octatrack core is in the catalogue', async () => {
    expect(MACHINE_DEVICE).toEqual({ octatrack: 'octatrack', digitakt: 'digitakt-mk1', 'digitakt-ii': 'digitakt-mk2', digitone: 'digitone-mk1', 'analog-rytm-mkii': 'analog-rytm-mk2', 'analog-four-mkii': 'analog-four-mk2', 'model-cycles': 'model-cycles' })
    expect(planBuild('octatrack', '1.40C', ['repitch'])).toMatchObject({ core: undefined, missing: ['repitch'] })
    const fake = client()
    await expect(prepareBuild(fake as unknown as Builder, { machine: 'octatrack', release: '1.40C', stock, moduleIds: [] })).resolves.toEqual({ ok: false, error: 'The catalog has no core for octatrack OS 1.40C.' })
    expect(fake.load).not.toHaveBeenCalled()
  })
  it.each([
    { betaUi: false, core: 'core-4.4-os1.54.elemod', pages: 'machine-pages-1.2-os1.54.elemod' },
    { betaUi: true, core: 'modwerk-base-digitakt-0e922f15.elemod', pages: 'machine-pages-2.0-os1.54.elemod' },
  ])('prepares the pinned Digitakt core and dependency with beta UI $betaUi', async ({ betaUi, core, pages }) => {
    const fake = catalogClient('digitakt-mk1', '1.54', 'core-4.4-os1.54.elemod', 'modwerk-base-digitakt-0e922f15.elemod')
    const digistring = BUILDER_CATALOG.mods.find(mod => mod.device === 'digitakt-mk1' && mod.os === '1.54' && mod.id === 'digistring')!.file
    await expect(prepareBuild(fake as unknown as Builder, { machine: 'digitakt', release: '1.54', stock, moduleIds: ['digistring'], betaUi }))
      .resolves.toMatchObject({ ok: true })
    expect(fake.addCatalogMod.mock.calls.flat()).toEqual([pages, digistring])
    expect(fake.check).toHaveBeenCalledWith(['/work/core/' + core, '/work/mods/' + digistring, '/work/mods/' + pages])
  })

  it.each([false, true])('refuses a confirmed DT2 Kit overflow before loading the worker with beta UI %s', async betaUi => {
    const euclidean = BUILDER_CATALOG.mods.find(mod => mod.device === 'digitakt-mk2' && mod.id === 'euclidean-scale')!
    const catalog = { ...BUILDER_CATALOG, mods: [euclidean, { ...euclidean, id: 'extra', file: 'extra.elemod', kitDataBytes: 80 }] }
    const fake = client()
    await expect(prepareBuild(fake as unknown as Builder, { machine: 'digitakt-ii', release: '1.17', stock, moduleIds: ['euclidean-scale', 'extra'], betaUi }, catalog))
      .resolves.toEqual({ ok: false, error: 'Kit data exceeds the limit (144 / 143 bytes). Remove a module to build.' })
    expect(fake.load).not.toHaveBeenCalled()
  })

  it.each([false, true])('checks exactly the 143 confirmed DT2 Kit bytes and unknown size with beta UI %s', async betaUi => {
    const plan = planBuild('digitakt-ii', '1.17', ['euclidean-scale'])
    const [euclidean] = plan.mods, core = plan.core!
    const catalog = { ...BUILDER_CATALOG, mods: [
      { ...euclidean, requires: ['core', 'shared'] },
      { ...euclidean, id: 'second', file: 'second.elemod', requires: ['core', 'shared'], kitDataBytes: null },
      { ...euclidean, id: 'shared', file: 'shared.elemod', kitDataBytes: 79 },
      { ...euclidean, id: 'unused', file: 'unused.elemod', kitDataBytes: 144 },
    ] }
    const fake = catalogClient('digitakt-mk2', '1.17', core.file)
    await expect(prepareBuild(fake as unknown as Builder, { machine: 'digitakt-ii', release: '1.17', stock, moduleIds: ['euclidean-scale', 'second'], betaUi }, catalog))
      .resolves.toMatchObject({ ok: true })
    expect(fake.addCatalogMod.mock.calls.flat()).toEqual(['shared.elemod', euclidean.file, 'second.elemod'])
    expect(fake.tick).not.toHaveBeenCalled()
    expect(fake.check).toHaveBeenCalledWith(['/work/core/' + core.file, '/work/mods/' + euclidean.file, '/work/mods/second.elemod', '/work/mods/shared.elemod'])
  })

  it('refuses changed local packages before touching the worker', async () => {
    const fake = client(), mod = pin({ elemod: 2 })
    await expect(prepareLocalBuild(fake as unknown as Builder, { machine: 'octatrack', release: '1.40C', stock, mods: [{ ...mod, sha256: '0'.repeat(64) }] })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('source-build pin') })
    expect(fake.load).not.toHaveBeenCalled()
  })
  it('refuses whole-image wrappers instead of silently keeping a second composer', async () => {
    const fake = client()
    await expect(prepareLocalBuild(fake as unknown as Builder, { machine: 'octatrack', release: '1.40C', stock, mods: [pin({ elemod: 1 })] })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('linkable format-2') })
    expect(fake.load).not.toHaveBeenCalled()
  })
  it('refuses a mismatched protocol before supplying firmware', async () => {
    const fake = client(); fake.load.mockResolvedValue({ protocol: 2 })
    await expect(prepareLocalBuild(fake as unknown as Builder, { machine: 'octatrack', release: '1.40C', stock, mods: [pin({ elemod: 2 })] })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('protocol') })
    expect(fake.setStock).not.toHaveBeenCalled()
  })
  it('refuses another machine before adding any local modules', async () => {
    const fake = client(); fake.setStock.mockResolvedValue({ ok: true, os: '1.43', dev: { key: 'digitone-mk1' } })
    await expect(prepareLocalBuild(fake as unknown as Builder, { machine: 'octatrack', release: '1.40C', stock, mods: [pin({ elemod: 2 })] })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('selected machine and OS') })
    expect(fake.addMod).not.toHaveBeenCalled()
  })
  it('refuses file-name collisions that replace a pinned package', async () => {
    const fake = localClient()
    await expect(prepareLocalBuild(fake as unknown as Builder, { machine: 'octatrack', release: '1.40C', stock, mods: [pin({ elemod: 2, id: 'core' }), pin({ elemod: 2, id: 'module' })] })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('replaced another') })
    expect(fake.tick).not.toHaveBeenCalled()
    expect(fake.check).not.toHaveBeenCalled()
  })
  it('refuses a dependency chosen from an earlier build without its local pin', async () => {
    const fake = localClient()
    fake.tick.mockImplementation(async (enabled: string[]) => [...enabled, '/work/mods/stale-dependency.elemod'])
    await expect(prepareLocalBuild(fake as unknown as Builder, { machine: 'octatrack', release: '1.40C', stock, mods: [pin({ elemod: 2 })] })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('outside the private build') })
    expect(fake.check).not.toHaveBeenCalled()
  })
})
