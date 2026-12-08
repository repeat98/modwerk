// Screenshot captions teach a first task in a sentence or two (docs/MODULE_UI_CAPTURES.md#write-a-short-screenshot-walkthrough).
// The module page lists every control under Controls & defaults and sets every all-caps word as a key label, so a caption that
// lists controls, runs long or carries capture notes reads as a row of boxes and teaches nothing.
import { MODULE_MEDIA_GUIDES } from '../src/catalog/module-media-guides.ts'

export const CAPTION_MAX_WORDS = 30
const LABEL = String.raw`\b(?=[A-Z0-9]{2,}\b)[0-9]*[A-Z][A-Z0-9]*\b`
// Labels listed one after another are an inventory once one list holds four ("DIST, TONE, VOL and MIX") or a list of three comes
// with more ("SPD, DEP and SLEW above WID and MIX"): Controls & defaults already has them. A control's values ("EVEN, RAND or FILL")
// and keys pressed together ("SCENE and FUNC", "FX1 or FX2") are fine.
const LABEL_RUN = new RegExp(`${LABEL}(?:(?:, |,? and |,? or )${LABEL})+`, 'g')
const SEPARATOR = /, |,? and |,? or /
const CAPTURE_NOTE = /\b(emulator|fixture|regression|capture|issue #?\d+|not (?:measured|validated|tested))\b/i

/** What keeps one caption from teaching; [] when it reads as a short instruction. */
export function captionProblems(caption) {
  const problems = []
  const words = caption.trim().split(/\s+/).length
  if (words > CAPTION_MAX_WORDS) problems.push(words + ' words (at most ' + CAPTION_MAX_WORDS + ')')
  const runs = [...caption.matchAll(LABEL_RUN)].map(match => match[0])
  const sizes = runs.map(run => run.split(SEPARATOR).length)
  const longest = Math.max(0, ...sizes), total = sizes.reduce((sum, size) => sum + size, 0)
  if (longest >= 4 || (longest === 3 && total >= 5)) problems.push('lists controls ("' + runs.join('", "') + '")')
  const note = caption.match(CAPTURE_NOTE)
  if (note) problems.push('carries a capture or test note ("' + note[0] + '")')
  return problems
}

/** The captions the module page shows (the website guide when it covers this version), with what is wrong in each. */
export function screenshotCaptionProblems(id, version, media = []) {
  const guide = MODULE_MEDIA_GUIDES[id]
  const shown = guide?.version === version ? guide.screenshots : media.filter(item => item.caption && item.kind !== 'thumbnail' && /\.(png|jpe?g|gif|webp)$/i.test(item.path ?? ''))
  return shown.map(item => ({ path: item.path, problems: captionProblems(item.caption) })).filter(item => item.problems.length)
}

/** A doctor line for the module's screenshot captions. */
export function captionLine(id, version, media) {
  const bad = screenshotCaptionProblems(id, version, media)
  if (!bad.length) return { state: 'ok', name: 'captions', detail: 'screenshot captions are short instructions' }
  return {
    state: 'fail', name: 'captions',
    detail: bad.map(item => item.path.replace(/^media\//, '') + ': ' + item.problems.join(', ')).join('; '),
    fix: 'one or two sentences per screenshot: where to go, the two or three controls that matter, one thing to try (docs/MODULE_UI_CAPTURES.md#write-a-short-screenshot-walkthrough)',
  }
}
