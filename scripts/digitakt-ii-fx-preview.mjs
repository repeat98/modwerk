// SPDX-License-Identifier: GPL-3.0-or-later
// Generate an isolated catalogue for vite build --mode dt2-preview. No OS or
// development base is read or served. Each package is produced by the real linker.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPackages, runtimeEffects } from './digitakt-ii-fx-packages.mjs'
import ot from '../src/catalog/module-documents.json' with { type: 'json' }

// The instrument controls and ranges come from the effect. The Octatrack
// catalogue supplies the common names and families.
const copy = {
  FUZZ: ['Shape a fuzz pedal with four voicings and a sputtering decay.', 'Choose SUST for long sustain or OCTV for an octave up. Turn SPUT to break up the tail.'],
  MACK: ['Drive the input stage of an Airwindows mixing desk emulation.', 'Push TRIM until the peaks round off, then lower PAD to compare at the same volume.'],
  PHAS: ['Sweep a phaser with 4, 6, 8 or 12 stages and feedback of either sign.', 'Choose the stage count in Setup. Set the sweep free or lock it to the pattern with SYNC.'],
  FLNG: ['Sweep a delayed copy through the dry signal with a through-zero flanger.', 'Set the centre with MAN and the width with DEP. Use SYNC to follow the track speed.'],
  TRNS: ['Punch up drum hits or soften their attack without setting a threshold.', 'Adjust ATCK to shape the onset. Turn SUST to lengthen or tighten the tail.'],
  V160: ['Compress a part with a VCA model that responds to the level of the music.', 'Set the threshold and ratio, then match the level with OUT. Attack and release follow the signal.'],
  FT76: ['Drive a fast FET peak limiter and choose how quickly it releases.', 'Select a ratio and push INPT. Use OUTP to compare the compressed signal at the same level.'],
  RESO: ['Turn a short hit into a ringing chord with eight tuned partials.', 'Pick a type and voice count in Setup. Set the chord and pitch, then lengthen the decay.'],
  TCMB: ['Tune a comb filter by note and fine pitch.', 'On an insert, raise MIX to hear the comb. Set PTCH and FINE to the key of the pattern. Raise FB for longer ringing and lower LP to darken it.'],
  VIBR: ['Add a gentle pitch wobble, a two-note trill or a stepped random sweep.', 'Choose a shape in Setup. Set the depth in cents and smooth the transitions with SLEW.'],
  LOF2: ['Combine a ring modulator or frequency shifter with sample-rate and bit reduction.', 'Pick a mode and range in Setup. Raise MIX on an insert to hear FREQ change the tone. SRR and BRR work even at MIX 0.'],
  SCAT: ['Repeat slices of a track in a seeded 16-step cycle.', 'Raise DENS to hear more repeats. Change SEED for a different pattern. Set the slice size with SIZE, then try REV or SWAP in FX Setup.'],
  MVRB: ['Play 225 Midiverb, Midiverb II and Midifex programs.', 'Select MV1, MV2 or FEX with BANK. Turn PROG to choose a program. For a grainy fade, try raising LEVL and lowering the return to match. Start at 64 or back off towards 32 if loud notes crunch.'],
  AIRC: ['Widen a send with Chris Johnson’s Airwindows Chorus.', 'Set the speed and range, then use DEP to bring in more movement. Only one send can use Air Chorus at a time.'],
}

// The short guide also appears after download. Use the insert layout for the first example
// whenever possible. A send pins MIX fully wet and the Chorus page moves its sixth knob to D.
const firstListen = {
  FUZZ: ['a bass note', 'Turn B (DIST) from 16 to 96. Listen for a rougher edge as the note sustains.'],
  MACK: ['a snare', 'Lower C (PAD) to 32 first. Raise B (TRIM) from 13 to 26 and listen for the peaks rounding off.'],
  PHAS: ['a sustained chord', 'Raise C (DEP) from 0 to 96. Listen for a hollow sweep through the chord.'],
  FLNG: ['a sustained chord', 'Move C (DEP) from 0 to 96. Listen for the delayed copy sweeping across the original.'],
  TRNS: ['a snare', 'Raise B (ATCK) from 0 to 8. Listen for a sharper hit at the start of each snare.'],
  V160: ['a drum loop with loud and quiet hits', 'Lower B (THRS) from 96 to 48. Listen for the louder hits getting quieter.'],
  FT76: ['a drum loop', 'Set C (OUTP) to −12. Turn B (INPT) from −16 to 16. Listen for the loudest hits flattening out.'],
  RESO: ['a short click', 'Raise D (DCAY) from 24 to 88. Listen for the chord ringing between clicks.'],
  TCMB: ['a short click', 'Raise H (MIX) from 0 to 80 to hear a pitched ring. At 0 you hear only the original click.'],
  VIBR: ['a sustained note', 'Raise C (DEP) from 0 to 64. Listen for the pitch bending above and below the note.'],
  LOF2: ['a sustained note', 'Set B (FREQ) to 56 and raise C (MIX) from 0 to 80. Listen for a metallic tone joining the note.'],
  MVRB: ['a short hit', 'Set F (BANK) to MV1 and B (PROG) to 28. Raise H (MIX) from 0 to 80 to hear the tail.'],
  SCAT: ['a drum loop', 'Raise C (DENS) from 0 to 112. Listen for more slices repeating in the loop.'],
}

