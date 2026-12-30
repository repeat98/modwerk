# Bus Comp testing

Version 0.1.0-experimental; its package is `a82e4022`, the one in the library. Only what was run is recorded here, with the build and unit it ran on. Everything else says "not tested".

## On the unit

**Package `a82e4022` on the author's MKII, 28 December 2026** (official base 0.8.12, development image `7a94a76d` booted into RAM, OS 1.40C; project ScRATCH, F06, Part 1; the only module loaded). `npm run test:procedure -- bus-comp`: steps 1, 3, 4, 6, 7, 9 and 10 passed; step 8, the soak, changed no pattern in that run (TRANSPORT and PROG CH RECEIVE were off in the project) and was repeated the same day on the same base with both on: 122 s, 2,400 operations, 277 pattern changes, no failure. In the repeat the module was installed but on no track, and the Part was unchanged afterwards although the soak sends knob and level CCs, so it shows pattern changes, START and STOP, not knobs moved over MIDI; step 2 does not run for a draft, step 5 was left out (the emulator run is recorded below). By the agent, in a timed trial that rolled back:

- BUS COMP picked on the master track's FX1: page 1, and page 2 (FUNC + FX1) with RAT, SCHP, MIX, SAT and LCMP, are drawn as in the README. Pressing FX1 a second time does not open page 2; the README said it did and is corrected.
- F03 playing, THRS at −40: the bar and its number moved between 8 and 13 dB. At −20 they stayed at 0.0: this master is quiet.
- Five changes from T8 to T2 and one PART window: no bar over the other page.
- Afterwards the bank equalled the snapshot taken before; fault counters unchanged.

**The author's listening, reported** (same day and base; F03, BUS COMP on T8 FX1, PUSH PULL `9fb521dd` on T1 FX2 at the same time): "listened to both modules, all ok" (translated from Russian). The steps offered were THRS, REL at 80 and 140 BPM, SCHP and LCMP, an LFO on MKUP, and the screens; the author gave no result for each step.

Edge cases of this version, with the build each ran on:

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Two instances with different settings, FX1 and FX2, both DSP cores | each needs its own state | MKII, 14 December, earlier build `e9691c1f`; ot_emu, `358acaa5` | pass |
| FX1 against FX2, note releases at two tempos | the tempo lies at another place on FX1 | ot_emu with sound, `4cb9e09f`, T1 and T8; the DSP emulator, `a82e4022` | pass (emulator); not measured on a unit |
| LFO and scenes on THRS, MKUP, ATK and REL | values between and past the knob's positions | ot_emu with sound, builds `358acaa5` to `4cb9e09f` | pass (emulator); not measured on a unit |
| Locks on steps, SYNC TO CARD, power cycle | stored knob bytes | ot_emu with sound, `358acaa5` | pass (emulator) |
| Part saved and reloaded; removed and installed again | the saved effect must come back | MKII, 14 December, `e9691c1f` | pass |
| Kept beside ten modules, restarts | the effect number and the set must come back | MKII, 28 December, `a82e4022`, the author's own build of base 0.8.11; three restarts | pass |
| Pattern changes, START and STOP for two minutes | a fault that needs many changes | MKII, 28 December, `a82e4022`, 277 pattern changes; installed but on no track | pass |
| Bass, then silence, LCMP ON | the low band's filter must come to rest | DSP emulator; ot_emu with sound, `a82e4022` | pass (emulator): exact zeros |
| Track changed or a window opened on the bar's page | the bar must not be drawn over it | MKII, `a82e4022`, 5 track changes and 1 PART window; ot_emu, 10 of each while playing | pass |
| All eight stream lanes taken | the bar gets no reading | not run: the limit is the base's own, which refuses the pick with STREAM FULL | not run: see left |
| MAIN and CUE recorded, looking for dropouts | a dropout can be missed by ear | not run: the base offered the Mac no USB audio input, and no cable ran to the author's audio interface | not run: see left |

