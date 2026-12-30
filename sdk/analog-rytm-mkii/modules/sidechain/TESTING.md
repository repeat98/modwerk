# Sidechain Shaper — test report

## 0.1.0-experimental

Builds were linked locally against the developer's own OS 1.74 file (never committed) with the Modwerk base `modwerk-base-analog-rytm-mkii-dev-3b04c124` and booted from RAM over USB (`rytm_link.py ramboot`); nothing was written to flash.

### On the unit (developer's reports, December 2026)

All results below are as reported by the developer, chevyone, on their own Analog Rytm MKII.

- SCD6 to SCD9: the tracks pump with KEY at OFF and with a key track; the shapes for SHAPE, SYMMETRY, SMOOTH and PHASE match the agreed drawings (screenshots of the page taken over the link).
- SCDF: trig LEDs show the picked tracks full, the others dim, the key blinking; lists for INV and KEY take a row only with YES or the knob's press.
- SCDF: a muted or silent key leaves every track at its normal level; the key track never pumps.
- SCDH, SCDI: a digital noise heard with trig 13 on was the input added at 16 bits; at 19 bits behind a gate the input is clean (reported).
- SCDM (commit 8e2b459fc): the page no longer draws over SETTINGS or PROJECT; it stays in sight under MUTE, CHRO and a held PLAY, where the trigs are stock's.
- SCDM: settings saved with the project come back the same after reloading it, and after a power cycle and a new RAM boot.

### Load and memory (SCDN, 5 Dec 2026, read over the link)

- The base's audio load, half-second windows, a pattern playing: no track picked 39.6 % mean, 46.4 % peak window; SD and CH picked, KEY at OFF, 44.9 % and 50.7 %. So about 5 % of the block while tracks are picked.
- Memory: the base alone leaves 3,688,332 bytes of the shared mod area, the base with this package 3,677,304: 11,028 bytes.

### Project storage (SCDQ, 5 Dec 2026)

