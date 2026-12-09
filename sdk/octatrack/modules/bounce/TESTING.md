# Bounce In Place testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

Labels below: **measured** (seen in a run named here), **read** (from a document named here, not re-checked), **inferred** (follows from what is read, not seen), **open**.

## Open questions, first

Settle these before building the rest. Each decides part of the design. Addresses are OS 1.40C (MAIN OS SHA-256 of the `.bin` `34695b60…`); no stock bytes are kept here.

| Question | Why it matters | Result |
| --- | --- | --- |
| Does another module already patch the REC key site? | One owner per stock byte. | **Read**, settled: over USB a module reads keys through the base's `module_key` bus ([OCTATRACK_API.md](../../../../docs/OCTATRACK_API.md#core-entry-points)) and patches no key site. Stem Rec's REC detour (`0x40048774`) is in card builds only. `modules:compat` finds no clash with `key:DOWN+REC`. |
| Does stock do anything with DOWN+REC? | A gesture must not move a stock shortcut. | **Measured** (emulator, below): DOWN held + REC (the transport record key ○, code `0x29`) does what REC alone does, toggling GRID RECORDING; DOWN adds nothing. With Bounce, REC alone stays stock and only the combination opens BOUNCE (Stem Rec's UP+REC is the same pattern). |
| Does stock do anything with YES+TRACK? | The fallback gesture. | No longer needed. YES alone on the main screen opens stock's ARM ALL popup (octabam `tools/panel/KEYMAP.md`, **read**), so YES+TRACK would be a poor fallback anyway. Not tested. |
| Does CUE carry a track after its FX? | Merging bakes the FX in by recording CUE. | **Measured in the emulator** (below), not on a unit: with FX1 LO-FI pushed hard, MAIN lost its highs and fell to 3 sample levels, and the CUE bus followed it sample for sample (r = 1.0000, one sample late on the left). CUE carries the track after FX1 and FX2, as core 0's mixdown suggests (octabam `docs/firmware/DSP.md`, "Core 0's frame", **read**). |
| Does a track's recorder take its own output after its FX (SRC3 = the track)? | The single-track bounce relies on it. | **Measured in the emulator** (below), not on a unit: with SRC3 = T1 and FX1 LO-FI, the take played back on a Flex track is T1's crushed output, sample for sample, exactly ten steps later. SRC3's values (**read**, octabam `docs/firmware/PARAM_PAGES.md`, displayed values confirmed on hardware by Bryan T): raw 0 `-`, 1-8 T1-T8, 9 MAIN, 10 CUE. Raw 1 = T1 is measured here; MAIN and CUE are read only. Open: whether the take follows T1's LEVEL (Stem Rec's per-track tap is before the fader; the recorder's own path is not checked). |
| Master track (T8) and Studio mode cue | A take must not record a track twice or miss one. | **Read**: with MASTER TRACK on, the mixdown sums slots 0-6 into T8's input and MAIN is slot 7 (DSP.md). Bounce must refuse T8 as a destination, or handle it, while MASTER TRACK is on. Studio mode: open. |
| Lengths: pattern length, per-track length and scale | The take is one pass of the pattern. | **Read** (octabam `modules/rlen-plen/README.md`, Sam Banks): RLEN counts master-clock 16ths and stops at 64, with no per-track scale term; at MAX the take ends at the next recorder trig. Pattern length and scale: record `0x400eb034 + p·0x8ed8 + b·0x9b340` (scale `+0`, length `−1`, a per-track flag `+1` selecting the track record `0x400e21e0 + t·0x91a`, length `+0x50`, scale `+0x51`). So Bounce computes the take's length from the pattern's or the track's length and scale, not from RLEN. |
| How Bounce sees that the take ended | Once a step while armed, nothing otherwise. | **Read**: a fixed-length take's end is posted at `0x40005e8e`, writing the track's LIMIT word (`0x46c7fe24[track]`); a MAX take never posts it (rlen-plen README). The stock arm writes LIMIT at `0x400069d6` (octabam `verify_rec_threshold.py`). |
| Part fields Bounce writes | Every write is one of these. | **Read** (octabam `docs/firmware/PARTS.md`, `tools/hw/ot_project.py`). Working Part `B + 0x8ed80 + p·0x18b2`, `B = 0x400e21e0 + bank·0x9b340`; per track t, RAM offsets: FX1 id `+0x00+t`, FX2 id `+0x08+t`, machine `+0x22+t` (0 STATIC, 1 FLEX, 2 THRU, 3 NEIGHBOR, 4 PICKUP), Flex slot `+0x2ca+5t+1` (`0x80`-`0x87` = recorder buffers 1-8), recorder setup `+0x602+12t` (INAB INCD RLEN TRIG SRC3 LOOP / FIN FOUT AB QREC QPL CD). A bank file's Part record is 9 bytes later. |
| Changing the machine | The engine must switch voices. | **Read**: stock's only path that runs a machine transition is Part Reload (`0x4004aab4`), which calls `0x400972fc(p, track, old machine)` for each track (PARTS.md). Bounce calls it the same way after writing the machine byte; the unsaved bit (`B + 0x95048`) is set as Part paste does. |
| Pattern trigs and locks of a track | UNDO snapshots and clears them. | **Measured in the emulator** (below), on top of octabam `docs/firmware/STEP_LOCKS.md` and `tools/hw/ot_bank.py` (**read**). A track's pattern record is `B + p·0x8ed8 + t·0x91a`, 0x91a bytes: eight 8-byte step masks at `+0x00` (big-endian, step s = byte 7 − (s−1)/8, bit (s−1) mod 8; mask 0 trigs, 2 trigless lock trigs, 4 recorder trigs A B, 5 C D, 6 SRC3; 1, 3 and 7 not decoded), track length `+0x50`, scale `+0x51`, then 64 steps of 32 lock bytes at `+0x59` (`0xff` = no lock; slots 0-5 PLAYBACK, 6-11 LFO, 12-17 AMP, 18-23 FX1, 24-29 FX2), then 0xc0 bytes not decoded. The current bank keeps a battery-backed copy at `0x1001614e` + the same offset, and its working Parts at `0x100a4ece` (PARTS.md), which stock writes beside the bank. So UNDO copies the whole 0x91a-byte record, undecoded bytes (trig conditions, micro timing) included, and writes both copies back, best through stock's track write `0x40029754(src, pattern, track)` as track paste does (**read**; whether it writes the battery copy itself is open). The board finding on stock's shared pattern undo buffer (#2485) applies: Bounce keeps its own snapshot. |
| Trig key colours, MKI and MKII | The merge display. | **Read**: each trig key has two LED bits, the odd one its second colour (KEYMAP.md, MKII). How BOUNCE takes and returns their lamps: open (Track Solo filters the transmitted row without changing stock's bitmaps). MKI: open. |

## Emulator runs

**2 December 2026, stock gesture probe.** `ot_emu` (octabam `f7d7290`, built on this Mac, arm64), the developer's unmodified MAIN OS from 1.40C, MKII panel, `--rtc host`, an empty staged project, transport stopped, no DSP. Keys through `--live`, a screenshot after each step:

| Keys | Screen |
| --- | --- |
| REC | the GRID RECORDING icon on; REC again, off |
| DOWN held, REC | the GRID RECORDING icon on, as REC alone |
| DOWN held, T2 | T2 selected, as T2 alone |

A first run left stock's SET DATE/TIME prompt open, so DOWN edited the date; it is not counted. The screenshots and the probe script stayed outside the repository.

**2 December 2026, CUE after FX.** Same `ot_emu` and MAIN OS, with `--dsp --sequencer --internal-clock`, white noise on inputs A and B, 3 seconds per render. T1 THRU on A+B, trigs on steps 1, 5, 9 and 13, FX2 empty, CUE on with T1's cue level 127. Two renders, FX1 NONE and FX1 LO-FI with every FX1 knob at 127. Core 0's output words compared over the second half of each render:

| Render | MAIN (words 2, 3) | CUE (words 0, 1) against MAIN |
| --- | --- | --- |
| FX1 NONE | flat noise, 16379 sample levels | r = 1.0000 per side (left one sample late) |
| FX1 LO-FI | 94 % of its energy below a quarter of Nyquist, 3 sample levels | r = 1.0000 per side (left one sample late) |

So the CUE bus is the track after its FX. Not checked: Studio mode, MASTER TRACK, a cue level below 127, a unit. The probe script stayed outside the repository.

**2 December 2026, SRC3 = the track.** Same `ot_emu`, MAIN OS and noise, 120 BPM, pattern 16 steps at 1X. T1 THRU on A+B with PLAY on step 1. T1's recorder: INAB and INCD `-`, SRC3 = T1 (raw 1), RLEN 8, LOOP off, a recorder trig for SRC3 only on step 1. T2 FLEX on recorder buffer 1, FX NONE, PLAY on step 11. Each track's post-FX output read from the read-back (octabam `tools/hw/sos_capture.py`, `readback_tracks`):

| T1's FX1 | T1's output | T2 playing T1's take |
| --- | --- | --- |
| NONE | flat noise | T1's output 55,125 samples (10 steps) later, gain 0.72, residual 0.02 % |
| LO-FI, every knob 127 | 3 sample levels, 94 % of its energy below a quarter of Nyquist | the same: 94 % below a quarter of Nyquist, residual 0.01 % |

So SRC3 = the track records it after its FX, the bounce a single track needs. The gain is T2's playback level, not measured further. Not checked: whether the take follows T1's LEVEL, FX2, a unit. The probe script stayed outside the repository.

**2 December 2026, a track's pattern record.** Same `ot_emu` and MAIN OS. Known values written into bank 1, pattern A01, T3 of an empty project: trigs on steps 1, 5, 9 and 13, a trigless lock trig on step 3, a recorder trig A B on step 5 and SRC3 on step 9, track length 32, three locks (step 1 FX1 B = `0x55`, step 3 PLAYBACK C = `0x21`, step 13 FX2 F = `0x7f`). Loaded with `--dsp --sequencer`, then the bank's RAM and its battery-backed copy dumped (`--mem-dump`). (Without `--sequencer` the emulator stopped before the project load, and that run is not counted.)

| Field | Address checked | RAM `0x400e3414` | Battery copy `0x10017382` |
| --- | --- | --- | --- |
| masks 0, 2, 4, 6 | `+0x00`, `+0x10`, `+0x20`, `+0x30` | as written | as written |
| length, scale | `+0x50`, `+0x51` | 32, 1X | 32, 1X |
| the three locks | `+0x59 + (s−1)·32 + slot` | as written | as written |
| the whole record | 0x919 bytes of the file's TRAC data | identical | identical |

No other audio track carried a trig. The probe script and dumps stayed outside the repository.

## The 0.1.0 prototype

**2 December 2026.** `bounce.c` compiled with the pinned ColdFire flags and the shared object guard (`generate.py`), and `npm run module:dev -- bounce --build-only` built the package: 4,100 bytes of code and data, 11,072 bytes of zeroed buffers, 5 hook entries, no stock-code sites. `npm run module:doctor -- --draft bounce`: the experimental lines are green. It has not run in the emulator or on a unit: no behaviour below is claimed for it.

Read and not yet checked by a run, each needed by the prototype: stock's track write `0x40029754(src, pattern, track)` takes a pattern index and writes the battery copy; Part paste `0x40029a4c` applies a changed FX id and recorder setup to the engine; the recorder mailbox `0x40005178(track, 0xc010, 1)` starts a SRC3 take at QREC's next PLEN boundary; the pattern's scale mode byte is `pattern + 0x8e55`.

## On the unit

**2 December 2026, prototype 0.1.0 on the developer's MKII.** Release base `ddb56b72…` with 11 kept modules (FM Synth, Sidechain Comp, Recorder Loop, Output Matrix, Quant Live Rec, Bar LED, Grain, ungemach, Resonator, syntiz, USB Audio), OS 1.40C. A RAM trial with `npm run module:dev -- bounce --seconds 900`, never kept; the developer pressed the keys in their own project after a SAVE, its CPU already at 90 % and over in the hours before (the base's `hot` and `shed` incidents). Phases from the trial's readout (`api->value`), the rest as the developer reported it:

| Step | Seen |
| --- | --- |
| DOWN+REC | the BOUNCE window opens; FUNC+PART shows the BOUNCE row |
| Trig keys 1-8 | the merge toggles in the window; the trig key lamps keep showing the pattern (no lamp code yet) |
| YES with the sequencer stopped | the window went to STOPPED - NO BOUNCE within a second: the recorder started at once instead of waiting for the pattern start, and Bounce cancelled because the transport was stopped |
| YES while playing | armed, recorded about 4 s, BOUNCED: the FX1/FX2 bytes were cleared and the Flex slot pointed at the recorder buffer, but the track stayed Grain (a Modwerk machine signs the track in the Part, and Bounce left the signature), so Grain played the take; the old trigs stayed: stock's track write `0x40029754`, called as `(src, pattern, track)`, left the record unchanged |
| UNDO BOUNCE | an unpleasant sound, then no playback |
| 60 s later | the unit restarted (the trial's tick count reset; the base's log has a new boot with no crash record, after one late frame entry); the kept set came back |

Fixed in 0.1.1, not yet run: the pattern record is written directly (working and battery-backed copies, as Pattern Sample Locks does), a Modwerk machine track is refused (MODWERK MACHINE: SET FLEX), the machine transition runs only when the machine byte changes, and YES while stopped waits for PLAY. Open: whether the restart was a power cycle or caused by UNDO. 0.4.0 in the emulator: UNDO after a bounce, a merge and RESET TRACK, and UNDO with nothing to undo, ran without a restart (below); still to run on the unit, several times each.

**2 December 2026, prototype 0.1.1 on the same MKII**, same base and kept set, a RAM trial never kept, in the developer's own project after a SAVE. Readout phases and the developer's report:

| Step | Seen |
| --- | --- |
| T2 active, trig keys 3 and 4 merged, YES while stopped | PRESS PLAY; PLAY armed it; the take ran about one second (readout); BOUNCED |
| The result | the three tracks bounced together into T2, which played the take as FLEX ("it worked fine"); the pass was one track's pattern length, not the longest of the three |
| T1 on Grain, YES | MODWERK MACHINE: SET FLEX, nothing changed |
| UNDO BOUNCE | not tried in this run |

The trial's verdict at 900 s was FAIL: the base's frame guard had skipped 16,749 renders on T1, the Grain track, during the trial, so `module:dev` rolled it back. Bounce has no render or frame hook; the skips are T1's machine over the frame on this project (the reason the developer wants to bounce it). Not checked: whether they were there before the trial.

## The 0.2.0 prototype

**2 December 2026.** Built (`generate.py`), `npm run module:doctor -- --draft bounce` experimental lines green. Not yet run. New, from the developer's report on 0.1.1:

- the merge length where the tracks' passes meet, else the longest;
- Grain and synth tracks bounced as they sound, then PICK FLEX in the chooser;
- the bounced track's AMP set to stock's values, its LFO depths to 0 and its FLEX page and setup to stock's, so the take plays as recorded;
- RESET TRACK (FUNC+PART > BOUNCE), with a confirmation, to a fresh project's STATIC track. Its values are those of a fresh project created by OS 1.40C, the same for every track: read from the fresh project in octabam's tree, not from the OS image.

To run on the unit: a merge of tracks with different per-track lengths; a Grain track bounced, then FLEX picked; AMP and LFO after a bounce; RESET TRACK on a FLEX track and on a Grain track (refused); UNDO after each.

**2 December 2026, 0.2.0 on the same MKII**, same base and kept set, RAM trials never kept, in the developer's own project after a SAVE. The developer reported that everything listed above worked (merge, Grain bounce with PICK FLEX, AMP and LFO, RESET TRACK, UNDO), except:

- T3 and T4, both STATIC, had been merged into T2's bounce (so cued for the take, then muted), then unmuted and reset with RESET TRACK. With a new sample loaded they made no sound. Two diagnostic builds (not committed) read their state while the pattern played: STATIC, FX1 FILTER and FX2 DELAY at a fresh project's values, stock AMP, trigs present, not muted, not cued, not soloed, track level 0x72, and the voice started on each trig. Sample preview was silent too, and so was T3 as FLEX with a sample in its Flex slot. They stayed silent after a SAVE and a power cycle (the developer's), and played again after the project was reloaded, which also undid the session. Cause found in the emulator, below: RESET TRACK's table of fresh values had one zero too many in the second page group, so the bytes after the LFO waves landed one field off. Fixed in 0.2.1.
- After that power cycle, T1 and T2 (the bounced tracks) were silent too: the takes were only in the recorder buffers, which a power cycle empties (no WAV save yet).
- The first 0.2.0 trial was stopped early for the diagnostic build. The diagnostic trials ended clean; the base logged no skipped renders after T1's Grain was bounced.

Changed since: RESET TRACK and the Grain path take a Modwerk machine signature with any version 1-63 (syntiz signs models 1-15; 0.2.0 took 1-9). Not the cause here: T3 and T4 were STATIC before the merge.

## The 0.2.1 prototype

**2 December 2026, the silent tracks, emulator.** `ot_emu` (`--interactive --dsp --frame --mount`, MKII panel) on the development twin of the developer's base `4813a3e5…`, Bounce as a RAM trial over the emulated USB link. Fixture: a fresh project, eight tracks on their own generated sounds (octabam `make_test_audio`), trigs on steps 1, 5, 9 and 13, FX off. Levels are each track's RMS in the emulator's per-track output over about 0.5 s of emulated playing, so they compare tracks in one run, nothing more. Not hardware evidence.

| Build | Steps | T3 | T4 | Others |
| --- | --- | --- | --- | --- |
| none (stock) | play | 94 | 115 | play |
| 0.2.0 | RESET TRACK on T3 (no merge), four trigs on T3, play | **0** | 117 | play |
| 0.2.1 | the same | 90 | 115 | play |
| 0.2.1 | T2 bounced with T3 and T4 merged (BOUNCED; T3 and T4 muted) | 0 (muted) | 0 (muted) | play |
| 0.2.1 | then T3 and T4 unmuted | 91 | 117 | play |
| 0.2.1 | then RESET TRACK on T3 and T4, four trigs each, play | 91 | 113 | play |

- **Cause, measured.** After 0.2.0's RESET TRACK, T3's Part bytes at `+0x2f2 + 30t` (LFO PMTR and WAVE, then the other setup pages) matched the untouched T2 and T4 up to byte 13, and from byte 14 on were theirs shifted one byte later: `FRESH` had seven zeros where a fresh project has six. Which field silences the voice was not isolated. The merge alone leaves T3 and T4 playing; RESET TRACK alone silences the track. So the developer's case was RESET TRACK. A Part reload rewrote the bytes, which is why reloading the project brought the sound back.
- **Fix.** `FRESH` corrected; after RESET TRACK in 0.2.1, T3's and T4's Part bytes equal T2's in that group. `verify.py` now compares `FRESH`, range by range, with all eight tracks of a fresh project's Part 1 (octabam's `out/fresh/image/NOPROJ`, on the developer's computer; slot bytes excluded); it fails on 0.2.0's table at byte 14 and passes on 0.2.1's.
- **Not tested** in this run: sample preview on a reset track, a reset FLEX track with a sample in its Flex slot, SAVE and power cycle after a reset, UNDO of a reset, and 0.2.1 on a unit.
- **Driving note.** FUNC+PART reopens on the row last used, so a scripted run must read the screen before pressing YES: one run here pressed UNDO instead of RESET TRACK and is not counted.

## The 0.3.0 prototype

**3 December 2026, emulator only.** Same `ot_emu` setup as 0.2.1 (above), now with `--card-rw` so the card image keeps what the firmware writes; the card was read back with octabam's `emu_card.extract_image`. The fixture adds pattern A02 in PER TRACK mode (T1 16 steps, T2 12 steps, 1X). Not hardware evidence.

| What | Steps | Seen |
| --- | --- | --- |
| WAV save | T1 bounced alone on A01 | BOUNCED, SAVED AS / `B1-261203-0036`; on the card `AUDIO/B1-261203-0036.wav` (RIFF, 2 channels, 44,100 Hz, 16 bit, 88,200 frames = one 16-step pass at 120 BPM, peak 8,320) and its 832-byte `.ot`; T1's sample name on the main page became the file's; T1 then played at its level before the bounce (251 against 246) |
| Name taken | T1 bounced again in the same minute | `B1-261203-0036-2.wav`; the first file left as it was |
| Cue level 0 | T2's cue level set to 0 (MIDI CC 47, channel 2), T2 merged into T1, YES | T2 CUE LEVEL IS 0, nothing armed; cue level put back to 108 |
| MASTER TRACK | CONTROL > AUDIO > TRACK 8 MASTER (`0x80000034` = 1); BOUNCE on T8, YES; then BOUNCE on T1 with T8 merged, YES | T8 IS THE MASTER TRACK both times, nothing armed |
| PER TRACK length | A02, BOUNCE on T2; then T1 merged | PASS 12 STEPS; PASS 48 STEPS (where 16 and 12 meet) |
| PER TRACK start | A02, T2 left with one trig on step 1, bounced three times at different moments | each take 66,150 frames (12 steps), the hit at frame 0 and nowhere else: the take starts on the track's own step 1, not on the master pattern's (a chance match would be 1 in 27) |
| UNDO | UNDO after the third T2 bounce | UNDONE; T2's Flex slot stayed the recorder buffer, as the bounce before it left it |

The emulator's clock stood at 00:36 throughout, so every name has that minute. Not tested: a save onto a full card (stock shows its own error and never calls back; Bounce gives up after a while and the take stays in the buffer), SAVE SAMPLES TO = PROJECT, a project save and reload after a bounce, a power cycle, studio cue mode, MAIN TO CUE, and everything on a unit.

**3 December 2026, 0.3.0 on the developer's MKII**, a RAM trial never kept. The developer reported that it "worked totally fine", and that they tried everything listed for 0.3.0 but a full card: bouncing one track and merged tracks, the WAV save, RESET TRACK and UNDO. The base and the exact steps are not recorded: this is their report, not a test record.

## The 0.4.0 prototype

**3 December 2026, emulator only.** It is the same `ot_emu` setup as 0.3.0, and the package was built from this commit's `bounce.c` (`module:dev --build-only`). The LED bitmaps were read with `mem:0x460ba98c:36`: the steady bytes, the bytes last sent to the panel at `+0x11`, and the timed bytes at `+0x22`. This is not hardware evidence.

| What | Steps | Seen |
| --- | --- | --- |
| Lamps, stopped | T1 active, DOWN+REC; then trig key 3 | steady and sent row 0: `00` before, `01` (key 1 red) once open, `21` (key 1 red, key 3 green) after trig key 3; the screen showed T1 and T3 inverted |
| Lamps, playing | PLAY, then DOWN+REC, trig key 3; eight readings 0.25 s apart; YES (armed), four more | `21` in 11 of 12 readings; one, just after YES, showed stock's running light (`0c`) in both the steady and the sent byte: stock drew a step before Bounce's next tick. On a unit that is at most one UI tick (1/60 s); not yet seen by eye |
| Lamps back | NO while armed (BOUNCE CANCELLED); PLAY while open closes BOUNCE | stock's running light again on the next readings (`c0`, `03`, `0c`); `00` once stopped |
| Full bounce | T1 alone, playing | phases WAIT, ARMED, RECORDING, SAVING, then BOUNCED, SAVED AS `B1-261203-1848`; afterwards stock's running light on the lamps |
| UNDO after a bounce | FUNC+PART > BOUNCE > UNDO | UNDONE; T1 sounding again (stem level 215) |
| UNDO with nothing to undo | the same again | NOTHING TO UNDO |
| UNDO after a merge | T1 with T3 merged, bounced; then UNDO | after the bounce T3 at 0 (muted); after UNDO T3 at 82, T1 at 215, as before |
| UNDO after RESET TRACK | T2: RESET TRACK, YES; then UNDO, then UNDO again | RESET T2 asked first, TRACK RESET, T2 at 0 (no trigs); UNDONE, T2 at 161 as before; then NOTHING TO UNDO |
| No restart | the whole run | the trial's tick count rose steadily (1,469 to 4,543), the slot stayed running |

The stem levels vary by run: three readings in a row, with nothing changed, gave 212, 298 and 212 for T1, every track rising together. Compare a track against the others in the same reading, not across readings.

Changed after this run, built but not run: every save that fails (stock's error, no answer within 30 s, which a full card gives, no free name, the pool not ready) now shows NOT SAVED: TAKE IN BUFFER / SAVE IT IN AUDIO EDITOR until a key, instead of a short message or closing silently after 100 s. The developer's suggestion, 3 December 2026.

Changed after this run, built but not run: the colours. At the developer's request (3 December 2026) every key that can be tapped lights yellow (the trig keys have no white) and the tracks in the take green, the active one included; key 8 stays dark while MASTER TRACK is on. (Later the destination went back to red, as the README describes; the developer saw that version, package `cc70165e`.)

Not tested in 0.4.0: the lamps on a unit (MKII or MKI), by eye; another module lighting trig keys 1-8 at the same time; everything still open from 0.3.0.

### Bounces in the project's BOUNCES folder

**3 December 2026, emulator only**, after the unit run below, so that run's package (`22e9087c`) saved to SAVE SAMPLES TO's folder. At the developer's request, the WAV now always goes to `<project>/BOUNCES/`. Same `ot_emu` setup, package built from this change. SAVE SAMPLES TO was AUD POOL (`0x800000a4` = 0), the case the change must override. Not hardware evidence.

| What | Steps | Seen |
| --- | --- | --- |
| First attempt | the WAV path forced for the write only | the WAV and `.ot` landed in `BOUNCE/BOUNCES/`, but BOUNCE said NOT SAVED: stock's assign step builds the slot's path from SAVE SAMPLES TO again, after the write, and looked in the pool. Fixed: Bounce now runs that step itself, with the setting forced for that call too |
| Folder made | T1 bounced, no `BOUNCES` folder yet | BOUNCED, SAVED AS `B1-261203-2012`; on the card `BOUNCE/BOUNCES/B1-261203-2012.wav` (352,844 bytes) and its `.ot` |
| Folder there | T2 bounced | BOUNCED, SAVED AS `B2-261203-2012`, beside the first |
| Setting kept | `0x800000a4` read before and after | 0 both times |
| Project save | PROJECT > SAVE, YES | `project.work` and `project.strd`: `PATH=BOUNCES/B1-261203-2012.wav` and `PATH=BOUNCES/B2-261203-2012.wav` |
| Reload | PROJECT > RELOAD, YES | the track showed `B2-…-2012` again once loaded |

**3 December 2026, on the unit, as reported by the developer.** The developer's MKII, OS 1.40C, base `ddb56b72`, a RAM trial of package `cc70165ee9ed5364a3034a276af2ddbc6a1b1b9920fffc3ff733c8a56b4f6a98` through `npm run module:dev -- bounce`, USB disk mode off, never kept. The developer reported that everything worked, that the WAVs were saved into the project's `BOUNCES` folder, and that the trig key lamps were as designed. The trial's readout showed no refusals over about 270 s. The agent did not see the card or the unit itself.

Not tested: a project that was never saved (`<set>/AUDIO/BOUNCES/`), USB disk mode during a save (stock's folder call is a stub then, so it should read NOT SAVED), a project save and power cycle after a bounce on this package, and the test procedure's unit steps on this package (its CPU reading is below).

### The PICK FLEX popup, and PROJECT > SAVE TO NEW

**3 December 2026, emulator only** (`ot_emu`, the twin, MKII), package `1dcee07b1f0faaaba282132bf362ca4fca137b91928c8f30609842c3b339a565` (`1dcee07b`). Not hardware evidence.

| What | Steps | Seen |
| --- | --- | --- |
| A bounce with this build | T1, DOWN+REC, YES, PLAY | BOUNCED, SAVED AS `B1-261203-2156`, in `BOUNCE/BOUNCES/` |
| SAVE TO NEW | stopped, PROJECT > SAVE TO NEW, a new name, YES | SYNCING PROJECT, SAVING AS NEW, THE NEW PROJECT IS NOW ACTIVE. The new project folder has its own `BOUNCES/` holding `B1-261203-2156.wav` (byte for byte the same as the original) and its `.ot`, and its `project.work` names `PATH=BOUNCES/B1-261203-2156.wav` |
| FUNC+SRC | T2, FUNC+SRC | SRC SETUP opens on the MACHINE list (STATIC, FLEX, THRU, NEIGHBOR, PICKUP), where the player picks FLEX |

**The popup on the unit, as reported by the developer:** package `1dcee07b` in a RAM trial on their MKII, release base `ddb56b72`, a Grain or synth track bounced. The trial's readout went RECORDING, then the popup (phase 9) for about 48 s, then the strip (phase 6), then the saved message (phase 4), and then closed, with no refusals: the popup appeared, a key closed it, FLEX was picked, and the take was saved. The developer found the popup too big and detailed, so it now has two lines: TAKE RECORDED, then CHANGE T*n* TO FLEX. The two-line version was then seen on the unit with package `196de6d7` ([below](#the-040-test-procedure-on-the-release-candidate)). Reloading a project made with SAVE TO NEW: not tested.

## The 0.4.0 test procedure on the unit

**3 December 2026, the developer's MKII.** OS 1.40C. The development twin `4813a3e5` was RAM-booted with the developer's OK, never flashed; a power cycle returns the unit to release base `ddb56b72`. Source revision `9f17972c1`, clean tree. Package `bounce.mwrm`, SHA-256 `22e9087cf901cbd5368e17e1dcfc71e5c8d686faaed96e833741ba199478c00d` (`22e9087c`). The developer's own project was loaded. Bank A's Part 1 had unsaved changes and was left alone. The run used bank B, pattern B01, Part 1, whose working copy equalled its saved one (preflight: ready). Nothing was kept and the project was never saved.

`npm run test:procedure -- bounce` stopped at its preflight on bank A: a changed Part, a pattern with trigs on 8 tracks, and no MIDI bridge. Its steps were then run one by one on bank B, with the commands from `--plan`:

| Step | Result |
| --- | --- |
| 1 Software checks | `module:doctor -- --draft bounce`: passed (experimental lines green) |
| 2 Beside every other module | judged by step 1's compatibility line (a draft) |
| 3 Name the build | `module:dev -- bounce --build-only`: SHA-256 `22e9087c…` |
| 4 DSP cost model | `cycle-scan.mjs check`: passed |
| 5 Emulator rehearsal | not run by the procedure; the 0.4.0 emulator run is above |
| 6 Read the unit | status, Part state and inventory read; nothing installed |
| 7 Scripted unit pass | `device:test`: passed. Trial in RAM, rolled back; self-test passed; Part switches 12 of 12; inventory the same afterwards |
| 8 Soak | **not run**: the twin offers the Mac no USB MIDI port (only mass storage), so the soak's program changes cannot reach it |
| 9 Cost on the unit | `device:price`, 3 readings of 8 s a state, B01 playing: below |
| 10 Put back | inventory as before; Part 1 on B01: nothing to put back, working = saved |

**CPU.** The share of the frame interrupt, and the CPU meter:

| State | Frame interrupt | Longest frame | CPU meter |
| --- | --- | --- | --- |
| Before (no module), `device:price` | 28.9 % | 39.2 % | 41.6 % |
| Installed, BOUNCE closed (at rest), `device:price` | 28.8 % (adds −0.1, within the readings' spread) | 39.1 % | 41.5 % |
| Installed, B01 playing, 2 s windows just before each take (3 takes) | 29.3 % | 39.1–39.4 % | 41.8–41.9 % |
| While a take records: T4 alone, a window from the recorder's start to its end, 1.7 s (16 steps at 141 BPM), 3 takes | 35.2–35.4 % | 53.6–54.0 % | 51.0–51.5 % |

The take adds about 6 points of the frame interrupt and 9.5 of the CPU meter while it records, and none were skipped. While recording, Bounce's own tick only reads the recorder's flag and the transport, so the rise is most likely stock's recorder writing the take. That is an inference: a stock recording of the same track, without Bounce, was not measured.

**CPU on the release candidate, package `196de6d7`.** 3 December 2026, the developer's MKII. The development twin `4813a3e5` was RAM-booted, never flashed; a power cycle returns to release base 0.8.5 (`ddb56b72`). Package SHA-256 `196de6d7ea754be27946d6090b2f1346b00f6eb172d5e5e928fe2aa029571458`: the build with the BOUNCES folder and the two-line popup (source `64d32dc44`). Project SALVA 4, bank B, pattern B01, Part 1, at 141 BPM. On the twin's boot, the project showed stock's SOME ERRORS OCCURED, 'PARSE ERROR' prompt; NO let it load. That prompt comes from bank 16's file, which was damaged on 28 November, before this module existed.

| State | Frame interrupt | Longest frame | CPU meter |
| --- | --- | --- | --- |
| Before (no module), `device:price --write`, 3 × 8 s | 23.7 % | 32.0 % | 36.1 % |
| Installed, BOUNCE closed (at rest), same | 23.7 % (+0) | 32.1 % | 36.2 % (+0.1) |
| Installed, B01 playing, 2 s just before each take (3 takes) | 25.2–25.3 % | 34.4–34.7 % | 37.8–38.0 % |
| While a take records: T4 alone, from the recorder's start to its end (about 4,510 frames), 3 takes | 31.1–31.2 % | 49.4–49.6 % | 47.6–47.9 % |

`device:price --write` wrote the price (0 % of a frame) into the manifest and its readings into `evidence/cpu-price.json`. While recording, the take adds about 6 points of the frame interrupt and 10 of the CPU meter, as on `22e9087c`, and no frame was skipped. Each take was saved (`B4-261203-…`); after each, UNDO put bank B's Part 1 back byte for byte equal to its saved copy. The trial was rolled back. The base's CPU refusal count, already 297 from the price runs, rose to 477 while B01 played in the trial. Bounce has no render; what the base refused was not read.

**Edge cases on the unit.** All on T4 of B01, the pattern playing; the trial readout's tick count rose throughout, and `health` showed no crash and no stall:

| Case | Seen |
| --- | --- |
| A bounce, then UNDO (4 times) | each take saved as a WAV named `B4-261203-…` (the first `B4-261203-1915`), a free name each time; after each UNDO bank B's Part 1 equalled its saved copy byte for byte. Before UNDO the working Part differed exactly in T4's FX1, FX2, machine (FLEX) and Flex slot (recorder buffer 4) |
| A merge (T4 with T3), then UNDO | BOUNCED, SAVED AS `B4-261203-1922-2`; T3 was already muted in this project, so the mutes stayed `0x7c00`; after UNDO the Part equalled its saved copy and the mutes were unchanged |
| RESET TRACK on T4, then UNDO | RESET T4 asked first, YES: TRACK RESET, T4 STATIC; after UNDO the Part equalled its saved copy |
| A restart after UNDO (0.1.0's open question) | none in 6 UNDOs, over about 9 minutes of trial |

The takes' WAV files stay on the developer's card (UNDO never deletes them).

**Not run on the unit:**
- the soak;
- a project save and reload, and a power cycle, after a bounce;
- a WAV save onto a full card;
- the lamps by eye;
- the agent's step 11 screenshots of every screen;
- the submitter's stage 12.

Once during the run, stock's Part Edit window was open on PART's actions, SAVE ALL highlighted. No script had sent FUNC+PART at that point, and it was closed without YES. The saved Part was checked afterwards and was unchanged.

**3 December 2026, the developer at the unit**, after this run. The developer's report, not a test record:
- **Lamps.** The 0.4.0 build showed tappable keys yellow and the tracks in the take green. On their request the active track is now red, merged tracks green and the other tappable tracks yellow (the keys have only red and green, so no white). The red build is built but not yet seen.
- **Power cycle.** After a bounce, a project save and a power cycle, the take was still there ("power cycle works").

## The 0.4.0 test procedure on the release candidate

**3 December 2026, the developer's MKII.** OS 1.40C. The development twin `4813a3e5` was RAM-booted again after a power cycle, never flashed. Release base 0.8.5 (`ddb56b72`) is flashed. Source `72af1cd79`. Package SHA-256 `196de6d7ea754be27946d6090b2f1346b00f6eb172d5e5e928fe2aa029571458`, the same package the CPU reading above priced. Project SALVA 4 (its bank 16's parse error prompt answered NO, as above), bank B, pattern B01, Part 1, working = saved. Nothing was kept and the project was never saved.

`npm run test:procedure -- bounce` stopped at its preflight again: no MIDI bridge, since the twin offers the Mac no USB MIDI port. Its steps were run one by one with the commands from `--plan`:

| Step | Result |
| --- | --- |
| 1 Software checks | `module:doctor -- --draft bounce`: experimental lines green; cross-compatibility installs beside every active module and the base |
| 2 Beside every other module | judged by step 1's compatibility line (a draft) |
| 3 Name the build | `module:dev -- bounce --build-only`: SHA-256 `196de6d7…` |
| 4 DSP cost model | `cycle-scan.mjs check`: passed |
| 5 Emulator rehearsal | not run by the procedure; this build's emulator runs are above |
| 6 Read the unit | status, Part state (Part 1 on B01, working = saved) and inventory (empty) read |
| 7 Scripted unit pass | `device:test`: passed. Trial in RAM, rolled back; self-test passed; Part switches 12 of 12; inventory unchanged |
| 8 Soak | **not run**: no USB MIDI port on the twin |
| 9 Cost on the unit | `device:price --write`: the CPU section above (0 % of a frame at rest; `--curve` is for machines and effects) |
| 10 Put back | inventory empty; Part 1 on B01: nothing to put back, working = saved |

**Edge cases by hand**, on T4 of B01, in one trial, rolled back:

| Case | Seen |
| --- | --- |
| Three bounces of T4, each then UNDO (the CPU readings) | each saved as `B4-261203-…`; after each UNDO bank B's Part 1 equalled its saved copy byte for byte |
| The windows | BOUNCE T4 with PASS 16 STEPS, TRIG 1-8: MERGE, YES: REC NO: CLOSE; T3 tapped and shown inverted beside T4; PRESS PLAY; WAITS FOR PATTERN START |
| A merge (T4 with T3), twice | RECORDING, then BOUNCED and saved; T3 muted afterwards (`0x80000008` = `0x400`); T4 FLEX on the take |
| UNDO after the merge | UNDONE; mutes back to 0; the Part equalled its saved copy |
| RESET TRACK on T4, then UNDO | RESET T4: STOCK STATIC TRACK, NO TRIGS, NO LOCKS, YES: RESET NO: BACK; YES: TRACK RESET; UNDO: UNDONE, the Part equalled its saved copy |

**An unexplained popup.** After the first merge, stock's PART menu (RENAME, RELOAD, SAVE, SAVE ALL, with SAVE ALL highlighted) was open over the main screen. It was found at the next screenshot, about two minutes after the take. No script had sent PART or FUNC+PART in that trial, and in the earlier 0.4.0 run the same window turned up once. It was closed with NO, and the saved Part was unchanged. It did not come back in the second merge (screenshots every 1.5 s for 21 s), after the UNDO that restored the mutes, or in the three plain bounces. Cause not found: Bounce's mute redraw call ran in the UNDO without it, and a key pressed at the unit was not ruled out. The developer never saw it in their own runs and takes it for an artefact of the agent's scripted session on the development twin; it stays recorded here as seen only there.

**The developer's own test of package `196de6d7`, as reported** (3 December 2026, the same MKII, in a RAM trial, never kept):
- the two-line popup, TAKE RECORDED / CHANGE T*n* TO FLEX, read right;
- a project save, reload and power cycle, and playing the bounced tracks, worked as they did on the earlier 0.4.0 builds (reported as "tested ... too", without details per step).

**Not run:**
- the soak;
- a WAV save onto a full card;
- a project never saved;
- the submitter's stage 12.

## The release run: test:procedure on package 196de6d7

**3 December 2026, the developer's MKII**, OS 1.40C. Development twin `7d1223b1` of base 0.8.5, built from the developer's own 1.40C with `--usb-midi` added (the earlier twin `4813a3e5` offered no USB MIDI port, which the soak needs), RAM-booted, never flashed. Release base 0.8.5 (`ddb56b72`) stays flashed. Source `02cd1555` (the draft, before the listing commit; the listed folder builds the same package). Package SHA-256 `196de6d7ea754be27946d6090b2f1346b00f6eb172d5e5e928fe2aa029571458`. Bank B, pattern B01, Part 1. `npm run test:procedure -- bounce`, 394 s:

| Step | Result |
| --- | --- |
| 1 Software checks | passed (`module:doctor -- --draft bounce`) |
| 2 Beside every other module | not run on the unit; `modules:compat` installs it beside every active module and the base |
| 3 Name the build | passed: `196de6d7` |
| 4 DSP cost model | passed |
| 5 Emulator rehearsal | passed (twin `7d1223b1` in `ot_emu`, not hardware evidence) |
| 6 Read the unit | passed: Part 1 on B01, working = saved; the procedure saved that Part once (unchanged) so that its RELOAD works at the end |
| 7 Scripted unit pass | passed (`device:test`, 12 Part switches) |
| 8 Soak | passed: 2,400 operations in 122 s (19.7 a second), health replies median 12 ms, most 48; Part 1 reloaded afterwards, working = saved |
| 9 Cost on the unit | passed: frame interrupt 28.4 % before and 28.4 % installed and unused (0 points), CPU meter 41.0 % and 40.7 %, B01 playing |
| 10 Put back | passed: inventory empty, Part 1 working = saved |

Steps 11 and 12 (by hand, and the developer's stage) are the runs on the same package recorded above: the edge cases on twin `4813a3e5` and the developer's report.

**A test-tool fix found on the way.** The first run of this procedure failed at the soak's put-back: the device tool's RELOAD sent FUNC+PART, UP x3, DOWN, YES, made for stock's one-column PART menu. With Bounce installed the base opens its two-column Part Edit window, which remembers its cursor (it was on BOUNCE > UNDO), so those keys landed on BOUNCE's actions: the readout showed RESET TRACK's confirm (phase 7), then NO cancelled it and nothing was reset. The tool now presses LEFT, UP x3 and RIGHT first, which reaches PART's actions in the two-column window and changes nothing in stock's menu (both seen on the unit, screenshots, 3 December 2026). Commit `02cd1555`.

## The release run: test:procedure on package ad2b4cfe

**4 December 2026, the developer's MKII**, OS 1.40C. Development twin `7d1223b1` of base 0.8.5 (built from the developer's own 1.40C with USB MIDI, RAM-booted, never flashed); release base 0.8.5 stays flashed. Source `819162bc`. Package SHA-256 `ad2b4cfeab5688dea5c003cb56ebb07be92454035b051df2b608fc07c81188ea`. Bank B, pattern B01, Part 1. `npm run test:procedure -- bounce`, 411 s:

| Step | Result |
| --- | --- |
| 1 Software checks | passed (`module:doctor -- bounce`) |
| 2 Beside every other module | passed |
| 3 Name the build | passed: `ad2b4cfe` |
| 4 DSP cost model | passed |
| 5 Emulator rehearsal | passed (twin `7d1223b1` in `ot_emu`, not hardware evidence) |
| 6 Read the unit | passed: Part 1 on B01, working = saved |
| 7 Scripted unit pass | passed (`device:test`) |
| 8 Soak | passed: 2,400 operations in 120 s (20 a second), no crash, stall, freeze or skipped track; Part 1 reloaded, working = saved |
| 9 Cost on the unit | passed: frame interrupt 28.6 % before and 28.6 % installed and unused (0 points), CPU meter 41.1 % and 40.9 % |
| 10 Put back | passed: nothing to put back, Part 1 working = saved |

Step 11 (by hand) is the review-fix table below, on the same package.

**Step 12, the developer's own test of package `ad2b4cfe`, as reported** (4 December 2026, the same MKII, a 30-minute RAM trial, never kept). The developer was asked to check a plain and a merged bounce by ear, a cancel followed by UNDO of the earlier bounce, a mute changed while a take was armed, a project save, reload and power cycle with the bounced tracks, and a Modwerk machine track through the PICK FLEX popup, and reported "all tested", without details per step. The trial ran on the flashed release base 0.8.5 (`ddb56b72`), not the development twin. Its readout (phase, merged tracks, transport, recorder, UNDO bit) shows a T1 take whose track was a Modwerk machine: the PICK FLEX popup and strip (phases 9 and 6), then the bounce finished and UNDO ready; a merged take of T2 with T3 and T4, finished and saved, UNDO ready; and an UNDO about two minutes later.

## The review fixes, package ad2b4cfe (unit)

A code review of 196de6d7 found four faults: arming a take dropped the last UNDO even when the take was then cancelled; a cancel after a pattern change on the same Part left the recorder setup as Bounce had set it; a cancel or a take's end put back every mute as it was when the take was armed, undoing mutes the player changed meanwhile; and WAITS FOR PATTERN START was long for the window. Package `ad2b4cfe` takes UNDO's copy at the take's end, keeps only the track's 12 recorder bytes while armed, puts them back while the same bank and Part are loaded (any pattern), puts back only the cue bits a merged take set, and reads WAIT.

**4 December 2026, the developer's MKII**, OS 1.40C, development twin `7d1223b1` (RAM-booted), package `ad2b4cfe` in a RAM trial, rolled back. Bank B, Part 1, T4; T1, T2, T6 and T7 muted (`0x6300`). Readings from the trial's readout (phase, UNDO bit), `mem` reads of the mutes and of Part 1's working and saved copies, and screenshots:

| Case | Seen |
| --- | --- |
| A bounce of T4 (stopped, YES, PLAY) | the take in 4.8 s, T4 FLEX on `B4-261204-0104`, UNDO ready, T4's recorder bytes back (`010140000901000000ffff00`), mutes unchanged |
| Arm again stopped, NO | BOUNCE CANCELLED, UNDO still ready, recorder bytes back |
| Arm while playing, NO | the armed window read WAIT; cancelled, UNDO still ready |
| Merge T3, arm, mute T5 (FUNC+T5), NO | cue bits set while armed (`0xc6300`), T5 muted (`0xc7300`); after NO `0x7300`: T5 stays muted, the cue bits gone |
| Arm on B01 (recorder bytes `00000f0004...`), PATTERN+TRIG2 (B02, Part 1 too), NO | recorder bytes back to `010140000901000000ffff00`, the screen on B02 |
| UNDO of the first bounce, after those cancels | UNDONE, T4 STATIC on its sample again, Part 1 working = saved, mutes `0x6300` |
| Merge T3, play, mute T5 near the take's end | mutes after the take `0x7700`: T3 muted by the bounce, T5 kept, no cue bits; UNDO then `0x7300` (T3 back, T5 kept), Part 1 working = saved |

Not run by the agent on this package: a Modwerk machine track (the take's end now snapshots before the PICK FLEX popup; with the popup abandoned, UNDO is not ready). The developer's report covers it, as reported.

## Key-press cost, package ad2b4cfe (emulator)

**4 December 2026, `ot_emu`**, the same setup as below (octabam `f7d72906`, `--dsp --frame`, MKII panel, twin `4813a3e5`, the BOUNCE card), package `ad2b4cfe` in a trial. Not hardware evidence.

| Press | Executed instructions |
| --- | --- |
| DOWN+REC (opens BOUNCE) | 427 |
| Trig key 2 (merge T2) | 253 |
| YES (arms the merge, stopped) | 67,320 |
| The take's end, in the UI tick while playing (UNDO's snapshot, Flex conversion, mutes, the save started) | 2,447,620 |
| UNDO of that bounce | 138,506 |
| RESET TRACK's YES | 247,832 |
| UNDO of the reset | 145,079 |
| A UI tick otherwise | about 6,000 to 10,000 |

**Stress run:** as below, with A01 playing: 20 RESET TRACK and UNDO pairs, 10 on Part 1 and 10 on Part 2 after STOP, PLAY and a Part change. The readout counted 20 resets and 20 undos, the UI tick count rose throughout (to 7,182), the slot stayed running. `npm run perf:audit -- check evidence/performance.json`: worst event 2,447,620 of 26,600,000 (9 %), 40 presses while playing, no hang.

## Key-press cost, package 196de6d7 (emulator)

**3 December 2026, `ot_emu`** (octabam `f7d72906`, `--dsp --frame`, MKII panel) on the development twin `4813a3e5` of base 0.8.5, the developer's MAIN OS 1.40C, an emulated card with the BOUNCE project. Package `196de6d7` in a trial (`device.mjs try`), the same package the unit ran. Instructions counted with `watch`/`hits` between the base's key call (`0x40061dc8`) and its return, and its UI tick call (`0x40061e94`) and its return; each count includes the stock code and interrupts that ran inside the call. Not hardware evidence.

| Press | Executed instructions |
| --- | --- |
| DOWN+REC (opens BOUNCE) | 10,486 |
| Trig key 2 (merge T2) | 253 |
| YES (arms the merge, stopped) | 161,103 |
| The take's end, in the UI tick while playing (Flex conversion, mutes, the save started) | 2,394,862 |
| UNDO of that bounce | 145,880 |
| RESET TRACK's YES | 247,170 |
| UNDO of the reset | 159,433 |
| A UI tick otherwise | about 6,000 |

**Stress run:** with B01 playing, ten RESET TRACK and UNDO pairs on T1 in Part 1; STOP, PLAY, Part 2 (PART held, RIGHT); ten more pairs. The trial readout counted 20 resets and 20 undos, the UI tick count rose throughout (2,914 to 5,184), the slot stayed running. `npm run perf:audit -- check sdk/drafts/bounce/evidence/performance.json`:

| Check | Result |
| --- | --- |
| record | key-press coldfire record for bounce@0.4.0-experimental |
| cycles | worst event 2,394,862 of 26,600,000 cycles (9 %) |
| stock benchmark | none: a key-press module adds nothing to the frame interrupt |
| stress | 40 presses while playing, no hang |

After the take, the emulator showed stock's SET DATE/TIME window over the main screen (closed with NO); the bounce had finished and saved. It was not seen on the unit, whose clock is set.

## Stock flows

Not tested. To compare with and without the module: REC alone (grid recording), TRACK + REC1/2/3 sampling, recorder trigs and RLEN, CUE routing and Studio mode, Part Edit's stock rows, Part Reload and Save, project save and reload, stock track mute.