**Kept, 28 December 2026** (reported by the session that did it with the author): `a82e4022` and ten other modules on the author's own build of base 0.8.11, `be884ac6`, not the official base. The first cold start and three more restarts that day brought the whole set back. Kits had an open fault of its own with a project's patterns after USB DISK MODE that day; nothing points to BUS COMP.

**Screenshots:** `media/`, from the run on base 0.8.12 above, read from the unit's LCD; the base, package and steps are in `media/capture.json`.

**Built again after merging `main` of 28 December (`69d18bc79`):** the same package, `a82e4022`, to the byte.

Not tested: MAIN and CUE were not recorded (the base offered the Mac no USB audio input, and the audio interface carried no Octatrack signal), and beside other modules the sound was judged only with PUSH PULL. Not run on an MKI.

The runs below are of earlier packages.

Unit: the author's Octatrack MKII, OS 1.40C. The runs up to 14 December were RAM trials, rolled back afterwards. Later builds were kept (below).

**The author's listening trials** (flashed base e05aee5b, packages built from the draft with `--cycles 212 --cycles-kind executed`, BUS COMP picked by hand on T8 FX1), 13 and 14 December 2026, as reported by the author:

- The compressor works on a full mix. SAT at 127 was too much drive in an earlier build, so its drive was halved.
- THRS on the old 0–127 scale lowered the level even at its top. It was rescaled to −40 … 0 dBFS; the author then heard the expected range.
- LCMP: on the first two builds the compressed bass came out weaker than with LCMP off. On build `fd529c4eb` the author recorded LCMP off and on through the same part and heard a more readable bass. Measured from those recordings, below 150 Hz: RMS +0.1 dB, peak −0.35 dB, peak over body 15.3 → 14.8 dB, spread between beats 14.2 → 13.8 dB, above 150 Hz −0.25 dB.
- No clicks heard while turning the controls.
- The screen: LCMP draws as stock's horizontal two-position switch; RAT (package `65268a3f`) as stock's horizontal four-position switch, with its words 1.5 / 2 / 4 / 10.
- Trial verdicts: no crash, stall, freeze or skipped track logged.

**The test procedure** (`npm run test:procedure`, package `68698f7c`, a development twin `355cfdfa` of base 0.8.6 booted to RAM), 14 December 2026:

| Step | Result |
|---|---|
| 1 Software checks | passed |
| 3 Name the build, 4 DSP cost model | passed |
| 5 Emulator rehearsal | not run (`--no-emulator`) |
| 6 Read the unit | passed (bank D, Part 1) |
| 7 Scripted unit pass | passed |
| 8 Soak | passed |
| 9 Cost on the unit | passed on bank M (see Performance); on bank D its pattern 1 was already at 98.7 % of a frame with stock alone, so one reading crossed 100 % and the run refused it |
| 10 Put back | passed |
| 11 Agent by hand | screens done, USB audio not run (below) |
| 12 Submitter's own stage | sound and two instances done (below); scenes, Part save and reload, removal and reinstall done (below); Keep and power cycle not run yet (wait for the release build) |

