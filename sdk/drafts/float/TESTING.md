# FLOAT testing · 16 December 2026

Uncommitted computer preview on upstream e7fab8a06, Node 24, Zig 0.13.0, macOS arm64.
The document revision identifies the checkout baseline only. No device evidence is claimed.

- build.mjs exercises the compiled WebAssembly engine at 44.1 kHz. Checks include idle silence,
  all 232 shape round trips, rejected chords, release-first and oldest-note stealing, zero
  velocity, A4 frequency, maximum controls with cutoff changes, STOP and demo headroom.
- test-preview.mjs uses jsdom, a simulated MIDI input and the actual worklet processor
  with a simulated 48 kHz output. Checks include page sizes, saved controls, capture,
  preserving a chord on invalid input, playback and MIDI release to silence.
- Browser audio output, rendering, physical MIDI and subjective sound remain untested.
- See the native results below. No hardware verification. Before a trial
  check base admission, trusted controller, per-core resources, safe Undo and Part state.
  Run the full procedure on the exact build. Test repeated note-ons, stolen note-offs,
  infinite hold, mute, rapid locks, crossfader sweeps, bank switches, seven busy sample
  tracks, both FX slots, idle cost, other machines and power-on recovery.

## Results on this draft

- Engine and preview tests passed. The four-chord mono demo peaks at 0.3184 or less
  relative to full scale and ends at rest.
- stress.c passed AddressSanitizer and UndefinedBehaviorSanitizer at 44.1, 48 and
  96 kHz with 20,000 blocks per rate. Reproduce with
  `cc -std=c11 -O2 -Wall -Wextra -Werror -fsanitize=undefined,address -fno-sanitize-recover=all stress.c -o /tmp/float-stress && /tmp/float-stress` on macOS.
- `npm run module:doctor -- --draft float` passed experimental checks.
  This covers the draft metadata and lint. No registered device hooks were exercised.

## Native Dusk · 16 December 2026

Local changes on module e7fab8a06 and base a664bc47c. Octabam f7d7290, m68k-elf GCC
16.2.0, OS 1.40C, private MKII development twin with DSP in lockstep and no card.
Base identifier starts 075f92f03514f135. MAIN.raw SHA-256
`e5e96eb53440c0abe20cd895bead02b63711eb2f7a73d7552e28f1117a0027f0`.
ABI 10 FLOAT package, 3734 bytes, SHA-256
`281b3557129ea7459ceaa5160729c14dff755a46d57ad717f168fc3b7254e5ec`.
Controller SHA-256
`5d0a45acbf600172251efec0bac17bf4029c8e265112a14a29010d138cc3ba0d`.

- Host checks covered pitch, one-track admission, release, velocity zero, stealing,
  record bounds, leave, STOP, FUNC + STOP and the 600 ms gate.
- 100 P words, two origins per exit and three foreign headers. At X:3700 the
  interpreter matched 102,400 stereo frames exactly. Peak 0.1124. The maximum
  over 6,400 blocks was 1,240 instructions per 16 frames. With three 15-instruction
  passes the provisional price is ceil((1240 + 45)/16) = 81. No hardware timing.
- verify_chain.py exercised the assembled site 5 dispatcher on both cores.
  The Analog BD record took the source exit. FLOAT produced nonzero matching
  stereo blocks with Analog BD enabled and disabled. A stock record and the
  disabled chain passed through. Stack depth was unchanged in all cases.
- Manual ot_emu session. The first upload handshake timed out. A retry installed
  FLOAT with six USB refusals reported. After both DSPs loaded, T1 showed FLOAT
  and PTCH. TRIG9 wrote note 60 and nonzero gain. STOP cleared all gains.
  Repeated trigs with encoder A gave four simultaneous nonzero gains, all zero
  after release. These were control records. No full-machine audio was captured.
  In-use named PART 1 T1. Switching to STATIC freed the module. Removal reported
  51 USB refusals but completed with empty inventory and zero health errors or stalls.