function firstSteps(doc) {
  if (doc.tag === 'AIRC') return [
    'Start with a sustained chord routed to Chorus. Press FUNC + FX, select Chorus and press YES. Choose AIR CHORUS and press YES.',
    'Press PLAY and raise D (DEP) from 0 to 96. Listen for movement in the returning chord.',
    'Press STOP. To restore the original chorus, press YES on the Chorus page, choose CHORUS and press YES.',
  ]
  const [sound, move] = firstListen[doc.tag]
  return [
    'On a track with ' + sound + ', double-tap FX. Choose ' + doc.name + ' and press YES, then NO to return to the FX page.',
    'Press PLAY. ' + move,
    'Press STOP. To replace the insert with the stock effects, double-tap FX, choose Default and press YES, then NO.',
  ]
}

export function previewDocument({ doc, folder }, row) {
  const original = ot.modules.find(item => item.id === folder)
  const { name, presentation } = original
  // Use the reviewed credits once the effect has a module page.
  const manifest = new URL('../sdk/digitakt-ii/modules/' + folder + '/modwerk.module.json', import.meta.url)
  const published = existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) : null
  const [summary, overview] = copy[doc.tag]
  const setup = doc.setup.some(Boolean)
  const insert = 'Double-tap FX, select ' + doc.name + ' with UP or DOWN and press YES. ' +
    (setup ? 'Adjust the setup controls here. ' : '') + 'Press NO to return to the FX page for the main controls.'
  const send = 'Press FUNC + FX, select a send with UP or DOWN and press YES. Choose ' + doc.name + ' and press YES to return to the send page.' +
    (setup ? ' Press YES again for the setup controls.' : '')
  const steps = doc.sendOnly ? [send] : doc.trackOnly ? [insert] : [insert, send]
  const controls = [...doc.main, ...doc.setup].flatMap((knob, i) => {
    if (!knob) return []
    const k = i % 6, track = 'BCDFGH'[k], bus = 'ABCEFG'[k]
    const placement = i >= 6 ? 'Setup knob ' + track
      : doc.trackOnly ? 'FX knob ' + track : [!doc.sendOnly && 'FX knob ' + track, knob.label === 'MIX' ? 'fixed fully wet on sends' : 'send knob ' + bus + (k === 5 ? ' (D on Chorus)' : '')].filter(Boolean).join(' · ')
    // The page expects a label index or a displayed number. The engine stores a seven-bit position (mk2/fx.h).
    const value = knob.words ? Math.floor(knob.initial * knob.words.length / 128)
      : knob.kind === 'bipolar' ? knob.initial - 64 : knob.initial
    return [{ name: knob.name + ' (' + knob.label + ')', doc: placement, default: value, labels: knob.words ?? null }]
  })
  const { first, each } = doc.price
  const version = row.version
  const limitations = ['A kit can save four distinct effects in eight slots. An insert takes one slot and a send takes two.']
  if (doc.tag === 'SCAT') limitations.push('Track inserts only. Each track captures up to one second in mono. Playback follows track speed and note triggers. Swing and the pattern position still need verification.')
  if (doc.tag === 'MVRB') limitations.push('Two instances can run across tracks and sends. Play the first for about five seconds so the unit can measure the load. With MVR1 on Delay and MVR2 on Reverb, H sends the first to the second.')
  return {
    schemaVersion: 3, id: folder, machine: 'digitakt-ii', name, version, category: 'effects', exclusive: false,
    author: published?.author ?? original.author, maintainers: [],
    presentation: { label: doc.tag, family: presentation.family, summary, overview,
      highlights: [doc.sendOnly ? 'Send only' : doc.trackOnly ? 'Track insert only' : 'Track insert or send', 'Assignments and settings follow the kit.'], usage: firstSteps(doc) },
    access: { location: doc.sendOnly ? 'FUNC + FX → YES' : doc.trackOnly ? 'Double-tap FX → YES' : 'FX Setup or FUNC + FX → YES', steps, screenshots: [] },
    controls, compatibility: { releases: ['1.17'], requires: [], conflicts: [], limitations },
    platform: { kind: 'elemod', core: '1.1', build: 'effect.json', events: [], claims: [] }, patchSites: {},
    resources: { memoryBytes: row.bytes, fastBytes: null, load: { method: 'unmeasured',
      display: 'Provisional DSP cost of ' + first + ' cycles for the first instance' + (doc.sendOnly ? '' : ' and ' + each + ' for each additional insert'),
      conditions: 'Hardware timing and listening checks are pending.' } },
    evidence: { tier: 'none', moduleVersion: version, sourceSha256: null, reports: [], hardware: null, verifiedBy: null },
    tests: { report: 'effect.json', summary: 'Development package. USB transfer, playback and persistence still need verification on a Digitakt II.' },
    license: published?.license ?? { spdx: doc.tag === 'MVRB' ? 'MIT AND LicenseRef-Alesis-Programs' : doc.license, file: 'LICENSE', declaration: doc.tag === 'MVRB' ? doc.license + ' ' + doc.credits : doc.credits }, media: [],
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = 'node_modules/.cache/dt2-fx'
  const packages = await buildPackages(root)
  const modules = runtimeEffects().map((effect, i) => previewDocument(effect, packages[i]))
  const images = Object.fromEntries(packages.map(row => [row.id, readFileSync(join(root, row.path)).toString('base64')]))
  writeFileSync(root + '-preview.json', JSON.stringify({ modules, images, packages }))
  console.log('Digitakt II preview contains ' + packages.length + ' USB engines.')
}
