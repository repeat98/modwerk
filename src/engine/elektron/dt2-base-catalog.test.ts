// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'
import { dt2InstallerAssets } from '../../../scripts/digitakt-ii-base-site'
import { DT2_INSTALL, DT2_INSTALL_PATH, DT2_PIN } from './dt2-base-catalog'
import { loadCatalogFile } from '../elekloader/digi-preflight'
import { planBuild } from './builder-catalog'
import { sha } from './bytes'

describe('Digitakt II USB installer', () => {
  it('builds and checks only the bound base, with no other cores or module downloads', async () => {
    const assets = dt2InstallerAssets(process.cwd())
    const file = DT2_PIN.file
    expect([...assets.keys()]).toEqual([DT2_INSTALL_PATH + 'catalog.json', DT2_INSTALL_PATH + file])
    expect(planBuild(DT2_INSTALL, 'digitakt-mk2', '1.17', []).core?.file).toBe(file)
    const base = 'https://modwerk.test/' + DT2_INSTALL_PATH
    const fetch = vi.fn(async (url: URL) => {
      const bytes = assets.get(url.pathname.slice(1))
      if (!bytes) throw new Error('Unlisted asset ' + url)
      return new Response(Uint8Array.from(bytes))
    })
    vi.stubGlobal('fetch', fetch)
    try {
      expect(sha(await loadCatalogFile(file, DT2_INSTALL, base))).toBe(DT2_PIN.sha256)
      await expect(loadCatalogFile('core-1.0.elemod', DT2_INSTALL, base)).rejects.toThrow('not in')
      expect(fetch).toHaveBeenCalledTimes(1)
      assets.get(DT2_INSTALL_PATH + file)![0] ^= 1
      await expect(loadCatalogFile(file, DT2_INSTALL, base)).rejects.toThrow('pins')
    } finally { vi.unstubAllGlobals() }
  })
})