- The private ledger and bootloader boundary checks passed, as did six controller
  board, lease and transport tests. The SDK mask test assumes 13/15. Resident
  engine tests assume only one real packaged engine and reuse bit 16 for a fixture.
  These remain failing. No existing SDK checks were edited.
- No physical trial, Keep, reboot, MIDI, hardware load, sound or persistence evidence.
  The native build uses a private builder and explicit package input to test:procedure.
- A single set offer with both packages was rejected at verify (loader refusal 0).
  Sequential emulator installs of Analog BD 1a084eb01383b589… then FLOAT succeeded
  with 192 USB refusals reported. After loading, T1 showed Analog BD and wrote AB09/0909.
  T5 wrote FLOAT headers in both buffers with nonzero gain on TRIG13 and zero after STOP.
  Some rapid presses did not produce visible changes. The in-use report listed T5 but
  marked Analog BD free despite its active T1 record. Do not rely on that report for removal.
- test:procedure with --package, --no-unit, --emulator and --twin passed software,
  build identification and general cost checks. The automated emulator status handshake
  timed out at step 5. Manual results above are separate. The focused SDK run reported
  one failure and six errors across 22 tests including repeated core subcases.

## Full-machine audio in the emulator · 16 December 2026

Same package `281b3557…` and twin `075f92f0…`, ot_emu in lockstep, no card, all eight
main words and the eight track stems recorded through `audio start tracks`.

- FLOAT on T1: trigs wrote the header and nonzero gain, and core 1 held the pitch table
  at X:3700 and a moving phase and filter at X:3806. Every recorded stem was zero.
- Control: Analog BD alone on T1, same steps, was also zero on every stem. Octabam's
  tools/emu/README.md records the limit: no track's dry audio reaches TX0 in this port.
  The silence is therefore no evidence for or against FLOAT. Only a unit can settle it.
- The emulator ran well below real time, with about 10 s of audio in 70 s. The
  upload handshake timed out or was refused on first tries and passed on a retry.
- verify_native.py and verify_chain.py were rerun and passed on both cores.
- No hardware trial. The twin has not been booted on a unit.

## First MKII session · 16 December 2026

Same package and twin, RAM-booted from flashed base `34f819c1…`, OS 1.40C, nothing kept.

- The twin booted and answered. FLOAT installed as a 110 s trial: no crash, stall, skipped
  render or late entry logged. Stopped DSP load read T1-4 33 %, T5-8 42 %, as before install.
  This is not FLOAT's cost: no reading was taken while its voices were known to sound.
- The agent's scripted pick never opened the machine list (three T1 taps, the track stayed
  STATIC). The developer picked FLOAT by hand on P01 T1. The Part then held FLEX with FL 1,
  and the SRC page showed FLOAT with PTCH alone.
- The trial ended while T1 named FLOAT: rollback was refused as needs-recovery, the module
  stayed listed and T1's source record no longer carried the FLOAT header. Power cycle needed.
- Not established: audible output, pitch, STOP, voice cost, seven busy tracks.
- Developer's report: expected the multi-page controls, saw only PTCH.

## Second MKII session · 16 December 2026

