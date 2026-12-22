# CX OSC

Version 0.2.0-experimental · by @ilia-murzinov · experimental (author MKII USB trials).

## Overview

CX OSC is a Buchla-flavoured complex oscillator on a FLEX track: two-operator FM,
sine wavefolder, CAR/MOD morph, index decay, SYMM skew, and modulator feedback.
It is mono (stock LFO page, no VOIC/CHRD). Part signature is **CX**, 1.

Upstream engine and pages come from [octabam](https://github.com/sambanks/octabam)
`modules/cxosc` pinned at `256bcf4b` (26 Nov 2026 main). Tim Hastie's FM SYNTH
lineage and Modwerk's FM Synth chooser hooks are in the NOTICE chain; Ilia's CX
knobs and morph path are in the octabam module.

Since 0.2.0 the oscillators, morphs and wavefolder run on the audio DSP. The ColdFire still handles notes, pitch,
envelopes, slews and saved Parts and sends the voice to the DSP once a frame. In emulators the two renderers stay
within three steps of 65,536. It has not run on a unit yet. The engine needs Modwerk base 0.8.11 over USB. When it is
not available for a moment, the ColdFire renders and the note continues. When a Part has no DSP room for another CX
OSC track, the base keeps that track silent and shows DSP FULL. Beside FILTER and DELAY on every track, four CX OSC
tracks fit on tracks 1 to 4 and three on tracks 5 to 8. The base books each at 518 cycles a sample until a unit
reading replaces the emulator's count. See [TESTING.md](TESTING.md) for the comparison.

## Controls

See the [Octabam CX OSC sound and control reference](https://ilia-murzinov.github.io/octabam/reference/modules/cxosc.html) for the full PLAYBACK / SETUP map (PTCH,
RATO, INDX, FINE, FOLD, MIX, CAR, MOD, DEC, SYMM, FDBK, PWM).

## Usage

Assign CX OSC on a FLEX track. The submitter reports successful coexistence with FM Synth.

## Quick tutorial: CX OSC on a FLEX track

1. Sync or trial CX OSC. The submitter reports it works beside FM Synth.
2. FUNC+SRC on a FLEX track, pick CX OSC, press YES. Part signature reads CX.
3. PLAYBACK: PTCH RATO INDX FINE FOLD MIX. SRC SETUP: CAR MOD DEC SYMM FDBK PWM.
4. Trig the track and tune knobs. Additional CX OSC tracks depend on available capacity; the 12 December unit run played three and refused more under load.

Double-tap the track key for PLAYBACK; the stock LFO page lists CAR/MOD/SYMM/FDBK/PWM as PMTR destinations 30-34.

## Compatibility and limitations

- Declared conflicts with **SYNTH MACHINE** and
  **BLACKPYRAMIDS_303**: same machine-list and MIDI hook families as on octabam.
- Additional CX OSC tracks depend on available capacity. The 12 December unit run
  played CX OSC on T1–T3 and refused further picks under load. The submitter also
  reported CX OSC and FM Synth playing together on base 0.8.6.
- Octabam **HOOKS** chaining beside ANALOG BD / OCTA303 is out of scope: each
  Modwerk module stands alone (`ot_machines`).

## Tests and measurements

CX OSC's USB package contributes `cx_machine` and `cx_machine_start` at order
45. It subscribes to the Octatrack base's FM take hooks 69–90; `machine-ports.json`
owns those replacements, while the standalone manifest retains its card-build
detours. The base also rests unused FM take hooks, so the recorded at-rest cost
depends on base 0.8.6 or newer.

The 4 December 2026 frame-cost run measured package
`24712ac8509ece68048eff8ea503ea90e15b7643649d880e01a227c5ce701fce` on an MKII
running OS 1.40C and a RAM twin of base 0.8.7. It read +0 frame at rest and
101.5% for the first instance on a medium pattern. The owner waived the
release-cost gate for this exact version; see `evidence/frame-cost.json` and
`sdk/approvals/cx-osc-build-approval.json`.

Earlier USB trial, stress run and LCD captures are recorded in `TESTING.md` and
`evidence/`. The submitter reports FM Synth coexistence, clean listening, and
successful Keep and power-cycle persistence. MIDI chromatic input is submitter-reported working; loader recovery, DSP admission, and Part/project save/reload are also submitter-reported passed. The 13 December run used package `24712ac8…` on released base 0.8.6 `e05aee5b…`; MCP confirmed both modules after Keep and a physical power cycle.

## Authorship and licences

- `upstream/cxosc/NOTICE`, `LICENSE-TIM`, and octabam `THIRD_PARTY.md` row.
- Modwerk packaging: MIT, same terms as other octabam ports.

## Screens and audio

MKII panel captures (base 0.8.2 dev twin, 27 Nov 2026):

![Machine list with CX OSC](media/ot-location.png)

![SRC SETUP knobs](media/ot-src-setup.png)

![PLAYBACK knobs](media/ot-playback.png)

MIDI, loader recovery, DSP admission, and Part/project save/reload passed per submitter report; see `TESTING.md`.