**Recorded on the unit** (package `e9691c1f`, twin `355cfdfa`, a 1200 s RAM trial, 14 December 2026; the author's project, bank D, pattern D03 at 70 BPM). The agent drove the panel over USB and recorded the Octatrack's analog MAIN outputs through the author's Scarlett 2i2. Every value below was read off a screen capture taken right after the turn. The Part was never saved; a Part RELOAD restored it afterwards.

- *One instance,* T8 (master) FX2, in place of the Part's stock COMPRESSOR so the two would not run in series. A 61 s take turned THRS to −22, MKUP to +4, REL to 1/4, SCHP to 500, LCMP ON, SAT to 80 and MIX to 92 in turn while the pattern played. Level per segment (RMS / peak, dBFS): defaults −26.7 / −14.6; THRS −22 −28.3 / −17.5; MKUP +4 −26.5 / −16.3; REL 1/4 −27.4 / −17.5; SCHP 500 −22.5 / −12.4 (the kick and bass stop pulling the gain down); LCMP ON −22.0 / −11.9; SAT 80 −22.4 / −12.5; MIX 92 −22.1 / −12.4. No dropout: the longest run of exact zeros is 1 sample. `octatrack-clicks.py` cannot judge clicks on a drum pattern (it counts the drum hits), so the author listened at each turn: "щелчков не слышно" (no clicks heard).
- *Two instances,* T1 (kick) FX1 and T8 FX2 at once. Picking the second showed the base's load notice (DSP +12 %, MEM +17 %), then the effect ran. A 40 s take turned T1's THRS to −19 and back to −10 and T8's to −18: each instance answered its own knobs, levels moved accordingly (−22.6, −23.0, −20.9, −20.4 dBFS RMS by segment), no dropout (longest zero run 3 samples), and the trial logged no crash, stall, freeze or skipped track.
- *Scenes,* T8 FX2, a second 1200 s trial of the same package. Holding SCENE A and turning A and B locked THRS −40 and MKUP −5 into scene A. On this unit scene A is the crossfader's 255 end. T8's live FX2 values (the voice record, `mem:0x800002e8`) read THRS 30 / MKUP 5 at 0, 12 / 2 at 128 (a 16-bit morph: `0c49`, `020c`) and 0 / 0 at 255, inside the knobs' counts. On D03 (RMS / peak, dBFS): base −23.7 / −11.1, scene A −48.5 / −37.8, the same values turned on the knobs −41.7 / −29.2 (the encoders did not quite reach −40), scene A again −48.5 / −37.5. With the crossfader already at scene A before PLAY: −48.4 / −38.1, then base −30.8 / −16.8 (the knobs had been moved), then scene A −48.4 / −38.3. No dropout. An earlier set of takes in the first trial seemed not to follow the lock: they assumed scene A at the crossfader's 0 end, and the lock's state after two failed `do` sequences (a bare `-SCENEA` is read as a command-line option) was not checked, so they are set aside.
- *Part save, reload, removal and reinstall,* the author's test project (the author's OK, 14 December 2026), two more trials of the same package. BUS COMP on T8 FX2 with THRS −13 (live byte `0x1b`); FUNC+PART, SAVE. THRS turned to `0x21`, then RELOAD: BUS COMP stayed on T8 FX2 and THRS came back to `0x1b`, also once playing. Ending the trial (rolled back) left T8 FX2 on NONE; reloading the saved Part then showed FX2›MISSING, and the audio passed unprocessed (−23.0 dBFS RMS, the dry level). A new trial of the same package put BUS COMP back on T8 FX2 by itself, before any reload, with THRS `0x1b`. Afterwards the stock COMPRESSOR was picked on T8 FX2 again and the Part saved, so the project is back to stock effects (the COMPRESSOR's knobs are its pick defaults, not the earlier ones). Every trial's verdict: no crash, stall, freeze or skipped track.

**Step 11 by hand** (package `e9691c1f`, declaring 236 cycles, twin `355cfdfa`, a 120 s RAM trial, 14 December 2026): the trial's own pick (`--pick T1:FX1:BUS COMP`) did not take (#2550), so BUS COMP was picked by the README's steps over the panel: T1, FUNC + FX1, LEVEL to BUS COMP (the last row of the chooser), YES. The SETUP page shows RAT (a four-position switch on 4), SCHP (the select icon), MIX, SAT and LCMP (a two-position switch on OFF); FX1 shows THRS, MKUP, ATK and REL with the right-hand column empty, and the footer FX1›BUS COMP. All as the README says. MAIN and CUE over USB: not recorded, since USB Audio was not installed beside it in this trial.

The first twin boot did not come back on USB (the unit played on, the computer did not see it); a power cycle and a second boot worked.

**The bar after a Part load, in the emulator** (sound on, package `a82e4022`, 28 December 2026). BUS COMP on T1 FX1, T1 FX2 and T8 FX1, on the official bases 0.8.11 (`8b033467`) and 0.8.12 (`7a94a76d`), development images. The bar came back by itself in all three slots after another Part and back, stopped, and after a pattern with another Part and back, playing; on T1 FX1 also after a Part reload. An earlier note here that a slot brought back by a Part gets no lane came from 15 December (a development image of base 0.8.6, `355cfdfa`): the package was put on trial while BUS COMP was already in T8 FX2, and the bar stayed dotted. That was not a Part load. After a cold start with a saved project all three bars were there on 0.8.12; on 0.8.11 they were there in one of two cold starts, and in the other T8 FX1 stayed dotted until the next Part change (cause not found). Not tested on the unit.

**Kept on the unit.** An earlier build was kept on 15 December 2026 (base 0.8.6). On 25 December package `4cb9e09f` was kept with ten other modules on the author's own build `cf0e6ea6` of base 0.8.11, and all eleven were there after a cold start. The author's video of that evening (T8 as master, FX2, 70 BPM, RAT 4, LCMP ON, REL AUTO) shows the gain-reduction bar following ATK: about 2 dB at 100 ms and 10 dB at 0.1 ms, the loudness falling with it. The test procedure and the CPU price have not been run with this package.

## In the emulator

23 December 2026, package `358acaa5` (the inspection's fixes, declaring 250 cycles), `ot_emu` with development base `e8c97b33` (0.8.10 with the FX list fix), OS 1.40C, MKII panel. Emulator results, not hardware evidence.

- *Beside eight modules* (Songbook, Arr Rows, Smart Reload, Mute Modes, Play Modes, Kits, Defrost, Push Pull), no sound: all nine install. BUS COMP picked on T8 FX1 and T1 FX2 at once; on T8 all nine knobs took their values (ATK 100 ms, the seventh position). Part SAVE, three knobs turned, RELOAD: every value back on both tracks. SYNC TO CARD and a power cycle: the modules and every value back; without SYNC TO CARD the project comes back as the card had it.
- *Sound,* alone on T1 FX1, a kick, 2 s compared with no effect: MIX 0 is the same to the sample; THRS 0 differs by at most one 16-bit step (−90 dBFS); THRS −35 at RAT 4: RMS −7.6 dB, the first peak passes (ATK 10 ms); SAT 127: RMS −0.01 dB, below 150 Hz 0.00 dB; LCMP ON at SCHP 150: RMS −1.1 dB, peak +0.7 dB. Left and right equal in every take.
- The gain-reduction bar during a kick (THRS −35, RAT 4), six captures in a row: 11, 10, 8.6, 4.4, 3.1, 2.4 dB, falling from the top and drawn cleanly; 0.0 between kicks. The kick's peak of −20.5 dBFS gives 10.9 dB at most.
- Removing the package while the effect is on a track is refused (`RUNTIME_IN_USE`), as it should be.
- *SAT with unequal sides,* 24 December, a steady 1 kHz tone with AMP BAL making the left side 12.4 dB quieter, MKUP +15, SAT 0 against 127: the loud side changes by +0.03 dB, the quiet side by +0.71 dB. The build before the inspection turns the loud side down by 2.56 dB in the same test, so the test shows the fault and the fix. The offline render of both engines gives the same values for this level. A kick is too short to tell the two builds apart (0.1 dB).
- *Scenes and an LFO on THRS:* a scene lock at −40 dB compresses at that scene's end of the crossfader and leaves the other end untouched; the knob keeps its value. LFO 1 (SPD 100, DEP 127) from THRS −20 moves the tone's level between −24 and −40 dB; at DEP 0 the level is steady again.
- *Removal and reinstall:* with the slot on NONE and the Part saved the package is removed, and the kick is then the same to the sample as with no effect. The earlier build and this one install again after it, and BUS COMP can be picked.
- *Parameter locks on steps,* 24 December, a steady tone with a trig on steps 1, 5, 9 and 13, one lock at a time. THRS −40 on step 5: 16 dB down on that step, back at the next trig. MKUP +15 on step 13: 15 dB up. ATK 100 ms against 0.1 ms: the level under compression settles at −36 dB instead of −41 dB, on that step only. REL 1BAR against 1/32, on a step where the sound drops: 3 dB back after 450 ms against 8 dB back within 50 ms. The knobs keep their values; with the trigs cleared and set again the locks are gone. Locks on all four knobs, SYNC TO CARD, a power cycle: the take is the same within one 16-bit step. The five knobs of the second page take no step locks on the Octatrack.
- *LFO 1 and a scene lock on MKUP, ATK and REL,* 24 December, a steady tone. ATK from 0.1 to 100 ms: the level under compression moves between −41.2 and −35.7 dB with both. REL from 1/32 up (ATK 100 ms): between −35.7 and −38.1 dB with both. The knobs keep their values. LFO destinations and scene locks reach the first page's four knobs only.
- *Fault found and fixed: MKUP ran past its +15 dB.* In package `358acaa5` an LFO at DEP 127, or a scene lock turned past the end, gave +17.3 dB and clipped (third harmonic −22 dB). The engine now limits MKUP to its last value, as it did ATK, REL and the selects. Package `43b8f4fe`, the same tests: the LFO stays between −5 and +15 dB, the scene past the end is the knob at +15 dB within one 16-bit step, third harmonic −98 dB. It also installs beside the eight modules above, BUS COMP on T8 FX1 and T1 FX2 at once (no sound in that run). The other results in this section are of `358acaa5`, whose engine differs only in this limit.
- *MKUP glides,* 25 December, package `e1abcd50` against `43b8f4fe`, development twin of base `80cbb6d4`, a steady 1 kHz tone, THRS 0, a free triangle LFO, levels in 10 ms windows. Reported on the MKII with `43b8f4fe`: an LFO at DEP 127 jumps. The engine dropped the fraction that an LFO and the crossfader add to the knob's value. At DEP 10 from +5 dB the level moved in 1 dB jumps (largest change in 10 ms 0.98 dB, 98 % of the time on a whole dB); now 0.03 dB and 6 %. At DEP 127 the ramps glide too (0.33 dB instead of 0.99 dB in 10 ms), but the level still rests at −5 or +15 dB 94 % of the time, since MKUP has 21 values. A scene from 0 to +15 dB at crossfader 4, 8, 12, 16: 0.47, 0.95, 1.42, 1.89 dB, before 0, 0, 1, 1. Neither passes +15 dB. The knob at −5, 0, +5 and +15 dB and a step lock at +12 dB: the same as before within one 16-bit step; offline 192 renders over all 21 values are bit-identical, and the cycles of every block are the same. Not heard on a unit.
- *Fault found and fixed: on FX1 the note releases ignored the project tempo.* Every build up to `e1abcd50` read the tempo at `r6+$13`, its place on FX2 only; on FX1 it took the track's FX2 values instead (120 BPM with FX2 NONE). Package `4cb9e09f` finds its slot when it is picked and reads `r6+$19` on FX1, as Phaser does. 25 December, twin of base `80cbb6d4`, all eleven modules of the set installed, a steady tone that drops 12 dB on one step, REL 1/4: on T1 and on T8 as master, on FX1 and on FX2 alike, 6.4 dB back after 240 ms at 120 BPM and 6.1 dB after 120 ms at 240 BPM. In `e1abcd50` alone, FX1 gave the same 6 dB in 240 ms at both tempos. With a second BUS COMP on FX2 its MIX at 5 or 127 no longer changes FX1's release. Offline, FX1 is bit-identical to FX2 at REL 1/32, 1/4 and 1BAR, 60, 137 and 240 BPM, in three state blocks.
- *THRS glides too,* 25 December, `4cb9e09f` against `e1abcd50`, each alone, RAT 10, REL 1/32. A free triangle LFO at DEP 8 moved the level in steps of 0.9 dB, flat between them; now it moves on in every 10 ms window, by 0.022 dB at most. A scene from −40 to −24 dB at crossfader 4, 8, 12, 16: +0.45, 0.91, 1.36, 1.81 dB, before 0, 0.9, 0.9, 1.8. THRS now stops at 0 dB, its last value. Knobs at rest (−40, −30, 0 dB) and a step lock at −35 dB: the same within one 16-bit step; offline 704 renders with knobs at rest are bit-identical to `e1abcd50`.
- *Beside the other ten modules, with sound,* 25 December, `4cb9e09f` on the twin of base `80cbb6d4`, with Songbook, Arr Rows, Smart Reload, Mute Modes, Play Modes, Kits, Defrost, Push Pull, SIDECHAIN COMP and Quick Resampling, BUS COMP on T8 as master, FX1. Nothing MISSING. Removed over USB (FX NONE and the Part saved first): the take is identical to the one without the effect. Installed again, SYNC TO CARD, a power cycle: all eleven modules, the effect and its knobs are back, and the take is identical to the one before. The other modules were installed, not played.

## Stock flows

Not tested: no side-by-side comparison of stock flows with and without the module has been run. Project save and reload, parameter locks, scenes and an LFO on THRS: in the emulator only (above).

## Sound quality

**Code inspection, 23 December 2026.** A fresh review of the draft found three faults in the sound, all measured offline and fixed; on the unit they ran in `a82e4022` on 28 December, where the author listened to it:

| Fault | Before | After |
|---|---|---|
| SAT's make-up was taken from the left channel only (SAT 127, one side 20 dB quieter) | right +3.9 dB, or −3.5 dB mirrored | each side within 0.3 dB |
| LCMP held its running level for good on a bass 12 dB or more under it | a riff at −30 dBFS untouched; after a 20 dB drop the bass stayed +2.2 dB | evened out in both cases, down to −36 dBFS and after a 30 dB drop |
| LCMP clipped a hot bass before the gain (50 Hz at −1 / −0.5 dBFS, MKUP −5) | 1.8 / 4.3 % distortion | 0.3 % |

Elsewhere the engine is the same to the bit as the one before it: 40 renders each with random knobs and splits for SAT 0 with LCMP OFF, any SAT with the same left and right, and MIX 0, and an LCMP riff within reach of its level. At MKUP 0 LCMP's make-up can still lift a bass above −1 dBFS to full scale, as any gain does.

**Second code inspection, 27 December 2026,** by a session that had not written the code. No serious fault. Two were fixed on 28 December and ran on the unit that day in `a82e4022`; the exact silence was measured in the emulator only:

| Fault | Before (`4cb9e09f`) | After |
|---|---|---|
| With LCMP ON the output kept a constant offset after a bass stopped, since the low band's filter comes to rest a little off zero | −84 dBFS after a 55 Hz tone (SCHP 60, MKUP 0), −67 dBFS at MKUP +15 | exact zeros, for 30, 55 and 90 Hz at every SCHP |
| The gain-reduction bar's drawing did not look again whether a window, another track or MIDI mode had come up since the last tick | in the emulator, 10 of 10 changes from T1 to T2 showed the bar for a moment over T2's FILTER page; not seen on a unit | 0 of 10; it looks before it draws, and the page is drawn again when the bar goes |

Emulator with sound, 28 December, package `a82e4022` against `4cb9e09f`, each alone on the development image of the official base 0.8.12, BUS COMP on T1 FX1. *Silence:* a kick, SCHP 60, LCMP ON, MKUP +15, then STOP: the last second is exact zeros, before one 16-bit step of offset. *The bar:* 10 changes of track while playing, and the PART window opened 10 times: never over another page or the window; `4cb9e09f` failed only at the track change. Back on its page the bar returns.

LCMP now fades out while the bass falls from −60 to −66 dBFS. Elsewhere the sound is the same: of 48 offline renders with random knobs the 24 with LCMP OFF are identical to the bit, and the 24 with LCMP ON differ by −132 dBFS at most.

Offline, on the DSP host (`verify.py`, 143 gates, all pass, 28 December 2026, with the schema of #3109): the compression curve for every ratio, attack and release; SCHP OFF passes the detector exactly; MIX 0 is the dry track exactly; silence stays silent, also after a bass with LCMP ON; SAT 127 gives 2 to 8 % distortion at −12 dBFS; a 15 + 1 frame block split compresses the same as 16 (0.001 dB); LCMP OFF and SCHP OFF are exact, a steady bass keeps its level within 1.5 dB, a decaying riff's notes come closer by at least 1 dB without losing body or level, 2 kHz passes within 0.2 dB, and a steady 40 Hz tone stays under 0.4 % distortion.

`npm run fx:audit` (23 December 2026): its signals rendered through the draft's engine in `dsp_host` at the dearest settings (THRS −40, RAT 10, ATK 0.1, REL AUTO, MKUP +15, SCHP 500, MIX 64, SAT 127, LCMP ON). One check failed, by 0.3 dB: aliasing of a 9102 Hz tone at −12 dBFS is −59.7 dBc against the audit's −60 dBc. The engine before the inspection's fixes gives the same renders to the byte; it comes from SAT's level make-up of 15 December:

| Signal | Out dBFS | Harmonics dBc | Aliasing dBc | Residual dBc | DC dBFS | Rails |
|---|---:|---:|---:|---:|---:|---:|
| 1100 Hz −12 | −15.6 | −59.0 | −81.0 | −77.0 | −126.6 | 0 |
| 1100 Hz −1 | −6.2 | −65.0 | −89.2 | −85.2 | −128.5 | 0 |
| 2701 Hz −12 | −15.7 | −59.7 | −77.5 | −85.7 | −133.7 | 0 |
| 2701 Hz −1 | −6.2 | −65.5 | −86.0 | −94.2 | −133.0 | 0 |
| 5301 Hz −12 | −15.7 | −59.7 | −88.0 | −80.8 | −133.7 | 0 |
| 5301 Hz −1 | −6.2 | −65.8 | −96.5 | −89.3 | −133.9 | 0 |
| 9102 Hz −12 | −15.7 | −132.7 | −59.7 | −81.0 | −133.7 | 0 |
| 9102 Hz −1 | −6.2 | −139.7 | −65.8 | −89.4 | −133.9 | 0 |

- DC: −60 dBFS in gives −49.6 dBFS after 1.5 s alone (limit −45) and −63.7 dBFS under a tone.
- After the input stops: 1 LSB of activity (peak −126.4 dBFS), a note, not a failure. That run had SCHP at 500.
- Aliasing is the saturator's at SAT 127; at SAT 0 there is no waveshaper in the path.

## Performance

**Package `a82e4022`, 28 December 2026** (`device:price --readings 6 --curve T1,T3,T6,T7`, official base 0.8.12, development image, MKII, ScRATCH F06, measured on F03; first measurement, replaced by the one below): at rest frame −0.1, CPU meter +0; in use on T1 FX2 frame +1.3, CPU meter +1.4, DSP +7.6 / +0.1. CPU price 1.3 % of a frame. Admitted on the empty (41.3 %) and the medium pattern (79.9 %), nothing dropped, no stall. The longest-frame curve is noise: −4.8, −3.1, −2.5 and −8.1 points for one to four instances here, and −1.7, +1.9, +2.3 and −1.3 in the procedure's own run with 3 readings (fit: first 1.5, each 0.4). So the "first 0, each 0" it wrote does not show that an instance is free. It also wrote "rest 5.1": the longest frame read 86.9 % with the module installed and unused against 81.8 % before, but its six readings were up to 9.4 points apart; the procedure's own run read 82.8 % against 81.6 %, under the tool's noise limit. The mean frame did not rise in either run. The measurement below replaces it.

**Measured again the same evening on a steadier scene** (same package, base and unit; ScRATCH bank F, 8 readings of 16 s a state, on the medium pattern the tool records itself on F07: T1-T6, steps 1, 5, 9 and 13). Two runs, both listed:

| | run 1, 21:05 | run 2, 21:18 |
| --- | --- | --- |
| Longest frame before (spread) | 83.6 % (3.4) | 83.3 % (3.7) |
| Longest frame installed, unused (spread) | 82.3 % (1.3) | 82.4 % (2.6) |
| Difference at rest | −1.3 | −0.9 |
| Mean frame before, at rest, in use on T1 FX2 | 36.4, 36.5, 37.5 % | 36.4, 36.4, 37.5 % |
| Curve fit: first, each | 1.2, 1.2 | 1.5, 1.5 |

Before the visit I had set my own limit for a steady scene: a spread of at most 3 points. Neither run met it, because of the readings without the module (3.4 and 3.7). Both agree that the module adds nothing measurable at rest. `evidence/frame-cost.json` and `evidence/cpu-price.json` hold run 2, the later one and the dearer per instance: rest 0, first 1.5, each 1.5, CPU price 1.1 % of a frame. Admitted on the empty (41.3 %) and the medium pattern (81.1 %), nothing dropped, no stall.

Earlier packages:

On the unit (`device:price --curve T1,T3,T6,T7`, twin `355cfdfa`, bank M, package `68698f7c`, 14 December 2026):

- At rest and in use: frame interrupt +0, CPU meter −0.1 (no ColdFire cost; the readings' spread is about a point).
- DSP: mean +0, peaks +0.6 and +0.7 points.
- Instance curve on the grid-recorded medium pattern (97 to 102 % of a frame with stock alone): first 0.1, each 0.1.
- Admission: alone on the empty pattern, longest frame 50.8 %; on the medium pattern 95.8 %; no dropped render, no stall.

Offline (`evidence/performance.json`, `npm run perf:audit -- check` passes, stamped):

| Check | Result |
|---|---|
| Cycles | per-sample loop 174 words (`cycle_count.py`); measured 208.75 a sample unsplit, 247.5 worst with a trig split (`dsp_host -meter`, defaults and dearest, 32 renders); 4 a core = 990 of 3120 at worst |
| Against stock | COMPRESSOR 67.44 (3.64x, justified in the record), SPRING REV 257.50, DJ EQ 293.38, the dearest: `benchmark_stock_dsp.py` on the author's OS 1.40C image |
| Stress | eight instances, four a core, eight stems and trig splits, all twelve slots locked each sixteenth plus three LFOs, `-guard -guard-shared -dirty`, 2 s and a 2 s tail: exit 0, no stray write, no clobber, no hang; per-core peak 951.2 a sample |

Written by `device:price --write --curve T1,T3,T6,T7` (package declaring 236 cycles, same twin, 14 December 2026, a second run): CPU price 0.1 % of a frame (`resources.cpuPrice`, `evidence/cpu-price.json`); at rest frame +0.1, CPU meter +0.2; in use DSP +3.7 / +7.6 (peaks +2.5 / +6.9); admitted alone on the empty (49.6 %) and the medium pattern (90.3 %), nothing dropped. Its curve readings (−2.1, +3, −2.8, −3 points over 90.5–96.5 % of a frame) are within the readings' noise; the fit it wrote (`evidence/frame-cost.json`: first 3, each 0, rest 2) is that noise, and the first run's fit was first 0.1, each 0.1.

The trial packages declared 212 executed cycles (the unsplit figure); a release declares at least 236, the worst with a split. The package now declares 250. The unit readings dated 14 December are of earlier builds.