Same package and twin, new project, A01 T1, 900 s trial (developer's OK), nothing kept.

- Developer's report: FLOAT is audible. PTCH does nothing.
- Four voices sounded together with distinct notes in both source records. No crash or stall.
- Cost fault: T1's render peaked at 62.7 % of a frame. Longest frame 33 % before, 69.5 %
  playing. 22 late entries waited (longest 109.5 us). DSP cores moved about one point.
  The ColdFire control path must get much cheaper before any busy-pattern test.
- PTCH fault reproduced in CHROMATIC trig mode: encoder A moved the Part byte at 0x126 from
  64 to 84, 104, 44, 4 and back, while controls[0] stayed 0x2c, the key's pitch, and every
  trig played note 56. The controller reads only controls[0], so the knob is ignored there.
  PTCH in TRACKS trig mode was not tested on the unit.

## Two pages, second engine · 16 December 2026

Package `8b5b19d3…` (7,338 bytes, executed price 458 instructions a sample for the track) on
a new private twin. Emulator and host only. Not tested on a unit.

- verify_native.py: 114,240 frames over 24 settings against a floating-point model, worst
  difference -87 dBFS. Host tests cover chords, voice stealing, key release, STOP and glide.
  verify_chain.py passes on both cores with and without Analog BD.
- ot_emu, OS 1.40C: both pages draw, and all twelve controls changed the DSP record. PTCH
  moved keyed, locked and sounding notes. A three-key chord held 4 s and released per key.
  A note sounded after STOP (5 of 5), after FLEX and back (2 of 2) and after a 20 s pause.
- Frame interrupt: 28.9 % silent, 37.3 % with four notes (the build before the keep-alive was
  removed). The first engine read 28.9 % and 35.8 % here, yet cost about 14 points on the MKII.
  The emulator underprices the write lease, so it cannot show whether the cost fault is gone.
  FLOAT now takes no lease while silent.
- Device-link taps of TRIG9 registered 4 of 12 times in the slow emulator, held presses 12 of 12.
  Hold keys in scripts (+TRIG9 w250 -TRIG9).
- Assembler traps found: bec and bes get an absolute displacement, and mpy x0,y0 or mac y0,y1
  become unsigned multiplies. verify_native.py rejects the second.
- Not established: sound on the unit, its CPU cost, seven busy tracks, MIDI, scenes, save and reload.

## v4 on the MKII, 17 December 2026

Package `8b5b19d3…` on its own development base (booted to RAM), project with one FLOAT on T1, sequencer stopped,
15-minute trial. Reported by the owner: it seems to work, with one minor glitch; the controls were too few.

| | frame interrupt | longest frame |
| --- | --- | --- |
| before the first note | 24.9 % | 33 to 36 % |
| FLOAT silent, afterwards | 27.5 % | 37 to 38 % |
| playing | 41 to 48 % | 71 to 76 % |
| the first reading with sound | 26.8 % | 89.8 % |

FLOAT's own render took 25 to 31 % of a frame (two passes), 65 % once at the first note. No stall, crash or skipped
track. The glitch's cause is not established: that first render and the click of a taken voice are the two candidates.
T1 was still FLOAT at the end, so rollback was refused until a power cycle.

## v5: four pages, two envelopes (emulator only)

Package `347e1b68…`, 9,562 bytes, executed price 461. The sound engine is v4's; the controller is new.

- Host tests pass with the address and undefined-behaviour sanitizers. DSP against the float model and the two-core
  chain check pass.
- SRC, then FUNC + SRC and SRC, SRC, SRC: oscillators, filter envelope, volume envelope, back to SRC. All pages draw.
- All 24 controls reach the DSP's record or their stored byte, and no other byte changes.
- Four held keys sound and fade by AREL. FLOAT to FLEX clears the stored settings; back on FLOAT the starting sound returns.
- Frame interrupt 38 % with four notes (v4: 37.3 %).
- A taken voice keeps its level instead of restarting at zero.

Not tested: the unit, locks and scenes on the new SRC controls, MIDI, save and reload, a busy project.

## v5 on the MKII, 17 December 2026

Package `347e1b68…`, booted to RAM, one FLOAT on T1, 15-minute trial. Reported by the owner: the pages and knobs work;
the sound sometimes glitches; OCT1 and OCT2 use too little of the dial.

| | frame interrupt | longest frame |
| --- | --- | --- |
| FLOAT silent, before | 24.9 % | 33 to 35 % |
| pattern playing | 62 to 63 % | 83 to 95 % |
| keys, sequencer stopped | 44 to 53 % | 69 to 79 % |

No stall, crash, skipped track or late frame. 119 readings while the pattern played never showed a refused or empty record,
and only three voices in use, so no voice was being taken. T1 was still FLOAT at the end, so
rollback was refused (needs-recovery) until a power cycle.

## v6: FUNC layer, page arrows, steady repeats (host and emulator only)

Package `c511bf6a…`, 11,134 bytes, executed price 461. The sound engine is unchanged.

- Glitch, likely cause: a repeated note overlapped the tail of the last one on another voice, and the copies partly cancelled.
  Fourteen equal notes rendered through the DSP code: RMS 0.019 to 0.052 before, 0.032 to 0.033 now. The longest block
  fell from 5,089 to 1,503 instructions. Not confirmed by ear on the unit.
- Picking FLOAT showed the starting values, but the sound kept the old ones until each knob moved. The pick now sets both.
- FUNC + knob changes only its own setting; SRC bytes and a held trig's step stay. Arrows, page numbers and full dials drawn.
- Chords, release, leaving and returning pass. Frame interrupt 38 % with four notes.
- Development readings sit behind the machine record: renders, refused leases and the time in begin, work and end.

Not tested: the unit, scenes, MIDI, save and reload, a busy project.

## v6 on the MKII, 17 December 2026

Package `c511bf6a…`, booted to RAM, one FLOAT on T1, 15-minute trial. Reported by the owner: the sound still glitches from
time to time with no action behind it; the SRC page with FUNC held looks broken; SHAP does not act like Drift's Shape.

- Pages, arrows, page numbers and FUNC knobs work. Pattern playing 58 to 63 %, longest frame 80 to 96 %.
- No stall, crash or late frame. The trial's verdict was FAIL: the frame guard skipped one render on T1, about nine
  minutes in, as playing began. No other skip in the minutes of playing that followed.
- The FUNC page drew full dials into stock's small page (CHROMATIC and the other modes that show a panel below).
- T1 was still FLOAT at the end, so rollback was refused until a power cycle.

## v7: even note starts, a new SHAP, the small page (host and emulator only)

Package `2416279e…`, 11,582 bytes, executed price 484 (v6: 461).

- Glitch, likely cause: the oscillators ran free, so with a short attack a note started anywhere in its wave and clicked
  by chance. A silent voice now starts at a zero crossing, an attack eases in over 1 ms, and no envelope moves from end to
  end in under 2 ms. Largest third difference over 64 notes of the owner's sine patch: 3.06e-3 before, 0.44e-3 now;
  three-note chords 6.25e-3 and 0.97e-3. Not confirmed by ear.
- SHAP narrows the upper half of a sine or triangle from 50 to 7 %, as a pulse's width does, centred again. A saw gets a
  second saw that moves in. Sine at SHAP 64: second and third harmonic at -11 and -16 dB. Written from the effect the
  Live manual describes, not measured against Drift.
- FUNC page drawn in TRACK, CHROMATIC, SLOTS, SLICES, QUICK MUTE and DELAY CTRL, at rest and while a knob turns.
- Host tests (the attack may now take 10 blocks, 8 before), DSP against the model (rms -90.9 dBFS) and the two-core
  chain check pass. Chord, release, leaving and returning pass; frame interrupt 38 % with four notes.

Not tested: the unit, scenes, MIDI, save and reload, a busy project.

## v7 on the MKII, 17 December 2026

Package `2416279e…`, booted to RAM, one FLOAT on T1, 15-minute trial. Reported by the owner: four keys pressed at the
same time glitch every time; live recording keeps one note a step.

- The SRC page and its FUNC layer were viewed on the unit's screen (TRACK mode) and look right.
- While playing, longest frame 68 to 78 % (91 % in the first reading). No stall, crash or skipped render seen.
- The trial's verdict: no crash, stall, freeze or skipped track. T1 was still FLOAT, so rollback was refused until a power cycle.

## v8: chords on a step, four keys at once (host and emulator only)

Package `7d96cc1c…`, 13,246 bytes, executed price 484. The sound engine is unchanged from v7.

- Glitch with four keys, likely cause: every trig restarts the track's AMP envelope under the notes already sounding. It now
  starts only from silence. Host test of the command word; the single-frame word was not captured, nor heard on the unit.
- Four keys in one scan could share one trig, which lost or misplaced notes. 120 of 120 runs (five chords, gaps of 0 to
  30 ms, stopped and playing) give the right notes and fall silent after release.
- While a pattern played, keys could stay silent: stock held them for the trig quantize of the track's sample slot.
- Chords recorded live play back with the right notes over two starts, and a plain step after one stays a single note.
  Copy and paste, trig off and pattern clear carry or remove the chord.
- With AMP HOLD at 0 the gate closes and the next key opens it again. Wave pages, release, leaving and returning pass.
  Frame interrupt 33 to 38 %, longest frame 54.5 %, nothing skipped.

Not tested: the unit, chords with FUNC held while recording, scenes, MIDI, save and reload, a busy project.

## v8 on the MKII, 17 December 2026

Package `7d96cc1c…`, booted to RAM, 15-minute trial: no crash, stall or skipped track, but no note was played. Idle only.

## v9: the name and the build number (host and emulator only)

As v8, with DRSYNTH as the name and the build number on the SRC page's bottom line.

## v9 on the MKII, 17 December 2026

Package `40e5728a…`, booted to RAM, 15-minute trial from 16:05. Reported by the owner: four keys pressed at the same time
still glitch heavily on every press. So v8's AMP envelope change was not the cause, or not the only one.

- Playing with up to four voices: longest frame 80 to 95 % (emulator 54.5 %), frame interrupt 55 to 59 %, no stall or
  skipped render in the readings.

## v10: no `rep` in the DSP code (host and emulator only)

Package `4ceaa4a5…`, 13,434 bytes, executed price 484. The sound is v9's: same error against the model.

- Glitch, suspected cause: the voice divided with `rep`, four times a block and at every saw edge of every voice. A rep
  cannot be interrupted, and on the unit that delays the ColdFire's transfers (docs/OCTATRACK_HARDWARE_TRAPS.md). The
  emulator does not model it. The steps are now written out, and the build refuses a rep.
- The owner's patch, read from the v9 log, through the DSP code: peak 0.52 with four keys, and the starts are no rougher
  than the held sound. So the glitch is not in the computed samples.
- Four keys: 60 of 60 right.

Not tested: the unit. Whether this ends the glitch is open.

## v10 on the MKII, 17 December 2026

Package `4ceaa4a5…`, booted to RAM, 15-minute trial from 16:26: no crash, stall or skipped track, but no note was played.
Whether the four-key glitch is gone is open.

## v11: the AMP page shapes the notes, four new controls (host and emulator only)

Package `041acba8…`, 14,932 bytes, executed price 499 (v10: 484).

- AATK, ADEC, ASUS and AREL made room for HPF, PMOD, VOIC and KEY. The voices' fades follow AMP ATK and REL.
- DSP against the model with the high-pass: rms -90.6 dBFS, worst -76.7 dBFS.
- Emulator: page 3 and its values drawn; REL 27, 87 and INF and ATK 90 change the notes' levels as expected; PMOD starts
  high and settles; MONO returns to the held key; UNI plays four voices on one note. Four keys: 60 of 60 right. Chords
  recorded and played back over two starts. Longest frame 53.1 %, nothing skipped.
- A track made with v10 or before may read odd values on page 3 if its volume envelope had been changed.

Not tested: the unit, by ear, ATK and REL under scenes, MIDI, save and reload, a busy project.

## v11 on the MKII, 17 December 2026

Package `041acba8…`, booted to RAM, trial from 16:55. Played 16:57 to 17:00: UNI with a pattern, then POLY with up to four
keys. No stall, error or skipped render in the readings. Longest frame 98.9 % (UNI as the pattern began), frame interrupt up
to 64 %. After seven idle, healthy minutes the link dropped at 17:07 and the unit came back on its flashed base, before the
trial's verdict. The unit's log has no crash or stall for that boot, so
a power cycle is likely, not confirmed. It logged a processor peak of 100 % and a peak of 70 % on the T1-4 audio chip.
The owner's verdict on the four-key glitch: not yet known.
