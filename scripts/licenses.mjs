import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NOTICE_NAME, NOTICE_PAGE, renderLicenseNotices, renderLicensePage, renderVendorNotices, renderPlatformNotices } from './license-notices.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const write = process.argv.includes('--write')
const notices = await renderLicenseNotices(root)
// The site also serves the third-party code whose notices are in vendor/licenses; the Octatrack SDK copy stays its own.
// Website acknowledgements stay outside the native source inventory.
const usbCredits = await readFile(resolve(root, 'LICENSES/USB_AUDIO_ATTRIBUTION.txt'), 'utf8')
const audioPackage = JSON.parse(await readFile(resolve(root, 'node_modules/wavesurfer.js/package.json'), 'utf8'))
const audioCredits = ['WaveSurfer.js ' + audioPackage.version, 'SPDX: BSD-3-Clause',
  'Used in: website audio players', 'Notice source: https://github.com/katspaugh/wavesurfer.js/blob/' + audioPackage.version + '/LICENSE', '',
  (await readFile(resolve(root, 'node_modules/wavesurfer.js/LICENSE'), 'utf8')).trimEnd()].join('\n') + '\n'
const fontCredits = ['Host Grotesk', 'SPDX: OFL-1.1', 'Used in: website page titles', 'Notice source: https://github.com/Element-Type/HostGrotesk/blob/main/OFL.txt', '',
  (await readFile(resolve(root, 'LICENSES/HOST_GROTESK_OFL.txt'), 'utf8')).trimEnd()].join('\n') + '\n'
const site = await renderPlatformNotices(root) + '\n' + '='.repeat(72) + '\n\n' + notices + '\n' + '='.repeat(72) + '\n\n' + await renderVendorNotices(root)
  + '\n' + '='.repeat(72) + '\n\n' + usbCredits
  + '\n' + '='.repeat(72) + '\n\n' + audioCredits
  + '\n' + '='.repeat(72) + '\n\n' + fontCredits
for (const [relativePath, content] of [
  ['sdk/octabam/licenses/' + NOTICE_NAME, notices],
  ['public/licenses/' + NOTICE_NAME, site],
  ['public/licenses/' + NOTICE_PAGE, renderLicensePage(site)],
]) {
  const path = resolve(root, relativePath)
  if (write) {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  } else if (await readFile(path, 'utf8') !== content) {
    throw new Error(relativePath + ': licence notices are stale. Run npm run licenses:generate.')
  }
}
console.log('Full component notices, module SPDX declarations and distribution copies verified.')
