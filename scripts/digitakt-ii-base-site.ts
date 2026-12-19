// SPDX-License-Identifier: GPL-3.0-or-later
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'
import catalog from '../src/catalog/machine-modules.json' with { type: 'json' }
import { DT2_INSTALL, DT2_INSTALL_PATH, DT2_PIN } from '../src/engine/elektron/dt2-base-catalog.ts'
import { DIGITAKT_MK2 } from '../src/engine/elektron/devices.ts'
import { oddJumpsInFiles } from '../src/engine/elektron/odd-jumps.ts'

export function dt2InstallerAssets(root: string) {
  const d = DIGITAKT_MK2, release = d.releases.find(os => os.version === DT2_PIN.os)
  if (!release || !('path' in DT2_PIN.source)) throw new Error('Missing Digitakt II base profile')
  const bytes = readFileSync(resolve(root, DT2_PIN.source.path))
  if (createHash('sha256').update(bytes).digest('hex') !== DT2_PIN.sha256) throw new Error('Digitakt II base hash mismatch')
  const problems = oddJumpsInFiles([{ name: DT2_PIN.file, bytes, firmware: d.key + ' ' + release.version,
    machine: { mainLoad: d.mainLoad, mainLength: release.mainLen, areas: [...Object.values(d.areas), d.ddr, d.sramCode] } }])
  if (problems.length) throw new Error(problems.join('\n'))
  return new Map([[DT2_INSTALL_PATH + 'catalog.json', Buffer.from(JSON.stringify(DT2_INSTALL))],
    [DT2_INSTALL_PATH + DT2_PIN.file, bytes]])
}

// Serve only the effect settings and licences linked by module pages. An
// effect can be in the registered catalogue or in a private rehearsal.
export function dt2BaseSite(root: string, preview?: string): Plugin {
  const assets = dt2InstallerAssets(root)
  const ids = new Set(catalog.modules.filter(mod => mod.machine === 'digitakt-ii' && mod.platform.build === 'effect.json').map(mod => mod.id))
  if (preview) {
    const { packages, modules = [] } = JSON.parse(preview) as {
      packages: { id: string }[]; modules?: { id: string; platform: { build: string } }[]
    }
    const machines = new Set(modules.filter(mod => mod.platform.build === 'build.json').map(mod => mod.id))
    for (const { id } of packages) if (!machines.has(id)) ids.add(id)
  }
  for (const id of ids) {
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error('Invalid Digitakt II effect id')
    const dir = ['sdk/effects', 'sdk/digitakt-ii'].map(from => resolve(root, from, id))
      .find(path => existsSync(resolve(path, 'effect.json')))
    if (!dir) throw new Error('Missing effect settings for ' + id)
    const folder = 'sdk/digitakt-ii/modules/' + id + '/'
    assets.set(folder + 'effect.json', readFileSync(resolve(dir, 'effect.json')))
    assets.set(folder + 'LICENSE.txt', readFileSync(resolve(dir, 'LICENSE')))
  }
  return {
    name: 'modwerk-dt2-base',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const data = assets.get((request.url ?? '').split('?')[0].replace(/^\/+/, ''))
        if (!data) return next()
        response.setHeader('Content-Type', request.url?.split('?')[0].endsWith('LICENSE.txt') ? 'text/plain; charset=utf-8' : 'application/json')
        response.end(data)
      })
    },
    generateBundle() {
      for (const [fileName, source] of assets) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
