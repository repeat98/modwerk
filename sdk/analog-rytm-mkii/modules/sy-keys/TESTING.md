# SY KEYS testing

Record only what was observed, on a named build.

## Unit, 8 December 2026 (Europe/London)

Development base from main 144f2e178 (voices `d90eb8a9`), images linked with `--lock-in` of SK02 so its kits read the same. Driven over the USB link through the unit queue.

- **SK03** (flashed by chevyone with Transfer, label SK03, set CRC `3bfecc1d`): BD track, FUNC + SRC: SY KEYS sits in the SY section after SY RAW; YES picks it (screen read over the link). The SYNTH page reads A MOD, B SUB, C PIN, D POR / E OCT, F DET, G FRE, H LEV, not the 35/36 map the source assumed. Pushing G showed RATE's value and changed nothing; pushing E stepped FREE/SYNC on the bottom bar. Cause: `TAP_ENCODER` 4 (E); RATE is on G. Audio load with the sequencer stopped: 46.8 % (half-second window), 64.8 % dearest since boot.
- **SK04** (RAM boot, flash SK03): `TAP_ENCODER` 6. Pushing G steps SYNC and FREE (bottom bar and G's header); pushing E shows OCTAVE only.
- **SK06** (RAM boot): MOD and OCT show their zone as the knob's label (UNI, then OCT after a turn of A; 32'), C reads DEP and G RAT in both types.
- **Audio load** (SK06, the link's half-second window, sequencer stopped, BD on POLY 32', SUB 0): 46.7 % at rest; 55.6 % (peak 60.9 %) 2 s into a held three-note MIDI chord (48, 52, 55 on channel 1); 47.8 % 2 s into one note. `mw_voice_meter` not read (its address moved with this base).
- **SK07** (RAM boot, flash SK03): voices widened to RS, LT and MT. SY KEYS is in the machine lists of RS, LT and MT (on LT and MT just above XT CLASSIC; on BD, SD, RS and BT after SY RAW, before UT NOISE) and YES picks it on each; all six tracks then showed the SYNTH page (POLY, SUB, DEP, POR / 8', DET, RAT, LEV).
- **Audio load, six voices** (SK07, sequencer stopped, BD, SD, RS, BT, LT and MT on SY KEYS POLY 8', MIDI channels 1, 2, 3, 5, 6, 7): chord 48, 52, 55 held on BD 55.7 %; on BD and RS 60.5 %; plus LT 64.7 %; plus MT 71.4 %; on all six 79.3 %. One note on all six: 67.7 %. Nothing to cap.
- **Save, power cycle, reload** (SK07, then SK03, then SK07): chevyone saved the project with SY KEYS on all six tracks (BD POLY 32' SYNC, the others POLY 8' FREE) and power-cycled. The flashed SK03, which offers SY KEYS on BD, SD and BT only, came up with BD and SD on SY KEYS (its old labels) and RS, LT and MT showing an empty page, with no error. SK07 RAM-booted on top read all six tracks back on SY KEYS with the same MODE, footage and FREE/SYNC.
- **Captures** (SK06): media/capture.json.
- **By ear (chevyone, on SK04):** "sounds very good". On MODE OCT with 32', SUB is quiet; kept as it is by the author's choice.
- **Not tested:** listening to six voices at once, the RS/CP and MT/HT shared voices, sound locks of MODE and OCT, MIDI over the track channel with POLY beyond the author's own playing.

## Unit, 22 December 2026 (Europe/London)

Development bases from main 3eb7a0183's tree, RAM-booted over a flashed PS01 (a development image of another module). SK08 on the send-bus variant `43296b43` by mistake, SK09 to SK12 on voices `f88f4a32`.

- **SK08 hung** (HELD_COUNT_AT moved to build.json; send-bus base): the author found the unit frozen; USB enumerated, the link gave no reply, a power cycle brought it back. Nothing was read before it and the diagnostics log does not outlive a boot, so the cause is not known. The set had the send bus's cost on top of the voices'.
- **SK09, shared voices** (as reported by the author): SY KEYS on RS and a stock machine on CP cut each other, as do MT and HT. The pairs share one voice; not compared with two stock machines.
- **SK10:** the AMP gate stops a voice whose AMP goes from a hold straight to idle (state below 0), as SY RAVE's does; before, the host test rendered on for good. SY KEYS is also in the CP and HT machine lists (read over the link). Five tracks of SY KEYS at once: "all sounding without a problem" (the author).
- **SK11:** SUB glides an octave below the oscillator it doubles, and in POLY follows each of the sequencer's notes. Before, it jumped ahead of the glide in UNI, OCT, 5TH and URNG, glided on its own in POLY, and stayed on the sequencer's first note (host tests; the author heard it as odd).
- **SK12:** a lighter oscillator loop. Old and new rendered side by side on the host in all six modes: the difference is 168 dB or more below the sound.
- **Audio load, the author's pattern playing, five tracks on SY KEYS,** 20 readings over about 40 s each: SK11 80.0 to 84.5 %, dearest block of a window 92.9 to 99.2 %, since boot 100 %. SK12, the same saved project: 69.7 to 70.7 %, 80.4 to 86.7 %, since boot 88.2 %. Sequencer stopped: 50.4 % on both.
- **SK12, by ear** (as reported by the author, "all good"): MODE and OCT locks on trigs, SUB with POR and in POLY from the sequencer, and a chord of three pads in CHROMATIC.
- **SK13:** SK12's SY KEYS with CHORUS 0.1.0-experimental on the send-bus base `43296b43`, the variant SK08 hung on. It boots; sequencer stopped 57.1 %. The same five-track pattern with CHORUS on: 75.0 to 76.3 %, dearest block of a window 88.2 to 93.3 %, 20 readings over about 40 s, no HOT or FREEZE in the diagnostics log. The author then played it while changing pages and turning knobs and reported that it held up; the log read afterwards still had no HOT or FREEZE, dearest block since boot 93.7 %. By that log the pattern played for at least two minutes and less than seven, not the ten asked for.

### Test procedure: sy-keys 0.2.0-experimental, 2026-12-22

Image: `sy-keys-SK12.syx` sha256 `b974dbfc7885db5033eafcd6b3e3aef8e0b6237edef4fa30bfe1b007262cbfe8`, this source on the development voices base `f88f4a32`. `npm run test:procedure -- analog-rytm-mkii:sy-keys --package <image> --no-unit`: software checks and naming the build passed; emulator, scripted unit pass, soak and price on the unit not run (the Rytm has no cases or tools for them here); the unit by hand as above.

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| A hold that goes straight to an idle AMP | the voice waited for a fall that never comes | host test, failing before the fix | pass on the host; not singled out on the unit |
| SUB under a glide, all modes; POLY from the sequencer | the sub's pitch was worked out apart from the oscillators | host tests, failing before; by ear on SK12 | pass |
| The lighter oscillator loop | it must sound the same | old and new rendered side by side on the host, six modes | pass: 168 dB or more below the sound |
| Five tracks playing | the audio block's budget | link load, 20 readings | pass: 69.7 to 70.7 % |
| MODE and OCT locked on trigs | labels and sound follow the lock | by ear on SK12 | pass, as reported by the author |
| RS with CP, MT with HT | each pair shares one voice | played on SK09 | the two cut each other, as documented |
| With a send effect | the send-bus base costs more, and SK08 hung on it | SK13 with CHORUS, link load and log | pass for two to seven minutes: 75.0 to 76.3 % |

## Test procedure: sy-keys 0.2.0-experimental, 2026-12-08

Build: revision `4777d17c91d9`, package `sy-keys-SK07.syx` SHA-256 `b832df0e23bf631f556fb2a677d0802a34d67d52b7176c18ede19669b66563be`. `npm run test:procedure -- analog-rytm-mkii:sy-keys --package /Users/chevyone/.modwerk/builds/sy-keys-SK07.syx --no-unit`, 23 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- sy-keys` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: modules:compat compares the Octatrack's modules only; Analog Rytm MKII has no gate beside every other module yet: its link refuses two modules on one site, so link the image beside the modules it must work with |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | not run: the DSP cycle scan models the Octatrack's DSP only |  |  |
| 5 | Emulator rehearsal | emulator | not run: no cases: write them in sdk/machines/analog-rytm-mkii/tools/cases/sy-keys/ (TEST_RUNNER.md) or pass --cases DIR |  |  |
| 6 | Read the unit | unit | by hand: `ident` read SK03 flashed (armed, set CRC 3bfecc1d), then SK04 to SK07 booted from RAM | `python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_link.py ident` |  |
| 7 | Scripted unit pass | unit | not run: no cases: write them in sdk/machines/analog-rytm-mkii/tools/cases/sy-keys/ (TEST_RUNNER.md) or pass --cases DIR |  |  |
| 8 | Soak | unit | not run: no soak for Analog Rytm MKII yet (scripts/octatrack-soak.mjs drives the Octatrack) |  |  |
| 9 | Cost on the unit | unit | by hand: `rytm_link.py load` 46.7 % at rest with BD on SY KEYS; 55.6 % (peak 60.9 %) into a three-note chord; 47.8 % into one note; SK07 with the chord held on six SY KEYS tracks 79.3 %, one note on six 67.7 % (Unit section above) |  |  |
| 10 | Put back | unit | left on SK07 from RAM for the author; a power cycle returns to SK03 | `python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_link.py ident` |  |
| 11 | Agent by hand | unit | done: machine list (all six tracks on SK07), SYNTH page labels, G and E taps, captures (Unit section above) |  |  |
| 12 | Submitter's own stage | unit | done: chevyone played SK04, "sounds very good"; SUB quiet at 32' in OCT mode, kept |  |  |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A new mod slot's letter map | the source assumed slot 35/36's A-H map for slot 37; the tap is bound by letter | page read over the link on SK03 | failed on SK03 (tap on E), fixed in SK04: pass |
| Labels written into slot 37's records | MOD and OCT relabel their own records at draw time | turned A from UNI to OCT on SK06 and read the page | pass: the label followed |
| AMP gate ends the hit | a voice left on the machine must stop rendering once its AMP closes | load back to 46.7-47.8 % within seconds after the chord | pass (whole-block load only) |
| Six tracks on SY KEYS at once | six voices of three oscillators each, now that RS, LT and MT take it | SK07: picked on BD, SD, RS, BT, LT and MT; a three-note chord held on all six over MIDI, load read over the link | pass by load: 79.3 %; not listened to |
| RS and MT, which share a voice with CP and HT | the shared pair's other track may cut the voice | not run | not tested (SY MONO and SY RAVE take the same tracks) |
| Kit save, reload and power cycle | the type and knobs live in the sound | project saved on SK07 with six SY KEYS tracks, power cycle (to the flashed SK03), SK07 RAM-booted, six pages read | pass: MODE, footage and FREE/SYNC back on all six; on SK03 RS, LT and MT show an empty page |

#### For the pull request

Tested on a unit: SK03 to SK07, the author's MKII, OS 1.74, by hand over the link (steps 6, 9, 11, 12).
Edge cases: the table above; six tracks at once by load only; save and power cycle pass; listening to six at once and the RS/CP and MT/HT pairs not tested.

## Host tests (0.2.0-experimental, 30 Nov 2026, Europe/London)

`tools/run_host_test.sh` with `SK_CFLAGS="-isysroot /Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk"`: **46/46** passed, UBSan clean.

- 2^x within 0.02 cents over ±6 octaves; note 60 at 8' is 261.63 Hz; 32' two octaves down; 1' three octaves up.
- TYPE 2–7 read as FREE; MODE zones POLY/UNI/URNG/PRNG; OCT 48 is 8'; PINT 0 and SUB 0 are off.
- UNISON: three oscs at the note, all open. OCTAVE osc 2 is +12. FIFTH osc 2 is +7. POLY one note is one osc.
- POLY 48/52/55: 24 HELD reads over 8 blocks (3 a block); HELD 9 on 48 still sounding.
- Fourth note steals 48; Off of 52 recovers 48 without a new hit.
- Fade on Off: largest sample step 0.004.
- Freeze keeps last pitches and still renders.
- PORT 0 snaps the new osc this block; PORT 100 still −1198.7 cents off after one block.
- PINT 0: LFO does not change pitch.
- SYNC hit resets triangle LFO to centre; stolen recover does not force a reset.
- UNISON DET 127 peaks at 0.356, never wraps.
- AMP gate: decay `0xb01a7b2d` plays its estimate (704 blocks).
- POLY with HELD 0 plays the sequencer note on one oscillator.
- SUB 0 silent; SUB 127 on UNI is −12 from the root; SUB 0 after 127 fades out.
- POLY SUB tracks lowest note 48 at −12.
- SK01 MODE 86 is UNI RING (not converted). URNG three oscs. PRNG one note one osc; two notes two oscs.

Host `-fstack-usage` `-O1` (not ColdFire): `sk_render` **272 B**. Audio interrupt limit is 512 B.

## Build SK02 (30 Nov 2026, Europe/London)

`~/.modwerk/builds/sy-keys-SK02.syx`, sha256 `e287c8a90a5252a926c68e3902759054553475fbffcbeb9a9ca37d1c46f1aee8`, voices base `879c6c23`, ramSpare 97,260 B, lockfile `~/.modwerk/builds/SK02.store-lock.json` from SK01 layout `0x92b7e214`. `ramboot-args`: unpacked `0x2e4c55` / CRC32 **`0x3be5d32d`**, container `0x15cd40` / `0x1d7bf425`. RAM-booted 21:00 Europe/London.

## Build SK01 (30 Nov 2026, Europe/London)

`~/.modwerk/builds/sy-keys-SK01.syx`, sha256 `5ef3cf961d8be8ee3b7eed643641fe9562e713a247bf093f1fd6d72843e87b54`, voices base `879c6c23`, ramSpare 98,468 B, layout `0x92b7e214`. `ramboot-args`: unpacked CRC32 `0xc44556ab`.

## Unit

RAM-boot SK01 20:07 Europe/London: `boot=1`, image CRC `c44556ab`. Chevy: POLY works, CPU low, EG unsatisfactory, encoder tap for LFO not working. RAM-boot SK02 21:00 Europe/London: queue wait none; venv Python + `--port 'Elektron Analog Rytm MKII'`; **ok** `boot=1`, image CRC `3be5d32d`, SRAM probe `6e29194e`. Flash still DV01. `mw_voice_meter` not read.

## Shared AMP

Chevy heard overlapping MIDI as one note at a time on stock. This implementation does **not** assume AMP stays gated until the last Off. Each accepted Note On still retriggers AMP (**stock firmware**). The digital mix freezes the last chord through whatever AMP tail remains. No firmware workaround.

## Stack

Host `-fstack-usage` (not ColdFire) is recorded after the host test run. Audio interrupt limit is 512 B; render locals are three oscillators of state plus a sine sub, not a 128-pitch table.
