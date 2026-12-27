// Hosted base images (docs/HOSTED_BASES.md): Octatrack and Digitakt II without the musician's own OS file. An image counts
// only when its identity is the one this site publishes for the layout and its bytes match an independent release digest;
// the unit's IDENTIFY then confirms the identity once it runs.
// The stock OS files (`stock: true`) let every machine build without the musician's own file.
import type { HostedBase, HostedBaseManifest } from '../../server/base-images'
import { api, apiFetch } from '../community/api'
import { baseLayout, buildLayout, type BaseLayout } from '../engine/elekloader/base-variants'
import { approvedImage } from '../engine/elekloader/hosted-pins'
import { STEP_IDENTITIES } from '../engine/elekloader/base-step'
import type { BaseImage } from '../components/BaseInstallDialog'

let manifest: Promise<HostedBase[] | undefined> | undefined
/** Share concurrent reads. Only a valid index (including an empty one) lasts for the page. */
function hostedIndex() {
  const unavailable = () => { manifest = undefined; return undefined }
  return manifest ??= api<HostedBaseManifest>('/bases').then(value =>
    Array.isArray(value?.images) && value.images.every(image => image && typeof image === 'object') ? value.images : unavailable(), unavailable)
}
export const hostedBases = async () => await hostedIndex() ?? []

/** The hosted Octatrack image the site would build for this layout, if one is hosted. */
export function hostedOctatrackEntry(images: readonly HostedBase[], layout?: BaseLayout, step = false) {
  const wanted = buildLayout(layout, step)
  return images.find(image => approvedImage(image) && !!image.step === step && image.layout === wanted &&
    image.identity === (step ? STEP_IDENTITIES[wanted] : baseLayout(image.identity) === wanted ? image.identity : undefined))
}

export async function hostedOctatrackBase(layout?: BaseLayout, step = false): Promise<BaseImage> {
  const entry = hostedOctatrackEntry(await hostedBases(), layout, step)
  if (!entry) throw new Error('Modwerk has no prebuilt base for this yet. Choose your own OS 1.40C file instead.')
  const response = await apiFetch('/bases/octatrack/' + entry.identity)
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'Sign in with a verified account to download the prebuilt base.' : 'The prebuilt base did not download. Try again, or choose your own OS 1.40C file.')
  const buffer = await response.arrayBuffer()
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), byte => byte.toString(16).padStart(2, '0')).join('')
  if (buffer.byteLength !== entry.size || sha256 !== entry.sha256 || !approvedImage({ ...entry, sha256, size: buffer.byteLength })) throw new Error('The prebuilt base arrived damaged. Try again, or choose your own OS 1.40C file.')
  return { buffer, sha256, base: entry.identity }
}

// Digitakt II uses the exact package identity, OS profile and linked SYX pin.
// A stock image, a different base or a corrupt copy can never fill this slot.
export async function hostedDigitaktIIBase(): Promise<ArrayBuffer | undefined> {
  const { DT2_HOSTED: pin } = await import('../engine/elektron/dt2-base-catalog')
  const images = await hostedIndex()
  if (!images) throw new Error('Modwerk couldn’t load the list of prebuilt bases.')
  const entry = images.find(image => image.machine === pin.machine && image.identity === pin.identity && !image.stock && !image.step)
  if (!entry) return undefined
  if (entry.os !== pin.os || entry.sha256 !== pin.sha256 || entry.size !== pin.size)
    throw new Error('The hosted Digitakt II base does not match this installer.')
  const { requireBuildAccount } = await import('../community/member-access')
  await requireBuildAccount()
  const response = await apiFetch('/bases/' + pin.machine + '/' + pin.identity)
  if (!response.ok) throw new Error('The prebuilt Digitakt II base did not download.')
  const bytes = await response.arrayBuffer()
  const { sha } = await import('../engine/elektron/bytes')
  if (bytes.byteLength !== pin.size || sha(new Uint8Array(bytes)) !== pin.sha256)
    throw new Error('The prebuilt Digitakt II base arrived damaged.')
  return bytes
}

/** The stock OS releases a machine builds from, oldest first, as the builder knows them. */
export type StockRelease = { version: string; sha256: string }

/** Modwerk's copies of a machine's stock OS files (docs/HOSTED_BASES.md), newest supported release first. Only a file
 * whose SHA-256 is one this site builds from counts. */
export function hostedStockEntries(images: readonly HostedBase[], machine: string, releases: readonly StockRelease[]) {
  return [...releases].reverse().flatMap(release => {
    const entry = images.find(image => image.stock && image.machine === machine && image.sha256 === release.sha256 && image.identity === release.sha256)
    return entry ? [{ ...entry, os: release.version }] : []
  })
}

/** Downloads one hosted stock OS file and checks its bytes against the manifest before anything reads it. */
export async function hostedStockFile(entry: HostedBase, signal?: AbortSignal): Promise<File> {
  const response = await apiFetch('/bases/' + entry.machine + '/' + entry.identity, { signal })
  if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'Sign in with a verified account to use Modwerk’s copy, or choose your own file.' : 'Modwerk’s copy did not download. Try again, or choose your own file.')
  const buffer = await response.arrayBuffer()
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), byte => byte.toString(16).padStart(2, '0')).join('')
  if (buffer.byteLength !== entry.size || sha256 !== entry.sha256) throw new Error('Modwerk’s copy arrived damaged. Try again, or choose your own file.')
  return new File([buffer], entry.file)
}
