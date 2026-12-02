# Rave Stab testing

Record only what was observed, on a named build.

## Host tests (0.1.0-experimental, 27 Nov 2026)

`tools/run_host_test.sh` builds `src/ra_dsp.c` for the host with dsp.h's EMAC model and UBSan and runs `tools/host_test.c`; on this macOS it needs `RA_CFLAGS="-isysroot …/MacOSX26.5.sdk"`. 22 checks passed (28 since RH04, GRM's checks replaced by PCH's; 31 since RH05, DEC's by STR's):

- 2^x within 0.006 cents over ±6 octaves; note 60 at T-1 130.81 Hz, T-2 65.41, T 0 261.63, T+1 523.25; TUN 96 +12 semitones exactly; DET 127 moves the second note +30.0 cents and never the root.
- All 13 chords: every note's fundamental is in the spectrum within 12 dB of the loudest line (worst −2.2 dB) and 3 cents of its pitch (worst 0.62). EURK keeps HH Alloy CLSD's intervals.
- VOI 1 leaves nothing at the root (−89 dB) and puts its octave there; VOI 8 puts the fifth two octaves up. A CHD or VOI change after the hit leaves the ringing chord exactly as it was.
- WAV 127 (12 % pulse) has a spectral centroid of 1079 Hz against the square's 562, the saw 724; the narrow pulse's mean is −0.0009 (no DC).
- A saw chord at 1046.5 Hz: its strongest alias under 20 kHz is −30.3 dB under its loudest line.
- DEC 0 falls 60 dB in 25 ms, DEC 126 in 3.09 s; DEC 127 holds within 0.2 dB from 0.5 s to 3.5 s.
- Every chord, wave and DET 127 at velocity 127 peaks at 0.811 at most and never wraps; EURK as a square at velocity 100 peaks at 0.619. Velocity 127 is 8.6 dB over 30. GRM 127 changes the sound. A TUN jump moves 1/8 of the way a block and settles.