The settings moved from the kit to the project scope (review on #2649: 57 of the kit's 64 bits left no room beside the send-bus base's 62 or Improved FX Routing's 31). Linked with Modwerk's linker on stock OS 1.74: beside CHORUS on the send-bus base (9e3a63be) and beside Improved FX Routing on the plain base (1ff3ad57), both link, the module's 57 bits in project storage. CHORUS and Improved FX Routing together do not link with or without this module (93 kit bits on a 64-bit kit). The scripted case passes on rytm-emu with SCDQ; on the unit the project-storage packages ran as SCPK and SCPL (below).

### The shipped package on the unit (SCPK, 5 Dec 2026)

SCPK: the Modwerk development base 3b04c124 with the committed package 235ef68c… (settings in project storage), linked on the developer's stock OS 1.74, image SHA-256 8466400c…, RAM boot on chevyone's Analog Rytm MKII.

- The scripted case `sidechain-page` (step 7): passes twice in a row on the unit. A first try reached COMP: the FX track was left on the compressor page, so two AMP taps stepped to SC SHAPER and back; the case now presses FLTR first.
- MAIN level, the case `sidechain-dac-level` (transport stopped, KEY OFF, so the shape's gain is unity): SD by MIDI with no track picked, peak -21.76 dBFS, rms -41.94; with SD picked, through the DAC, peak -21.45, rms -41.87. The DAC route matches the analog bus within 0.31 dB.
- By hand, reported by the developer: STOP while tracks are ducked brings them back to their level; a tempo change and a pattern at another speed keep the pump in time; a kit change keeps the pump; the project's settings survive a save, reload and power cycle. All correct.
- After these runs PHASE's default became 127 (kept as 127 - PHS; the same shape as 0): the package after it is 0.1.0's release package, built from the same source with that one change, run on the emulator and the host tests.

### The release package on the unit (SCPL and SCNB, 6 Dec 2026)

- SCPL: the Modwerk development base 3b04c124 with the release package 563defe2… (PHASE at 127), image SHA-256 a0448122…, RAM boot. The scripted case `sidechain-page` (step 7) passes twice in a row on it, after its references were recorded on it and checked by eye.
- SCNB: the voices development base d90eb8a9 with Compressor Preview 1.1.0, Main RMS 1.0.0, Improved Comp 0.1.0, DICE LOCK 0.1.0, HH ALLOY 0.1.0 and this release package, image SHA-256 db436500…, RAM boot. Read over the link: on the FX track AMP steps COMP, Compressor Preview, SC SHAPER and back to COMP, each page alone on the screen. By hand, reported by the developer: Compressor Preview's FUNC keys work on its page and do nothing on SC SHAPER; the compressor page with Main RMS and Improved Comp as before; DICE LOCK's knob + LEVEL opens nothing on SC SHAPER and the knobs behave; HH ALLOY ducks when picked and plays at its level when not. "Everything runs like magic."

### On a computer

`tests/host_test.c` checks the shape (default, SHAPE, SYMMETRY, SMOOTH, OFFSET, INV), the rates, MIX, the tempo arithmetic, the sequencer phase and the hit detector. Green again on 5 Dec 2026 with the 1/32 rate (built with Xcode's clang, `xcrun --sdk macosx clang`; the Command Line Tools' linker refused the SDK).

### Test procedure

A first run of `npm run test:procedure -- sidechain` (revision 6ed70511, 5 Dec 2026) stopped at step 1: `module:doctor` asked for this very record. The run below is the second. Its unit steps (6, 7 and 10) did not run under the runner; step 7, the scripted case, was run by hand on the unit with `rytm_test.py unit` on SCPK and on the release package SCPL (above), twice each, and steps 9 and 11-12 by hand (load, DAC level, the author's own play).

#### Test procedure: sidechain 0.1.0-experimental, 2026-12-05

Build: revision `6ed70511af58` with uncommitted changes, package `sidechain.syx` SHA-256 `add9540e5b19718331f8d9d8d099f34732e1e798f1ed4d143f9c0cd9e255e32b`. `npm run test:procedure -- sidechain --no-unit --stock '<stock folder>/Analog-Rytm_MKII_OS1.74.syx' --elemod ~/.modwerk/sidechain/base/modwerk-base-analog-rytm-mkii-dev-3b04c124.elemod --label SCDP --emu ~/.cache/modwerk-upstream/rytm-emu/target/release/dtboot`, 96 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- sidechain` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: modules:compat compares the Octatrack's modules only; Analog Rytm MKII has no gate beside every other module yet: its link refuses two modules on one site, so link the image beside the modules it must work with |  |  |
| 3 | Name the build | host | passed | `node scripts/link-image.mjs --stock '<stock folder>/Analog-Rytm_MKII_OS1.74.syx' --version SCDP --out $TMPDIR/modwerk-procedure/sidechain-2026-12-05-6ed70511/sidechain.syx --elemod ~/.modwerk/sidechain/base/modwerk-base-analog-rytm-mkii-dev-3b04c124.elemod --module analog-rytm-mkii:sidechain` | logs/03-build.log |
| 4 | DSP cost model | contract | not run: the DSP cycle scan models the Octatrack's DSP only |  |  |
| 5 | Emulator rehearsal (emulator) | emulator | passed | `python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_test.py emu $TMPDIR/modwerk-procedure/sidechain-2026-12-05-6ed70511/sidechain.syx sdk/machines/analog-rytm-mkii/tools/cases/sidechain --emu ~/.cache/modwerk-upstream/rytm-emu/target/release/dtboot --out $TMPDIR/modwerk-procedure/sidechain-2026-12-05-6ed70511/emulator` | logs/05-emulator.log |
| 6 | Read the unit | unit | not run: left alone with --no-unit | `python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_link.py ident` |  |
| 7 | Scripted unit pass | unit | not run: left alone with --no-unit | `python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_link.py ramboot $TMPDIR/modwerk-procedure/sidechain-2026-12-05-6ed70511/sidechain.syx --label SCDP`<br>`python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_test.py unit sdk/machines/analog-rytm-mkii/tools/cases/sidechain --label '<the flashed label step 6 reads>' --image $TMPDIR/modwerk-procedure/sidechain-2026-12-05-6ed70511/sidechain.syx --allow-state-change --out $TMPDIR/modwerk-procedure/sidechain-2026-12-05-6ed70511/unit` |  |
| 8 | Soak | unit | not run: no soak for Analog Rytm MKII yet (scripts/octatrack-soak.mjs drives the Octatrack) |  |  |
| 9 | Cost on the unit | unit | not run: no price on the unit for the Rytm yet: read the audio load (core_audio_load, the base's CPU reading) with and without the change by hand, and record both |  |  |
| 10 | Put back | unit | not run: left alone with --no-unit | `python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_link.py ident` |  |
| 11 | Agent by hand | unit | to do |  |  |
| 12 | Submitter's own stage | unit | to do |  |  |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A menu (GLOBAL, SETTINGS, PROJECT) over the page, AMP pressed under it | the page draws from ev_draw after stock's compose | the case `sidechain-page` on SCPL (unit) and rytm-emu; by hand on SCDM | passed |
| MUTE, CHRO, held PLAY over the page | mode views sit above the page; the trig keys are theirs there | by hand on SCDM | reported working by the developer |
| STOP while ducked, a tempo change, a pattern at another speed, a kit change | the curve follows the sequencer; settings are per project | by hand on SCPK | reported working by the developer |
| MAIN through the DAC against the analog bus | every voice leaves the analog bus while a track is picked | case `sidechain-dac-level` on SCPK | pass: within 0.31 dB |
| KEY's and INV's lists: NO leaves them unchanged | a list that took a row on a turn changed the sound by surprise | the case `sidechain-page` on SCPL (unit) | passed |
| Project save and reload, a power cycle | the settings live in project storage | by hand on SCPK | reported working by the developer |
| A muted or silent key | the shape's end could leave the tracks ducked | by hand on SCDF | reported working by the developer |
| AUDIO IN picked with nothing plugged in | the input's floor went into the mix | by hand on SCDI | clean, reported by the developer |
| Beside Compressor Preview, Main RMS, Improved Comp, DICE LOCK and HH ALLOY | the COMP page key, its view's slots and voice routing are shared | SCNB on the unit, by hand and over the link | reported working by the developer; AMP order read over the link |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Not tested on a unit: left alone with --no-unit.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").


### Not tested

- Two sets of different modules than SCNB's, and the send-bus base on the unit (CHORUS beside it was linked, not played).
- MIDI, scenes and recording with it, beyond the author's own play.
