// SPDX-License-Identifier: GPL-3.0-or-later
import type { Built, Output } from '../elektron/builder-protocol.ts'
import { sha } from '../elektron/bytes.ts'
import type { Facts } from '../elektron/syx-container.ts'
import type { PreflightFacts } from './digi-preflight.ts'

type File = Pick<Output, 'name' | 'data'>
export type Dt2BuildSummary = { bytes: number; sha256: string; flash_end: string; headroom: number; untouched: string[] }

/** The worker only saw the controller build. Replace its file and manifest together after both
 * verifiers have checked the final image. The symbol map still describes the same controller. */
export function replaceDt2Image(image: File, manifest: File | undefined,
  { output, facts, verified }: { output: Uint8Array; facts: Pick<PreflightFacts, 'buildSha256' | 'flashHeadroom' | 'unchangedSections'>; verified: Facts }): Dt2BuildSummary {
  const identity = { bytes: output.byteLength, sha256: facts.buildSha256 }
  const untouched = ['sections ' + facts.unchangedSections.join(', ') + ', byte for byte']
  if (manifest) {
    const report = JSON.parse(new TextDecoder().decode(manifest.data))
    // verify() compared the sound chip against the planned replacement. Only preflight
    // compared each section against the original OS, so use its list for the stock flags.
    const sections = Object.fromEntries([...verified.sections].map(([id, section]) =>
      [id, { ...section, stock: facts.unchangedSections.includes(Number(id)) }]))
    Object.assign(report.output, verified, identity, { sections, untouched })
    const data = new TextEncoder().encode(JSON.stringify(report, null, 1))
    Object.assign(manifest, { data: data.buffer, bytes: data.byteLength, sha256: sha(data) })
  }
  Object.assign(image, identity, { data: output.slice().buffer })
  return { ...identity, flash_end: verified.flash_end, headroom: facts.flashHeadroom, untouched }
}

export function finishDt2Report(result: Built, summary: Dt2BuildSummary) {
  Object.assign(result, summary)
  result.log = result.log.map(([time, line]) => [time, line.startsWith('verified:') ? 'Controller build ' + line : line])
  result.log.push([result.seconds, 'Final image with sound chip verified: ' + summary.untouched.join('; ') +
    '; flash ends ' + summary.flash_end + ' (' + summary.headroom + ' bytes spare)'])
}