A first run found two voices on one note cancelling (VOI 1 of MIN put the root on the octave note at half a period's offset: a square and its half-period shift sum to zero); the oscillators now start at uneven phases.

## Build

`RV01`: the development base's voices variant (`879c6c23`) and rave-stab 0.1.0-experimental, linked by `scripts/link-image.mjs` on stock OS 1.74, sha256 `705ee504c2037b4990793c0502a19aa9ab2588d68823a2947fe7bce34cddad18`, store layout 0x92b7e214, ramSpare 101,056 B against 105,256 B for the base alone (4,200 B for the module). `RH01` holds it with HH Alloy (sha256 `5f059abf…`, ramSpare 94,616 B). Neither run on a unit or in rytm-emu.

## Unit, RH01 (27 Nov 2026)

One MKII on OS 1.74, its flash holding the development base SC02. RH01 (SY RAVE with HH Alloy) RAM-booted over the link (back in 13.2 s, image crc 40a124b0); nothing written to the flash.

- The developer chose SY RAVE on the SD track by hand. The page, read over the link: `T-1 GRM CHD DEC / WAV VOI DET LEV`, so slot 39 draws sound indices A10 B16 C12 D11 / E15 F13 G14 H9. The register's label (T-1) shows on A.
- CPU, the base's `mw_voice_meter` (slot 39) over 20 s while the developer played: 30,331 blocks (one voice ringing throughout), mean 6.76 % of a block, the dearest block since boot 7.95 %.

## Changes after the developer's first listen (RH01, 27 Nov 2026)

The developer, by ear on RH01: very good. WAV's level dipped around 25 and came back; GRM was barely audible; CHD's and VOI's dials stopped near their start (13 and 9 values); some voicings sounded too happy. Fixed in the source, host tests 27 pass:

- WAV: the square fell at PW and rose at the wrap, against the saw, so their crossfade cancelled; both now fall at the wrap, and the square sits at the saw's loudness. Saw and square within 0.03 dB, no dip from 0 to 64.
- GRM: 12 bits to 3, and 48 kHz to 3 kHz (12 kHz at 64).
- CHD and VOI: 0 to 127 in equal zones, so the dial turns end to end.
- VOI (RH03 only): the inversions, which put a higher note in the bass and turned a minor chord major, became voicings that move notes down or open them out with the root kept lowest.

`RH02` (WAV, GRM, the dials; sha256 `714ead79…`) was RAM-booted for the developer's second listen (image crc bde52133). `RH03` adds the new voicings (sha256 `386bb7bd…`), built from RH02's lockfile; not yet booted.

## Changes after RH03 (27 Nov 2026)

The developer, by ear on RH03: the new voicings sound very good. GRM did not add anything the Rytm's own OVR drive does not; they asked for a last touch for the stabs and chose a pitch drop. They also asked for the chord and voicing names on the knobs. In the source, host tests 28 pass:

- GRM is gone; knob B (sound index 16) is PCH, centred: the hit starts the chord up to two octaves above (127) or below (0) its pitch, falling back with a 20 ms time constant (0.368 of its start after 30 blocks; under a cent by 200 ms). Every chord and wave at PCH 0 and 127 with DET 127 at velocity 127 peaks at 0.901 and never wraps.
- CHD and VOI show their names (core_params at order 9, before the base's 10, slot 39's records at indices 12 and 13 only). Not checked on a unit yet.
- A knob that steps one name a click needs a stepped dial in the base: not done.

`RH04` (with HH Alloy, built from RH03's lockfile): sha256 `f9c6fa43f04a347ef939eaedf25343b405776f6b8c2ea4c7f05c7971edd69e15`, ramSpare 94,100 B. RAM-booted over the link (back in 13.2 s, image crc f4903837; the flash still holds SC02). The SYNTH page, read over the link: `T-1 PCH CHD DEC / WAV VOI DET LEV`, PCH's knob a centred dial. The names on CHD and VOI show only while a knob turns: left to the developer.

## Changes after RH04 (27 Nov 2026)

The developer, by ear on RH04: "bestial", the names and PCH included. Asked what DEC could become, since the AMP page has its own decay, they chose a strum. In the source, host tests 31 pass:

- DEC is gone (the level holds, as DEC 127 did) and sound index 11 is STR, centred: up from the lowest note over 64, down from the highest under it, the gap growing with the square of the turn to 43 blocks (29 ms) at 127 and 45 (30 ms) at 0. The order follows the pitches whatever the voicing. At STR 127 the first 29 ms play at 0.41 of the full chord's level; afterwards all six within 0.04 dB of an unstrummed chord. The largest sample step is under 0.5 with a strum from silence and 0.209 with a strum over a ringing chord: no click.

`RH05` (with HH Alloy, from RH04's lockfile): sha256 `cf3ff7402aa9f91be1853b090f22e542e8b0a94047c12e741f0e29a7b5067166`, ramSpare 93,944 B. RAM-booted over the link (back in 10.7 s, image crc 95887f46; the flash still holds SC02).

## Changes after RH05 (27 Nov 2026)

The developer, by ear on RH05: the strum is a good idea; the downward half is not needed. STR now starts at 0 (none) and runs up to 127 as far as it stays a strum: 150 blocks (100 ms) a note, half a second for the chord, upwards only. A first run with those times found the notes' waits clipped at 255 blocks (a byte); they are 16 bits now. Host tests 31 pass: at STR 127 the first 100 ms at 0.41 of the full chord, all six within 0.01 dB afterwards, the largest sample step 0.267 over a ringing chord.

`RH06` (with HH Alloy, from RH05's lockfile): sha256 `96509cc583150f679eeb3b719169f03018cc95af585a03ca10a3999c40e4030b`, ramSpare 93,960 B. RAM-booted over the link (image crc e3c8a7dd; the flash still holds SC02). The developer, by ear on RH06: "excellent".

## Screenshots (28 Nov 2026)

`RV07`: the development base's voices variant (`879c6c23`) and rave-stab 0.1.0-experimental alone, sha256 `d7697d672a32fb3176ab582ad00127d64a9af2ad4d80c7decf0418a955058c7b`, ramSpare 100,400 B. RAM-booted over the link (back in 13.2 s, image crc de8e3c72; the flash still holds SC02). On the SD track: FUNC + SRC lists SY RAVE in the SY section, YES chooses it and the SYNTH page reads `T-1 PCH CHD STR / WAV VOI DET LEV`; a turn of CHD shows the chord's name (EURK, OCT and MIN9 seen). The three screens are in `media/`, their plans in `media/capture.json`.

## Test procedure: rave-stab 0.1.0-experimental, 2026-11-28

Build: revision `89af9ceb2048`, package `rave-stab.syx` SHA-256 `d155091065eeb4a4c8491f4d8ea92674f4db7ccd9022230c0f672853fd154c19`. `npm run test:procedure -- analog-rytm-mkii:rave-stab --stock STOCK.syx --elemod modwerk-base-analog-rytm-mkii-dev-879c6c23.elemod --label RV08 --out OUT`, 59 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- rave-stab` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: modules:compat compares the Octatrack's modules only; Analog Rytm MKII has no gate beside every other module yet: its link refuses two modules on one site, so link the image beside the modules it must work with |  |  |
| 3 | Name the build | host | passed | `node scripts/link-image.mjs --stock STOCK.syx --version RV08 --out OUT/rave-stab.syx --elemod modwerk-base-analog-rytm-mkii-dev-879c6c23.elemod --module analog-rytm-mkii:rave-stab` | logs/03-build.log |
| 4 | DSP cost model | contract | not run: the DSP cycle scan models the Octatrack's DSP only |  |  |
| 5 | Emulator rehearsal | emulator | not run: no cases: write them in sdk/machines/analog-rytm-mkii/tools/cases/rave-stab/ (TEST_RUNNER.md) or pass --cases DIR |  |  |
| 6 | Read the unit | unit | not run: no --link: pass it to drive the unit over its development link (a RAM boot restarts it: with its owner's OK) | `python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_link.py ident` |  |
| 7 | Scripted unit pass | unit | not run: no cases: write them in sdk/machines/analog-rytm-mkii/tools/cases/rave-stab/ (TEST_RUNNER.md) or pass --cases DIR |  |  |
| 8 | Soak | unit | not run: no soak for Analog Rytm MKII yet (scripts/octatrack-soak.mjs drives the Octatrack) |  |  |
| 9 | Cost on the unit | unit | not run: no price on the unit for the Rytm yet: read the audio load (core_audio_load, the base's CPU reading) with and without the change by hand, and record both |  |  |
| 10 | Put back | unit | not run: no --link: pass it to drive the unit over its development link (a RAM boot restarts it: with its owner's OK) | `python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_link.py ident` |  |
| 11 | Agent by hand | unit | passed: RV07 (same source and base, sha256 d7697d67…) RAM-booted, SY RAVE chosen on the SD track over the link, the SYNTH page and CHD's names read and captured (Screenshots, above) | `rytm_link.py ramboot`, `rytm_link.py steps` | media/capture.json |
| 12 | Submitter's own stage | unit | passed, as reported: the author played RH01 to RH06 by ear (RH06: "excellent") | by hand | the sections above |

### Edge cases for this change

In the edge-case table below (0.1.0-experimental, RH06); the Octatrack-only suggestions (Parts, the loader, DSP, USB admission) do not apply to a Rytm voice machine.

### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

### For the pull request

Not tested on a unit: no --link: pass it to drive the unit over its development link (a RAM boot restarts it: with its owner's OK).
Edge cases: the table above, one row a case (or "Edge cases: none, because …").

## Edge cases (0.1.0-experimental, RH06)

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| CHD and VOI locked on several steps | the chord and voicing are latched at the hit; a lock must change the next hit and never the ringing chord | host test (a change after the hit leaves the ringing chord exactly as it was); not on a unit | not run: on a unit, needs a person to lock steps and listen |
| SY RAVE on BD, SD and BT at once | each voice costs 6.8 % of a block; three ringing together about a fifth | the CPU meter measured one voice (6.76 %, 7.95 % at most) on RH01 | not run: several voices together not measured |
| Project save and power cycle | the register (T-1 … T+1) is kept in the sound's mod storage | — | not run: needs a Keep or flash and a power cycle, left to a device reviewer |
| Other machines' knob text | the `core_params` entry at order 9 sits before the base's text for every hidden slot | code path: it returns PASS for every record whose owner is not slot 39 or whose index is not 12 or 13; on RH04–RH06 SY RAVE's own page read right | not run: another digital voice's page not read beside it |
| STR 127 over a chord still ringing | a waiting note fades out first; a step would click | host test: largest sample step 0.267; the author by ear on RH06 | pass (by ear as reported) |
| PCH at 0 and 127 with DET 127, velocity 127 | the pitch offset and spread add up; the sum must not wrap | host test: peak 0.901, never wraps | pass |
| A sound saved with stock DEC on index 11 | STR reuses DEC's index and CC | read the code: an old DEC value becomes a strum; written in the README | not run on a unit |
| Beside another module on the same base | slot 39 and the order-9 text entry must not clash with another voice machine | RH04–RH06 booted with HH Alloy (slot 41) beside it; `module:doctor` and `modules:check` green | pass |

## Not tested

- On a unit: the register tap, the sound by ear (the developer is playing it), locks, the filter after it, several voices at once, the CPU meter, a project save and a power cycle.
- In rytm-emu: not run.

## 0.2.0-experimental: quiet after the AMP, lighter, on pads 1 to 8 (1 and 2 Dec 2026)

The author reported the unit hanging with SY RAVE loaded beside other modules, and asked for a low-cost version on every pad. 0.1.0 had no envelope of its own and never fell below the base's −102 dB, so every track that had played it rendered on for good, 6.8 % each.

### Host tests

38 checks pass (`tools/run_host_test.sh`), among them:

- The render against 0.1.0's, kept as `tools/ra_ref.c`: WAV 0 to 127 (both sides of 64), STR 0, 40 and 127, every fourth chord, every register, PCH, three hits on different notes, with TUN (to 127, the top note near 4 kHz), WAV and DET moved while it rings: within 498 LSB, −132.7 dB under full scale.
- The AMP gate (`src/ra_gate.c`): a linear fall closes at its estimate (22 blocks); a hold never closes; a one-pole release closes (36 blocks); a new hit reopens it; an idle amp after a hold closes at once; the grace after a hit ignores an idle amp.

### Unit, RV09 to RV13 (1 Dec 2026)

One MKII on OS 1.74, its flash holding DV01. Each build RAM-booted over the link (`rytm_link.py ramboot`); nothing written to the flash. All on the development base's voices variant `d430033c` (main `7e55ba8ac`). The meter is the base's `mw_voice_meter`, slot 39's record; the machine set over MIDI (CC 15 = 39 on the track's channel; SYNTH knobs are CC 16 LEV, 17 TUN, 18 STR, 19 CHD, 20 VOI, 21 DET, 22 WAV, 23 PCH; AMP CC 78 ATK, 79 HLD, 80 DEC) and played with note 36 or 48.

- RV09 (the AMP gate as SY MONO's, a lighter render, pads 1 to 8): a voice still rendered on at rest, while `ra_amp` read state −1 with record 0/0 on all eight voices at once. Read then as a hold going straight to idle; RV14 (below) shows a hold does not: what set −1 on RV09 was not found. The gate treats −1 as closed after its grace, which the Rytm guide gives only after a choke.
- RV10 (an idle amp closes the gate): blocks a second for slot 39 every 0.25 s after a hit, HLD 0: at DEC 40, 0 after about 0.85 s; at DEC 70, 0 after about 3.4 s; at DEC 127 (INF), rendering on, as it should. Same settings, RV10 7.6 % of a block a voice against 0.1.0 (RV07, booted for the comparison) 8.05 %.
- A probe (RP01, render replaced by a constant): 0.6 % for the base and the module's glue. A second probe (RP02, chosen by DET) split the render: per-block setup 2.8 % (2^x and a divide per note every block), the BLEP's per-sample tests 2.8 %.
- RV11 (a build that let one SY RAVE play at a time, dropped in RV15): the machine on six tracks, AMP DEC INF, each hit in turn: one voice, 7.6 % mean.
- RV13 (steps kept while the pitch holds; between edges a note is a line and a level, only the samples at an edge worked out): mean over 2 s ringing, note 48, LEV 100, STR 0, PCH 64, VOI 0, DET 0 unless given: MIN7 WAV 32 4.89 %; WAV 0 4.03 %; WAV 64 5.01 %; WAV 100 4.55 %; DET 80 4.54 %; EURK 4.64 %; OCT with VOI WIDE 6.45 %; PCH 127 4.56 %; TUN 120 5.88 %. Dearest block since boot 7.87 %. RV12 (the steps kept, and the line only for blocks with no edge) measured 5.85 % for MIN7 WAV 32.
- The author on RV11, a full groove playing, SY RAVE on LT only, played chromatically while turning knobs: the page went slow and the knobs jumped; with LT on its stock machine, fine. On RV13, the same: fine ("Va fino").

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A track left on SY RAVE at rest | 0.1.0 rendered for good | meter, blocks a second after a hit at DEC 40 and 70 | pass: 0 within 1 s and 3.4 s (RV10) |
| AMP DEC INF | the gate must not stop a held chord | meter 5 s after a hit at DEC 127 | pass: still rendering (RV10) |
| AMP hold then idle (the author's kit) | no fall record ever sent | read `ra_amp` over the link, then RV10's gate | pass: goes quiet (RV10) |
| SY RAVE on six tracks at once | six ringing at RV11's cost would take half the block | CC 15 on six channels, DEC INF, hits in turn | pass: 14.5 % in all, the link unchanged (RV15) |
| Beside a full groove | the block's spare time is shared | the author by ear, chromatic play and knob turns | pass on RV13 (as reported); RV11 slow |
| Moving TUN, DET, PCH while it rings | the kept steps must follow the pitch | host match test with moves | pass on the host |
| High notes | more edges a block | host match with TUN 127 at +1; meter at TUN 120 | pass: −132.7 dB; 5.88 % |
| Project save and power cycle | the sound's settings and the register in mod storage | the author, RV14 | pass (as reported, below) |

### Unit, RV14 and RV15 (2 Dec 2026), after the review

On main's development voices base `7814615b` (main `74edba5a5`, after the Rytm base 0.7.1 merge, #1934), RAM-booted, nothing written to the flash.

- **RV14 is the pinned package itself:** `link-image.mjs` with the base and `sdk/imports/packages/rave-stab/rave-stab-0.2.0-experimental-os1.74.elemod` (`bfd5e98b…`) as a prebuilt `--elemod`, not the source; image `f73a1d82…`. RV13 had been a local build of the same source.
- **The AMP, slot 39's blocks a second every 0.35 s after a hit on BD (RV14):** HLD 60 with DEC INF, rendering throughout 6 s; DEC INF, throughout 4 s; DEC 100, throughout 10 s; HLD 60 with DEC 60, 0 after 3.8 s; DEC 40, 0 after 1.4 s; DEC 0, 0 within 0.7 s (after HLD 60, 1.4 s). `ra_amp`'s state went 2 (hold) then 3 and stayed 3 after every decay; −1 never showed, nor with a pattern playing and stopped by the author (states 1, 2 and 3 only). The chord rings until the AMP closes. This matches the Rytm guide's note (#2500): state 3 after a decay, −1 only after a choke.
- **A save and power cycle (the author, RV14):** BD and BT held SY RAVE, CHD MAJ, AMP DEC INF, set over MIDI. Saved as a new project, RAVETEST; the Rytm powered off and on (DV01 from the flash), RV14 RAM-booted again, RAVETEST loaded: both tracks SY RAVE, CHD MAJ, DEC INF, a chord on each pad.
- **A takeover by ear (the author, RV14):** the two tracks panned left and right, hit in turn while one rang: no click. The author asked for several to ring together instead of one taking over.
- **RV15 (no takeover, this source):** six tracks (BD, SD, RS, BT, LT, MT) on SY RAVE, DEC INF, hit in turn: 4.0 % with one ringing, 8.5 % with three, 14.5 % with six (2.4 % a voice), the link answering in 16 to 50 ms throughout. Then five minutes of the author's full groove with up to six SY RAVE ringing, played chromatically while turning knobs: the most 14.5 % in all, 9.1 % at the dearest block, the link under 50 ms but once (0.5 s). The author: "solid like a rock".

### Unit, RV16 (2 Dec 2026): the released package and the set that hung

RV16 is the package `ac7cb38a…` (this source, built in the isolated container) as a prebuilt `--elemod` on main's development voices base `7814615b`; image `f8bc9343…`, RAM-booted, nothing flashed.

- **The set that hung on 0.1.0:** no other modules; the author's kit was stock machines but for SY RAVE on tracks 3, 4 and 7 (RS and CP, which share one voice, and MT).
- **First try (the author):** the project loaded, and the unit hung when the author went to play it; the link logger had seen no SY RAVE block before it stopped answering. Power-cycled by the author.
- **Built over MIDI (RV16 again):** SY RAVE on RS, hit; on CP too, both hit in turn; on MT, hit; then 36 hits in a burst over the three: no hang, the unit answering throughout; left 15 minutes with two voices ringing at DEC INF, then DEC 40 closed both within a second.
- **Second try (the author, RV16 again):** the same project loaded step by step (load, select track 3, pad 3, PLAY, pads 3, 4 and 7 over the groove): no hang. The first hang was not reproduced, and its cause is not known.
- **The author, RV16, afterwards:** four tracks on SY RAVE, played: no crash or hang (as reported).

Not tested: rytm-emu.
