# Sample Layer testing

Record only what was observed, on a named build.

## Probe SL01 (26 November 2026, Analog Rytm MKII, OS 1.74)

A probe, not a release: core-ar2 0.7 plus a gate over stock's call of the voice mixer (0x4012129a) that cleared the stream at 0x800067f8 for all eight voices. Image `sample-layer-probe-SL01.syx`, sha256 `12c69ead…fcaba1`, flashed over Transfer.

- Reported by @chevyone on their unit: the sample went silent. The stream is the sample.

## Build SL02 (0.1.0-experimental)

Modwerk's plain development base (dev, `6844766f`) plus sample-layer, sha256 `d2429d082d55c8deca4cb9944f313b7f8276b83df7a362ca1befed4e05ef059d`, ramSpare 106,344 B.

Off the unit: the filter's fixed-point maths, modelled in Python from the same integer steps, measured -6 dB at FRQ with RES 0 for FRQ 20 to 127, 12 dB per octave, +12 dB at RES 15, and no runaway with a full-scale input at resonance (it saturates).

On the unit (26 November 2026, Analog Rytm MKII, OS 1.74, flashed over Transfer): reported by @chevyone as "todo funciona" (everything works) after the steps below. The agent did not observe the unit; the per-case results are the tester's single report, not separate measurements.

| Case | Result |
| --- | --- |
| SMPL steps SAMPLE, waveform, SMPL LAYER, and back | reported working |
| TYP OFF, DEC INF: the sample as stock | reported working |
| LP, BP, HP and FRQ, RES heard on the sample alone | reported working |
| DEC restarts at each trig, on BD and on a shared voice (RS/CP) | reported working |
| Settings kept after a kit save and a power cycle | reported working |
| A sound reset sets the defaults | not tested |
| Every voice with TYP and DEC on: no dropouts | not tested |
| Beside other modules (LFO RND, Improved AMP, Improved SMPL) | not tested |
| Audio load measured | not tested |

## Builds SL28 and SL29: PCH on hidden id 459, beside Improved FX Routing (3 December 2026)

Improved FX Routing 0.3.0 reached `main` with LOW MONO on hidden id 447, which TRANSIENT's PCH also took. PCH moves to id 459 (stock's unused CB_8ENV record); the other ids are unchanged (448 to 456 and 458). Package `sample-layer-0.1.0-experimental-os1.74.elemod`, sha256 `e112d4380d8135c98e73641ab9cbc03335fcdcd1c8b4dca3fddde7080e169533`. Base: Modwerk's plain development base built from `main` after the Rytm base-next merge (#2554, which carries #2515), dev `9c6ab798`.

- SL28: that base + Sample Layer, image sha256 `292310660718b5c4f4f6ef36cab768ffe547d39df2eef5b9831f94cec7703431`.
- SL29: that base + Improved FX Routing 0.3.1 (sha256 `fe7a8405…5c8f`) + Sample Layer, image sha256 `6f250d6d7042050d1d5b5b63a817f28177c6375555eac985190bfbd5cac06ecf`. The two link beside each other.

Both RAM-booted over the USB link on @chevyone's MKII (OS 1.74); the flash kept an earlier test build. The fixed steps (`npm run test:procedure -- analog-rytm-mkii:sample-layer --link`) on each: 1, 3, 6 and 10 passed; 2, 4, 5, 7, 8 and 9 not run, as the Rytm has no tool for them yet.

Observed by the agent over the link (screen captures):

- SL28: SMPL steps through stock's knobs and waveform to ENGINE, the cursor on SAMPLER. DOWN and YES: TRANSIENT's page (PCH, DEC, BAS/WID band, SHF). Knob A turned up and down: the title reads PUNCH and the value moves 0, +8, -12 and back to 0.
- SL29: the same ENGINE and TRANSIENT pages, PCH turned to +4. On the FX track, DISTORTION shows Improved FX Routing's IFX and knob F; turned, the title reads LOW MONO and the knob shows 43Hz. Back on BD, PCH still reads +4; back on DISTORTION, knob F still reads 43Hz. Then PCH to 0, UP and YES on ENGINE to SAMPLER (stock's first SMPL page), LOW MONO to OFF.

