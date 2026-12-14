// SPDX-License-Identifier: GPL-3.0-or-later
// The same base-only build, default label and independent preflight as the USB installer.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DT2_HOSTED, DT2_PIN } from '../src/engine/elektron/dt2-base-catalog.ts'
import { DIGITAKT_MK2 } from '../src/engine/elektron/devices.ts'
import { device } from '../src/engine/elektron/builder-bridge.ts'
import { build } from '../src/engine/elektron/firmware-build.ts'
import { preflightBuiltFile } from '../src/engine/elekloader/digi-preflight.ts'

const digest = data => createHash('sha256').update(data).digest('hex')

export async function publishedDigitaktII(stock) {
  const release = DIGITAKT_MK2.releases.find(os => os.version === DT2_HOSTED.os)
  if (!release || digest(stock) !== release.syxSha256) throw new Error('Expected the original Digitakt II OS ' + DT2_HOSTED.os + ' file.')
  const core = new Uint8Array(readFileSync(new URL('../' + DT2_PIN.source.path, import.meta.url)))
  if (digest(core) !== DT2_PIN.sha256) throw new Error('The Digitakt II base package does not match the installer.')
  const label = device(DIGITAKT_MK2, release).default_version
  const [output] = await build({ path: 'stock.syx', data: stock }, [{ path: DT2_PIN.file, data: core }], label)
  const file = { name: DT2_HOSTED.file, data: output.syx.slice().buffer }
  await preflightBuiltFile('digitakt-ii', new Blob([stock]), [DT2_PIN.file], [file], async name => {
    if (name !== DT2_PIN.file) throw new Error('Unexpected package in the base-only build.')
    return core
  })
  const bin = new Uint8Array(file.data)
  if (bin.length !== DT2_HOSTED.size || digest(bin) !== DT2_HOSTED.sha256)
    throw new Error('Digitakt II image differs from the verified installer image. Nothing was uploaded.')
  return { entry: DT2_HOSTED, bin }
}
