// SPDX-License-Identifier: GPL-3.0-or-later
// The USB installer builds only this base. Independent modules arrive via the USB link after installation.
import binding from '../../../sdk/machines/digitakt-ii/base-binding.json' with { type: 'json' }
import release from '../../../sdk/imports/elekloader-modwerk-base-digitakt-ii-2026-12-10-dsp-load.json' with { type: 'json' }
import { parseCatalog } from './builder-catalog.ts'

export const DT2_INSTALL = parseCatalog(release)
export const DT2_PIN = DT2_INSTALL.cores[0]
if (DT2_INSTALL.cores.length !== 1 || DT2_INSTALL.mods.length || DT2_PIN.device !== 'digitakt-mk2'
  || DT2_PIN.sha256 !== binding.identity || DT2_PIN.source.repo !== 'repeat98/modwerk'
  || !('path' in DT2_PIN.source) || DT2_PIN.source.path !== 'sdk/imports/packages/modwerk-base-digitakt-ii/' + DT2_PIN.file)
  throw new Error('Digitakt II installer and base binding disagree')

// The base-only SYX after the sound-chip preflight. Keep its identity separate
// from stock OS 1.17 and the package used to build it.
export const DT2_HOSTED = {
  machine: 'digitakt-ii', identity: DT2_PIN.sha256, os: DT2_PIN.os,
  sha256: '3b42f4dc88e89e025bcad8e9ad410392aa14548c43a24589695a225b5637999d',
  size: 2245664, file: 'Modwerk_Digitakt_II_' + DT2_PIN.sha256.slice(0, 8) + '.syx',
} as const

/** The worker also writes a build log and map. Validate and send the same, unambiguous OS file. */
export function dt2InstallImage(files: readonly { name: string; data: ArrayBuffer }[] | undefined) {
  const images = files?.filter(file => /\.syx$/i.test(file.name))
  return images?.length === 1 ? images[0].data : undefined
}

export const DT2_INSTALL_PATH = 'digitakt-ii-base/' + binding.identity + '/'