Not run: how PCH and LOW MONO sound together, and a kit save with both.

## Build SL27: an SHF tail on the fixed base (2 December 2026)

With the Rytm base's lean engine (#1934), an idle sample voice's buffer was not cleared every block, so TRANSIENT's SHF or band tail could keep looping after a sample ended. The base fix (#2515, `base/analog-rytm-mkii-next` at `0479d8368`) clears it every block. SL27: a plain development base built from that branch (dev, `99ab1777`) + the committed package `sample-layer-0.1.0-experimental-os1.74.elemod` (sha256 `593a10d8a8f244f25490f3cef8f254d1006e37fb3cc2dfbf9f35392505364799`); image sha256 `e40662b288a09ffba5847e9ddf334e4f12a396a07aa5fdc41913654611cb69cc`. RAM-booted over the USB link on @chevyone's MKII (OS 1.74); the flash kept an earlier test build.

@chevyone set the sound up by hand: BD with a one-shot sample, the analog body off, TRANSIENT with SHF at its top and DEC INF. The agent played the BD pad once over the link and recorded the USB audio (OVERBRIDGE, 12 channels, 8 s). Peak levels in 100 ms windows after the hit, main L:

| 0 s | 0.5 s | 1 s | 2 s | 2.5 s | 3.5 s | 5 s | 6.5 s |
| --- | --- | --- | --- | --- | --- | --- | --- |
| -16.7 | -16.3 | -25.3 | -23.9 | -19.3 | -22.1 | -84.4 | -84.1 |

