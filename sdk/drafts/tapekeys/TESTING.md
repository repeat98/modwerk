# Tapekeys testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## The model and the engine

- `python3 test_reference.py`: 22 tests pass (5 December 2026): dry before the first trig, the trig at its exact
  sample, a split block the same as an unsplit one, the tape running out to exact silence (CUT and FADE), FADE slower
  than CUT, a retrig restarting the tape, the swell, the get-up starting flat and settling in tune, SPRD's notes flat
  and different, the offset kept inside the ring for every TAPE, mechanics silent at 0 and before the first trig, the
  thump then head noise, MIX 0 nearly dry, FX1 reading its own trig word and not FX2's.
- `python3 verify.py`: every gate passes. engine.asm is bit for bit the model in dsp_host: dry before any trig; one
  note running out (CUT and FADE, with and without the split at its sample); a long note at the most spread; trigs
  every 30 blocks with every knob swept (with and without the split); a trig every block; an FX1 slot reading its own
  word and ignoring FX2's; a knob word with LFO fraction bits; garbage state; two seeds. Silence in with MECH 0 is
  exact silence, a note's end is exact silence with MECH full, and on all four FX1 bases the guard sees no write
  outside the slot's 3,072 words. dsp_host has no per-block trig word, so verify.py wraps the engine in a fixture that
  writes the trig word on a schedule before each call; the engine's bytes are unchanged.
