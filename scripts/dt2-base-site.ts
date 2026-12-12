// SPDX-License-Identifier: GPL-3.0-or-later
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'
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

export function dt2BaseSite(root: string): Plugin {
  const assets = dt2InstallerAssets(root)
  return {
    name: 'modwerk-dt2-base',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const data = assets.get((request.url ?? '').split('?')[0].replace(/^\/+/, ''))
        if (!data) return next()
        response.setHeader('Content-Type', 'application/json')
        response.end(data)
      })
    },
    generateBundle() {
      for (const [fileName, source] of assets) this.emitFile({ type: 'asset', fileName, source })
    },
  }
}