The sound held until 3.85 s after the hit, then fell to the noise floor (-84 dBFS) within 0.1 s and stayed there to the end of the take: no stuck loop. The sample was longer than a short hit (about 3.9 s with the tail). Not run: the same sound on the old base as a control (#2515 has that comparison on another MKII), and SHF with a band (BAS/WID) on.

## Build SL25: the pinned package beside LFO RND (1 December 2026)

The review on #2253 asked for one run of the pinned package beside LFO RND, which also adds a page through the core's page list and uses the sound's storage. SL25: Modwerk's plain development base (dev, `6844766f`) + the committed package `sample-layer-0.1.0-experimental-os1.74.elemod` (sha256 `593a10d8a8f244f25490f3cef8f254d1006e37fb3cc2dfbf9f35392505364799`) + LFO RND 1.2.0 from source; image sha256 `37ab42939ab40bb31df560f085f408f8c0d5d9542892279de0359156904dbb04`, ramSpare 46,380 B. It links (40 + LFO RND's bits fit the sound's 56). RAM-booted over the USB link on @chevyone's MKII (OS 1.74); the flash kept an earlier test build.

Observed by the agent over the link (screen captures, one key sequence):

- SMPL: stock's knobs, stock's waveform, then ENGINE with the SAMPLE ENGINE window, the cursor on SAMPLER.
- LFO, LFO: the LFO page, then LFO RND's page with its values.
- On ENGINE, DOWN and YES: TRANSIENT's page with the BAS/WID band.
- LFO, then SMPL: back on TRANSIENT's page, band and values unchanged; SMPL again goes straight to ENGINE.
- UP and YES: SAMPLER again, stock's first SMPL page.

Not run: sound by ear, LFO RND's modifiers playing on a TRANSIENT track, kit save and reload with both.

## Build SL24 (0.1.0-experimental, commit 230c1b92f): the list on SMPL's ENGINE page

The review on #2253 asked to leave FUNC + SMPL to stock. SL22 to SL24 move the list to a third SAMPLE page (ENGINE, through `core_view_pages`). SL24: Modwerk's plain development base (dev, `6844766f`) plus sample-layer, sha256 `99cf7c7fccdddeb64597dd7e71c3880f0d7c7c01448e86b8296af9243a27a756`, ramSpare 48,136 B. RAM-booted over the USB link on 28 November 2026 (Analog Rytm MKII, OS 1.74); the flash kept an earlier test build.

Observed by the agent over the link (screen captures, SL22 to SL24):

- On SAMPLER, SMPL steps through stock's knobs, stock's waveform, then ENGINE (SL22, SL24).
- ENGINE shows the centred SAMPLE ENGINE window with the cursor on the track's engine; DOWN moves it to TRANSIENT (SL24).
- YES on TRANSIENT returns to SMPL's first page, which is TRANSIENT's page with the BAS/WID band (SL24).
- SMPL on TRANSIENT's page goes straight to ENGINE, over the waveform page (SL24).
- UP and YES on ENGINE set SAMPLER again and return to stock's first page (SL24).

Reported by @chevyone after playing SL23 and SL24: "Funciona bien" (the ENGINE page, YES returning to the engine's page, NO and FUNC + SMPL). This is the tester's single report.

## Build SL20 (0.1.0-experimental, commit 108b8e4a8)

Modwerk's plain development base (dev, `6844766f`) plus sample-layer, sha256 `3aa46eb277a64ad0196576ad041a11b9e41b6598e14dd3d19bfb7c7e539dceb8`, ramSpare 48,360 B. RAM-booted over the USB link on 28 November 2026 (Analog Rytm MKII, OS 1.74); the flash kept an earlier test build.

Observed by the agent over the link (screen captures): FUNC + SMPL opens the engine list as a panel like SRC's machine list, with SAMPLER and TRANSIENT only, the cursor's engine in the title bar; NO closes it onto TRANSIENT's page (PCH DEC BR SMP / BAS WID SHF LEV), with the BAS/WID band in rows 34 to 45 like the SHF dial, and the band stays under the open list (SC09, the same drawing code).

Reported by @chevyone after playing SL20: "all working on the transient". This is the tester's single report, not separate measurements. The cases they were asked to check:

| Case | Result |
| --- | --- |
| PCH right (snap) and left (soft attack) | reported working |
| DEC, and INF | reported working |
| BAS and WID | reported working |
| SHF | reported working |
| Back to SAMPLER: the sample as stock | reported working |
| Kit save and power cycle keep the engine and its settings | reported working |
| Every screen goes dark with the screen saver | @chevyone saw the list stay lit on SG03 (27 November 2026); fixed since, not rechecked on SL20 |
| A sound saved with a prototype engine (GRANULAR, SLICER) plays as SAMPLER | not tested |
| Beside other modules (LFO RND, Improved AMP, Improved SMPL) | not tested |
| Audio load | measured on SL21 (below) |

## Load, test build SL21 (28 November 2026)

SL20 with `-DSL_LOAD_READOUT`, which draws the peak of `core_audio_load` over each second in TRANSIENT's title bar (sha256 `666d96bbe6cddc146a419c5ab297664325e723e904968048f8854cd7d92ff698`, ramSpare 47,880 B). RAM-booted on @chevyone's MKII, OS 1.74; the agent read the screen over the link while the author played.

| Condition | Peak load |
| --- | --- |
| Stopped | 78 % |
| One pattern, 6 tracks on SAMPLER, one on TRANSIENT with every control neutral | 81 to 82 % |
| The same pattern, 7 tracks on TRANSIENT, every control away from neutral | 93 % |

About 11 points for 7 voices, 1.6 % of the block a voice. At 93 % the author found the screen and keys slow, as with stock's own load near the top.

## Test procedure: sample-layer 0.1.0-experimental, 2026-11-28

Build: revision `55b327d1380d`, package `sample-layer-SL20.syx` SHA-256 `3aa46eb277a64ad0196576ad041a11b9e41b6598e14dd3d19bfb7c7e539dceb8`. `npm run test:procedure -- analog-rytm-mkii:sample-layer --package /Users/chevyone/.modwerk/builds/sample-layer-SL20.syx`, 5 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result | Command | Evidence |
|---|---|---|---|---|---|
| 1 | Software checks | host | passed | `npm run module:doctor -- sample-layer` | logs/01-software.log |
| 2 | Beside every other module | contract | not run: modules:compat compares the Octatrack's modules only; Analog Rytm MKII has no gate beside every other module yet: its link refuses two modules on one site, so link the image beside the modules it must work with |  |  |
| 3 | Name the build | host | passed |  | logs/03-build.log |
| 4 | DSP cost model | contract | not run: the DSP cycle scan models the Octatrack's DSP only |  |  |
| 5 | Emulator rehearsal | emulator | not run: no cases: write them in sdk/machines/analog-rytm-mkii/tools/cases/sample-layer/ (TEST_RUNNER.md) or pass --cases DIR |  |  |
| 6 | Read the unit | unit | not run: no --link: pass it to drive the unit over its development link (a RAM boot restarts it: with its owner's OK) | `python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_link.py ident` |  |
| 7 | Scripted unit pass | unit | not run: no cases: write them in sdk/machines/analog-rytm-mkii/tools/cases/sample-layer/ (TEST_RUNNER.md) or pass --cases DIR |  |  |
| 8 | Soak | unit | not run: no soak for Analog Rytm MKII yet (scripts/octatrack-soak.mjs drives the Octatrack) |  |  |
| 9 | Cost on the unit | unit | read by hand on SL21 (SL20 with a load readout): 81-82 % without, 93 % with 7 voices on TRANSIENT (Load, above) |  |  |
| 10 | Put back | unit | not run: no --link: pass it to drive the unit over its development link (a RAM boot restarts it: with its owner's OK) | `python3 -B sdk/machines/analog-rytm-mkii/tools/rytm_link.py ident` |  |
| 11 | Agent by hand | unit | the list and TRANSIENT's page captured over the link on SL20 and compared with the README (media/) |  |  |
| 12 | Submitter's own stage | unit | @chevyone on SL20: "all working on the transient", kit save and power cycle included (Build SL20, above) |  |  |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| SAMPLER plays bit for bit as stock | the voice mixer's call is patched for every voice | host test of the render on neutral settings; played on the unit | pass |
| SMPL through stock's pages to ENGINE and back | a page added to stock's SAMPLE view | on the unit, SL22 and SL24, captured | pass |
| YES on ENGINE, then SMPL on TRANSIENT's page | the module moves the view's page | on the unit, SL24, captured | pass |
| NO on ENGINE, and FUNC + SMPL | the list must leave stock's keys alone | on the unit, SL23 and SL24 | pass (reported) |
| A stock window (µTIME, RETRIG) over TRANSIENT's page | the band is drawn over stock's page | on the unit, SL14 | pass (reported) |
| Kit save and power cycle | the engine lives in mod storage | on the unit, SL20 | pass (reported) |
| Audio load with TRANSIENT on many voices | per-voice DSP in the audio interrupt | SL21's readout | pass: 93 % with 7 voices, the UI slow there |
| A sound saved with a prototype engine | GRANULAR and SLICER are hidden | reasoned: no released sound can hold one | not run: only the author's test kits hold one |
| Beside Improved FX Routing (LOW MONO on knob F of the FX track's DISTORTION page) | it shared hidden id 447 with PCH before PCH moved to 459 | SL29 on the unit: both knobs turned, each keeps its own value, captured | pass |
| PCH on hidden id 459 | the id moved from 447 | SL28 on the unit: PUNCH named, turned both ways, captured | pass |
| A one-shot ends with SHF at its top and DEC INF | the module shapes the sample buffer in place; the lean base kept an idle voice's last block (#2515) | SL27 on the unit (fixed base), USB audio measured | pass: noise floor 0.1 s after the sound ends |
| The pinned package beside LFO RND | both add a page through the core and use the sound's storage | SL25 on the unit: both pages, engine change and back, captured | pass |
| Beside Improved AMP and Improved SMPL | shared SMPL pages and audio time | not run | not run: not asked for this release; Voice DAC is declared a conflict |

#### Left for the submitter at their unit

- how it sounds and plays, and timing by ear
- MIDI, scenes and recording with it
- it beside the other modules installed on their unit
- two instances with different settings, on both FX slots and both DSP cores where it can (docs/MODULE_QUALIFICATION.md)
- Part reload, project save and reload, and a power cycle with it saved: what survives (the Keep and the power cycle are theirs)

## STRETCH, builds SX01 to SX04 (0.2.0-experimental, 6 December 2026)

Test images: Modwerk's plain development base `73a7737e` (from `main` 7e55ba8ac) plus Sample Layer built with `-DLIST_ENGINES=3` (STRETCH listed; it is the default from 0.2.0), on stock OS 1.74, linked by `scripts/link-image.mjs`; SX02 to SX04 keep SX01's storage layout (`--lock-in`). SX03 and SX04 also with `-DSL_LOAD_READOUT`. Each RAM-booted over the USB link on @chevyone's MKII (the flash kept DV01). The agent read the unit's identity after each boot; its remote keys did not reach the panel, so every result below is the author's report from playing the unit, not the agent's observation.

| Build | Image sha256 | Change |
| --- | --- | --- |
| SX01 | `0f11b7dbf020e70612f1b03ac783cd10c490d05c323d24342b97576304e4a9cf` | STRETCH first version |
| SX02 | `7c0ad1101fae5a05f8da048098a061f183947e189a47854e999f8c82c19b7d40` | a neutral trig plays stock's playback; the attack at full level |
| SX03 | `e9587103d32a63e5dd89c9ed10f169911c2f8bf049f546c2972741b4ffbe55f7` | no grain skipped under load (two a voice above 86 %); load readout |
| SX04 | `dbae84e6df0aadbd1b9f514409e77b9417f4ed950e0fabf67f5cce8abc2627e0` | one page (no waveform page), G = stock STA, PIT on a dial (id 456) |

| Case | Build | Result |
| --- | --- | --- |
| STRETCH in the ENGINE list, its page, LEN up: a longer sound at the same pitch | SX01 | reported working ("tiene un sonido muy chulo") |
| At its defaults STRETCH sounds different from SAMPLER | SX01 | reported: it did (the first grain faded the attack in) |
| At its defaults STRETCH sounds as SAMPLER | SX02 | reported working ("sí, igual") |
| Stretched sound while the sequencer plays | SX02 | reported broken up ("a saltos"), and still after STOP |
| Stretched sound while the sequencer plays | SX03 | reported working ("ya suena super bien") |
| Page without a waveform, STA on G, PIT drawn as a dial | SX04 | reported working ("sí, perfecto") |
| Audio load with STRETCH on several tracks | SX03, SX04 | not measured: the readout was on screen, no figure reported |
| Kit save and power cycle keep STRETCH's settings | — | not tested |
| Chromatic notes transpose without changing the length | — | not tested separately |
| Beside other Rytm modules | — | not tested |

Host: not tested (no host model of STRETCH's render).

## ELASTIC, builds SY01 to SY09 (0.2.0-experimental, 6 December 2026)

ELASTIC was called STR.SYNC until SY08. Test images: Modwerk's plain development base `73a7737e` (from `main` 7e55ba8ac) plus Sample Layer on stock OS 1.74, linked by `scripts/link-image.mjs`, each keeping the storage layout of the one before (`--lock-in`, from SX05). Each RAM-booted over the USB link on @chevyone's MKII (the flash kept DV01). SY09 is this release's source.

| Build | Image sha256 | Change |
| --- | --- | --- |
| SY01 | `6a9949df28389fb0ae0c6b68be2bf6b9a0884c306fca6f4effd85bf9658e4b4d` | first version: BAR, LOOP, PIT, a one-knob filter, GRN, POS |
| SY02 | `266b0fe604eb56d5463e21c28694e46f6dfcaf1479d0f241214c9abab4d4d80c` | no filter; SPD 1/2, 1x, 2x; the loop's tempo found from its name or length |
| SY3T | `03ccf4a755d4437f31151c6e5fafd7c194f3763cc7dc4be46fa8bb221265a2d7` | test only (`-DLIST_ENGINES=6`): the scrolling engine list with six engines |
| SY03 | `9720aa74214db27d875148800b3544b30a1397ec848cf936ba6125373e0a84ba` | the scrolling engine list |
| SY06 | `cee1631a150fcbe4455b3f64131b51efdff8eab4a9cf9e037d6f7eb9a9fb3f2d` | GATE, and the TRG/GAT switch drawn on G (on WID's id) |
| SY08 | `7efb86f7cca916f5448a0ce081c4eb6175da418876b777fa286f4deebc399108` | G on SIZ's id; the words TRIG and GATE, centred in their cells |
| SY09 | `ab7a1c5085caacc496940bb2cd56d74f6a8f9e59d60c16c96e46996a82e7c026` | the engine renamed ELASTIC |

Observed by the agent over the link:

- The sample names: slot 6 is `chs_ibe_125_001`, 184,320 frames at 48 kHz (3.84 s), read from the unit's memory: 2 bars at 125 BPM by its name and by its length.
- The sequencer's step and pulse while a 16-step pattern played (28 reads over 8 s): the step counts 1 to 16 and starts again with the pattern, the pulse 0 to 5 within it.
- SY02: the engine list ran off the screen's bottom with four engines (STR.SYNC's row cut).
- SY3T: four rows, a scroll bar, the window following the cursor down to GRANULAR (the author moved it); the frame closes at row 61.
- SY08, SY09: TRIG and GATE each 5 rows high in a 7-row cell, one row clear above and below; SY09's pages and list as in `media/` (ELASTIC's page at its defaults: SPD 1x, TRIG).
- The link's remote encoder turns reach knobs C and F but not G on this page (SY06 to SY09); the author turned G by hand.
- SY09, kit save and power cycle: the agent left LT on ELASTIC at its defaults (TRIG). The author turned G by hand, saved the project and power-cycled the unit, which came up on DV01 from the flash; the agent RAM-booted SY09 again. SMPL opened ENGINE with the cursor on ELASTIC, and ELASTIC's page showed GATE lit with SPD 1x: the engine and the mode the author set came back. The author then played the project and reported it sounding as before the power cycle ("sigue sonando igual").

Reported by @chevyone from playing the unit (the tester's reports, not measurements):

| Case | Build | Result |
| --- | --- | --- |
| A loop at the project's tempo, at its own pitch | SY01 | reported working ("suena muy bien"), straining a little with a full pattern playing |
| The one-knob filter | SY01 | reported unusable: it could not be brought back to its centre; removed in SY02 |
| SPD 1/2 and 2x, and the tempo found without setting it | SY02 to SY06 | not reported separately: the loop played in time in the author's GATE report on SY06 |
| The scrolling list | SY3T, SY03 | reported working ("look nice") |
| G turned by hand to GAT; GATE playing the part where the pattern is | SY06 | reported working ("this is so incredibly good") |
| G turned by hand on SIZ's id | SY09 | working: the agent left LT on TRIG; after the author's save and power cycle it read GATE (below) |
| ELASTIC's audio load | SY2R | measured: about 9 points a voice (below) |
| Kit save and power cycle keep ELASTIC's settings | SY09 | pass: observed by the agent (below) |
| A name without a tempo: the length read as bars | — | not tested on the unit |
| Beside LFO RND | SY2L | reported working: ELASTIC and LFO RND on one track, each keeping its values (below) |

#### Edge cases for this change

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A kit saved by 0.1.0 | STRETCH and ELASTIC now take engines 2 and 3, and TRANSIENT's settings share the fields | 0.1.0's layout kept with `--lock-in` (S010 to SY10); kit saved on S010, reloaded on SY10 | pass, observed by the agent (below) |
| Sounds saved by the SX and SY test builds | their engine's third bit is gone | not run | not supported: those builds were never released; such a sound comes back as SAMPLER or TRANSIENT |
| GATE with the sequencer stopped | no pattern place to follow | reasoned: it plays from POS as TRIG | not run |
| A pattern at another speed (2x, 1/2x) | GATE counts steps at the pattern's speed | the author played ELASTIC in GATE at 1x, 2x and 1/2x on SY2R | reported in time at each speed |
| Silence at a loop's start or end | the length test reads the tempo | not run | not run: the README says to name such loops with their tempo |

## The review on #2755: builds S010 to SY2L (7 December 2026)

The review asked for 40 sound bits, so Sample Layer fits beside LFO RND again, for GATE's sequencer reads to be masked, and for three runs on the unit. STRETCH and ELASTIC became engines 2 and 3 (0.1.0 played those as SAMPLER) and `sample_layer_eng2` is gone; `sync_gate_at` reads the step, pulse, pulse time and clock with interrupts masked, as the base's `clock.c`. The audio load runs below led to two more changes in SY11: past 92 % of the audio block STRETCH and ELASTIC start a grain a whole window apart (one at a time), and the grain loop no longer checks the sample's and the window's ends on every frame (a host test of 3,000,000 random grains against the old loop: identical output and state).

Test images: Modwerk's plain development base `73a7737e` plus Sample Layer, on stock OS 1.74, linked by `scripts/link-image.mjs`. Each RAM-booted over the USB link on @chevyone's MKII (the flash kept DV01).

| Build | Image sha256 | What |
| --- | --- | --- |
| S010 | `374e3324d0acac79f5960eb9dbede3187dec6931a21d0ca9d9f93e911cc9dcd0` | the committed 0.1.0 package, for a kit saved by 0.1.0 |
| SY10 | `d8df2be12b8382e9ee560b0438134c82633516f53ca35c98b0ce874dfd45e960` | engines 2 and 3, 40 bits, masked reads; S010's layout (`--lock-in`) |
| SY1R | `befdc0fd8200026f251f368e82d5539210f9ff5d9eb74255f6736da68e2acbbe` | SY10 with `-DSL_LOAD_READOUT` (now also on ELASTIC's page) |
| SY11 | `3347149c005d6bcbe71b0af13f82b5df4aa6051c9ecc3d0b41bacee7ccd5d190` | the load limit and the faster grain loop: this release's source |
| SY2R | `bca82946c0f18f7d8c6082259214355420967775f2a5fb28e1d1b8234076d0ab` | SY11 with the load readout |
| SY2L | `35ac5a1ab5dff766b329af2701d627994947267d9df53eab854a938d8ab2f3a9` | SY11 beside LFO RND 1.2.1: 16 + 40 = 56 of the sound's 56 bits |

A kit saved by 0.1.0, observed by the agent over the link: on S010 the author set LT of kit OBSESSIVE to TRANSIENT, moved its knobs and saved the kit; the agent read TRANSIENT's page. After a RAM boot of SY10 the same page came back on LT: TRANSIENT, with PCH, DEC, the BAS/WID band and SHF where they were.

The audio load, the peak of each second read from the readout over the link (the author played; the agent read the screen):

| Project | Build | MT | Stopped | Playing |
| --- | --- | --- | --- | --- |
| OBSESSIVE (a full kit, TRANSIENT on LT) | SY1R | ELASTIC, GATE | 87 % | 100 %: the screen and keys stopped answering |
| OBSESSIVE | SY1R | SAMPLER | 88 % | 94 % |
| OBSESSIVE | SY2R | ELASTIC | — | 100 %, still slow |
| A new project: MT ELASTIC, LT TRANSIENT, a kick | SY2R | ELASTIC | — | 89 to 93 %, the keys answering ("todo fluido") |
| The same with a hi-hat added | SY2R | SAMPLER | 82 % | 83 % |
| The same | SY2R | ELASTIC | — | 91 to 92 % (the author saw 96 to 98 % at times, and the unit slowing) |

ELASTIC costs about 9 points of the audio block a voice (83 % to 92 %), STRETCH the same grains; TRANSIENT 1.6. The stopped load of the OBSESSIVE project alone (88 %) was 10 points over SL21's (78 %): on a project already near the top, one ELASTIC voice is enough to stop the unit answering. The README says so.

Reported by @chevyone from playing the unit:

- GATE at the pattern's 2x and 1/2x on SY2R: in time.
- SY2L: ELASTIC on MT with LFO RND's two modifiers on the same sound, playing together, each page keeping its values. The sounds came up as SAMPLER on SY2L: LFO RND's 16 bits come first in that build's layout, so a project saved on SY11 alone is not read by it, as with any new set of modules.