- Cost: 325 executed instructions a sample while notes play, 334 with a trig every block (about stock SPRING REV's worst; the record comes with the performance audit).
- The author's first trials (5 December 2026, package af219ba6, RAM twin 117eb07f): "The mechanics is cool, but the click at the beginning is a bit distracting". Changed: MECH is now only the running tape (head hiss plus a low rumble); the onset is CLIK, its own setup knob, a thunk through two low-passes that rises over about 3 ms instead of starting at its peak. Then (package 2252be8e): "Mech seems a bit noisy, I think thinking it would be a little noise with some more mechanical artifacts"; the author chose all four offered: the hiss 12 dB and the rumble about 8 dB down, and MECH now brings the motor's 48 Hz hum, a tick and a slight level wobble at each capstan turn, the tape's sparse scrape, and a clunk when the tape runs out. At MECH full the bed under a note is -42 dBFS RMS (was -34), its ticks peak about -30 dBFS, the clunk about -23 dBFS.
- Found while adding them: the engine's scrape test kept the noise word's sign in the accumulator's extension, so about half of all samples scraped (the model was right; verify.py caught it at 1 LSB); and the run-out cases rendered 0.54 s, shorter than their 1 s tape, so they never reached its end (now 2.2 s).
- Found while writing: MIX 127 let the dry through at -84 dB (now the tape alone), and the gate's fixtures shared one
  image file name in dsp_gate, so one case ran another's fixture (each fixture now names its own image).

## On the unit

### Test procedure: tapekeys 0.1.0-experimental, 2026-12-06

Build: revision `0f3c46f806b5`, package `tapekeys.mwrm` SHA-256 `fe5b9a6a8d8aa80cbe1f2440fb0137d9c7649c5ffd22c2349a89a3fb7e483c7d`. `npm run test:procedure -- tapekeys --package <run>/../tapekeys.mwrm --share /tmp/modwerk-share.sock --no-emulator --soak-pc-channel 11 --soak-auto-channel 11 --out <run>`, 581 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- --draft tapekeys` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: a draft is judged beside every other module by module:doctor --draft (its compatibility line, step 1) |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | passed | `node scripts/cycle-scan.mjs check` | logs/04-cost-model.log |
| 5 | Emulator rehearsal | emulator | not run: no emulator session: left out with --no-emulator |  |  |
| 6 | Read the unit | unit | passed: Part 1 on A01: working = saved, saved once so that RELOAD works at the end | `node scripts/device.mjs status --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs read --socket /tmp/modwerk-share.sock --out <run>/part-start.json`<br>`node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock` | logs/06-unit-read.log |
| 7 | Scripted unit pass | unit | passed | `npm run device:test -- --share /tmp/modwerk-share.sock --testing-entry <run>/device-test.md <run>/../tapekeys.mwrm` | logs/07-unit-pass.log |
| 8 | Soak | unit | passed: Part 1 on A01: back on A01 from A02, Part 1 on A01 reloaded; working = saved | `node scripts/device.mjs try <run>/../tapekeys.mwrm --seconds 420 --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-soak.mjs --seconds 120 --programs 0-3 --pc-channel 11 --auto-channel 11 --log <run>/soak.json`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/08-soak.log |
| 9 | Cost on the unit | unit | passed | `npm run device:price -- --share /tmp/modwerk-share.sock --out <run>/price.json --scene 'the bank, pattern and Part the unit was on, transport stopped (test:procedure)' --curve T1,T3,T6,T7 <run>/../tapekeys.mwrm` | logs/09-cost-unit.log |
| 10 | Put back | unit | passed: Part 1 on A01: nothing to put back; working = saved | `node scripts/device.mjs do inventory --socket /tmp/modwerk-share.sock`<br>`node scripts/octatrack-part-state.mjs restore --socket /tmp/modwerk-share.sock --start <run>/part-start.json` | logs/10-restore.log |
| 11 | Agent by hand | unit | passed: on fe5b9a6a, Tapekeys on T1 FX1, T2 FX2 and T5 FX1 at once (FX1 and FX2, both cores) while the pattern played: the defaults; END FADE, TONE 0, CLIK 127; TAPE 1s with SWEL, GTUP, SPRD and MECH at 127 and MIX 64 (notes running out every second); TAPE swept to 12s while playing. Health after each: 0 stalls, 0 errors, no crash, CPU 700-729. After STOP: stall none recorded, latest entry 44.7 us late (0 in the guard's window). The main and setup pages match the README; every label fits (TAPE, SWEL, GTUP, SPRD, MECH, MIX; CUT/FADE, TONE, CLIK). The sound not judged here (the author's stage; heard in four RAM trials). STOP, Part reloaded (working = saved), the trial rolled back | `device try`, `pick:`, `png:`, `health`, `stats`, `stall`, `late`, `reload` | media/ot-controls.png, media/ot-location.png, hand-setup.png, hand-main.png |
| 12 | Submitter's own stage | unit | to do: the author's Keep and power cycle on fe5b9a6a |  |  |

#### Edge cases for this change

Derive them from what the change touches and run each one (docs/TEST_PROCEDURE.md#edge-cases). A start, from the manifest and the changed files:

- an effect slot: FX1 and FX2, both DSP cores, eight instances at once; one edited while another plays (docs/MODULE_QUALIFICATION.md#essential-persistence-and-instance-checks--8-october-2026)
- persistence: saved in a Part, then a Part reload, a project reload and a power cycle; removed while a saved Part still names it (docs/OCTATRACK_MODULE_EDGE_CASES.md#copying-and-saving)
- the loader: install, replace, remove and Undo; a set the base refuses rolls back whole; the pool full; a trial that expires with a page open (docs/OCTATRACK_HARDWARE_TRAPS.md#dsp-loader-dynamic-dsp-code)
- DSP code: DSP FULL; both cores; the receiver window; pipeline stalls the instruction count hides (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)
- the USB link: USB unplugged mid-transfer; the host silent until the base rolls back; a reconnect (docs/OCTATRACK_HARDWARE_TRAPS.md#usb-and-ep0)
- load and admission: the pick at the 85 % line with the delays quiet and open; the guard counters while playing (docs/OCTATRACK_HARDWARE_TRAPS.md#coldfire-and-dsp-load)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| FX1 and FX2 on both cores | the ring sits in the slot's buffer; FX1's is 3,072 words | step 7 (six placed at once); step 11 (T1 FX1, T2 FX2, T5 FX1); verify.py's guard on all four FX1 bases | passed: no crash, stall or dropped frame; CPU 727, core 0 peak 769, core 1 peak 634 per mille |
| Notes running out while playing | the run-out, the return clunk and FADE every second | step 11: TAPE 1s, MECH 127, END FADE | passed: no stall or crash; the clunk's sound is the author's to judge |
| TAPE moved while a note plays | the head's room cap is drawn at the trig | step 11 (swept 1s to 12s); test_reference.py: the offset stays under every TAPE's cap | passed |
| Trig splits | stock splits calls at the trig's sample | verify.py with and without the split; test_reference.py: split = unsplit | passed in dsp_host |
| The frame-cost curve, playing | a DSP effect does no ColdFire work per frame | step 9: `device:price --curve T1,T3,T6,T7` | rest 0, first and each 3.5 points within the curve's run-to-run spread (T1 -2.6, T3 -3.3, T6 +3.5, T7 -2.5); empty and medium patterns admitted, longest frame 85.5 % |
| Persistence | knob bytes saved in the Part | step 12 | the author's stage |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

#### For the pull request

Tested on a unit: package fe5b9a6a8d8a, <model and OS>, test:procedure steps 6, 7, 8, 9, 10; the developer's stage <done or not yet>.
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Stock flows

Not tested.

## Performance

Not measured on a unit.

## Reported by the author after the Keep (package fe5b9a6a)

Reported by jrs1717 on the flashed base, one trig at the pattern's start and a long sample, while turning main and setup
knobs: "seems to be an issue with volume cutting out after changing values while playing with a play trig"; the sound
stayed silent through later trigs until stop and play.

Cause, as far as software can see it: the engine placed each trig by a count of the block's frames carried from call
to call. If the dispatcher's calls ever stop summing to 16 frames a block (a call left out, say), every later trig
falls outside its call and is missed; the note runs out once and stays silent, and only a restart of the sequencer
(where the count and the trig line up again) brings it back. Which event moved the count on the unit is not known.

Fixed: each call now places the trig by itself, from the dispatcher's a flag (a = 0: the block's first sub-block, from
frame 0; a = 1: the block's last frames, from 16 - n7), so nothing carries from call to call; a call with no frames
returns at once. test_reference.py: a block whose a = 0 call never came still finds its trig and the later ones; an
empty call. verify.py: every gate passes again, bit for bit.

The author tried that build (e5fb1d2c) in a RAM trial: it still cut out ("something is definitely wrong, but I can't
pinpoint it. Volume keeps cutting out"). Next suspect: the trig bit in only one of the block's two calls (the
finding says it is set in the trig's frame, not in which call), so a trig landing mid-block was missed by both
builds. Fixed: a latch fires each trig once, whichever calls carry its bit: at its sample in its call, at once when
already past, at the next call's start when it lands after this call. test_reference.py 24 pass (the bit in the first
call only, in the second only; one firing while the bit stays); verify.py bit for bit. Not yet tested on a unit.

