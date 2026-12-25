# Improved Machine Browser testing

## 0.2.0-experimental

FUNC + YES loads the outlined machine and leaves the list open; NO, the page keys and a change of track keep the machine loaded last, and no longer undo SRC knobs turned over MIDI while the list was open, with or without a FUNC + YES. Scrolling, the section jumps and YES are 0.1.0's code.

Source: fingerprint (`sha256` of `sha256sum build.json src/ar2-1.74.h src/main.c`) `74719f66…5cf9` (`evidence.sourceSha256`). Every build below has this source. The rig is `rytm_test.py` ([TEST_RUNNER.md](../../../machines/analog-rytm-mkii/TEST_RUNNER.md)), the cases are in [`tools/cases/improved-machine-browser/`](../../../machines/analog-rytm-mkii/tools/cases/improved-machine-browser/); they read the machine and its knobs from the engine's memory, not only from the screen.

### Hardware

Analog Rytm MKII, OS 1.74, from RAM, 23 Dec 2026, the author's automated rig on a scratch project, with the author's go:

- **BP01** (sha256 9647faf4, set CRC 30775e61): this module alone on this repository's development base (send-bus, 01c31caf), 3 minutes. The seven cases below pass; the screens of `func-yes`, `close`, `popup` and `pad` were looked at.
- **BY04** (sha256 36ad715f, set CRC dca9b798): the same source inside a private set of 45 modules on a private development base, 4 minutes. The same seven pass; the screens of `func-yes`, `keys`, `popup` and `pad` were looked at.

| Case | What it does | Result |
| --- | --- | --- |
| `func-yes` | FUNC + YES on two machines from one open list, a third time on the machine already loaded, then NO with another one outlined | Both load, the third changes nothing, the list stays; NO closes it and keeps the last one loaded and its knobs |
| `plain-yes` | YES alone, and after a FUNC + YES; scroll and NO | YES loads and closes both times; NO changes neither machine nor knobs |
| `keys` | FUNC let go before YES; YES held long; the CB pad pressed before YES is let go; YES pressed before FUNC | One load a press, the list stays; YES before FUNC does nothing |
| `close` | FLTR and selecting SD, each after a FUNC + YES and a knob moved over MIDI; SMPL and SRC after a FUNC + YES | The list closes; the machine and its knobs stay |
| `replaced` | Another machine arrives over MIDI while the list is open, then FUNC + YES, then YES | Neither loads anything over it; the list stays after the first and closes after the second |
| `popup` | FUNC + YES under stock's COPY PATTERN popup | Loads, the list stays |
| `pad` | The pad played between loads with the list open, main output recorded | BD CLASSIC sounds (peak -32 dBFS on BP01, -34 on BY04), DISABLE is silent (-79 on both), BD HARD sounds again (-32, -33) |

### Emulator

rytm-emu (dtboot) at revision 2ac0f1f with the author's RAM-boot patch, OS 1.74. Not hardware evidence.

| Build | What is in it | Result |
| --- | --- | --- |
| BP01, sha256 9647faf4 | this repository's development base (send-bus, 01c31caf) and this module alone | `func-yes`, `plain-yes`, `keys`, `repeat`, `close`, `replaced`, `popup`: 7 pass |
| BP03, sha256 41c441c0 | the same with Dice Lock, Quick Mod Assign and Temp Save | the same 7 and `temp-save`: 8 pass |
| BP04 | the same base with this module's 0.1.0 package | the same 7: all fail, as they should |
| BP02, sha256 0430ce70 | the published plain base 8c2aecf9 and this module alone | the four screenshots; the three that 0.1.0 had come out byte for byte the same |

`repeat` holds YES on the panel for 1.8 s, so that stock repeats it: one load, the list stays, the release does not close it. `temp-save`: in the list FUNC + YES loads and shows no save popup; on the SRC page Temp Save's popup shows.

Read in the code only: a track that sends its parameters to MIDI only. FUNC + YES sends the machine change out, as stock's load does, and leaves the track's own machine; the header shows no Confirmed!, and NO sends the track's own machine again.

### Not tested, 0.2.0

- On the unit: knob turns (the code is 0.1.0's), YES held on the panel until it repeats, Temp Save beside it, MIDI out of a load, and the published package flashed from the site.
- TRIG, AMP and LFO as ways out of the list: FLTR and SMPL stand for them, on the same code path.

### Code review

Two independent reviews of the source against the OS's code, one of them beside every public Rytm module that reads the keys, found nothing to change in it. Their notes on the documents are fixed.

### Test procedure, 0.2.0 (23 December 2026)

Build: revision `bd799e27fe3e`, package `BP02.syx` SHA-256 `0430ce70d133a3fd48054767bfc80eb66a2d28cadc353577e4b5969dc8ec7a61` (alone on the published plain base 8c2aecf9). `npm run test:procedure -- analog-rytm-mkii:improved-machine-browser --no-unit --package BP02.syx`, 6 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result |
|---|---|---|---|
| 1 | Software checks | host | passed (`npm run module:doctor -- improved-machine-browser`) |
| 2 | Beside every other module | contract | not run: the Rytm has no such gate yet; it ran on the unit beside 44 other modules (BY04) and in rytm-emu beside three public ones (BP03) |
| 3 | Name the build | host | passed: BP02; the release package links to the same bytes |
| 4 | DSP cost model | contract | not run: Octatrack only |
| 5 | Emulator rehearsal | emulator | not run from the runner; the rig's cases ran in rytm-emu by hand on BP01 and BP03, the screenshots on BP02 (above) |
| 6, 7, 10 | Read the unit, scripted pass, put back | unit | not run from the runner (`--no-unit`); the rig ran the cases on BP01 by hand (step 11), reloaded the kit and put the flashed build back |
| 8 | Soak | unit | not run: no Rytm soak yet |
| 9 | Cost on the unit | unit | not run: nothing runs in the audio path |
| 11 | Agent by hand | unit | BP01 alone from RAM: the seven cases above, their screens looked at: passed |
| 12 | Submitter's own stage | unit | the author's: not yet played by hand |

Edge cases for this change:

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| FUNC let go before YES, YES before FUNC | The gesture is two keys, and stock acts on YES's release | Unit, alone (`keys`) | pass: one load and the list stays; YES first does nothing, as on stock |
| YES held | Stock repeats a held key | Unit, alone: held 1.8 s over the link, which sends no repeats; rytm-emu: held on the panel, with repeats (`repeat`) | pass: one load, and the release does not close the list |
| NO, FLTR, SMPL, SRC and another track after a load | Each closes the list through the write that puts the first machine back | Unit, alone (`func-yes`, `close`) | pass: the machine and its knobs stay |
| A knob moved over MIDI after a load | The same write puts knobs back | Unit, alone (`close`) | pass: it stays |
| Another machine arrives while the list is open | A load would overwrite what a kit or program change brought | Unit, alone, the machine sent over MIDI (`replaced`) | pass: nothing loads over it |
| A popup over the list | The list is then not the top screen | Unit, alone (`popup`) | pass |
| The pad between two loads | It is what the gesture is for | Unit, alone, main output recorded (`pad`) | pass: it plays the machine just loaded |
| Temp Save, which has FUNC + YES elsewhere | Both take the same two keys | rytm-emu (`temp-save`); not on the unit | pass: the list loads and saves nothing, the SRC page opens its popup |
| Saved work | None: it stores nothing | The code | nothing to run |

## 0.1.0-experimental

### Hardware

Analog Rytm MKII, OS 1.74, build MBC2 (0.1.0-experimental beside sixteen other modules on the Modwerk base with machine list sections, sha256 31f0c670), reported by the tester, 8 Nov 2026.

| Check | Result |
| --- | --- |
| FUNC + DOWN, FUNC + UP | Jump between the sections as expected, on BD and on another track |
| UP and DOWN, held too | The outline moves and repeats; the machine does not change until YES |
| Knob A slowly and quickly | Scrolls the outline |
| YES | Confirmed!, stock's own message; the outlined machine loads |
| Scroll, then NO | No change |
| FUNC + knob A | Same as without FUNC: one machine, no section jump. Cause: the module read the knob event's byte + 20 as FUNC, but it is the knob's own button held while turning. Fixed in MBC3 (FUNC read from the keys) |

Build MBC3 (this source, the same set, sha256 4aa63f8e), reported by the tester, 8 Nov 2026:

| Check | Result |
| --- | --- |
| FUNC held, knob A turned slowly and quickly | Jumps between the tops of sections, as FUNC + UP and FUNC + DOWN do; a quick turn behaves as expected |
| Knob pushed while turning | A little faster, as on stock |

Source (0.1.0-experimental, as built for MBC3 and MB03): fingerprint (`sha256` of `sha256sum build.json src/ar2-1.74.h src/main.c`) `66b2bc16…41e8` (`evidence.sourceSha256`).

### Emulator

rytm-emu (dtboot) at revision 2ac0f1f, headless, panel keys held 12M instructions. Not hardware evidence: the emulator only approximates the instrument.

#### Stock first (no module)

Stock OS 1.74 and a combined build without the module, BD track, default kit, machine list opened with FUNC + SRC on BD PLASTIC: every UP or DOWN press, with or without FUNC held, moved the outline one machine and loaded it at once (the SRC page under the list changed with each press). Read from the code: the list's key routine sends -1 or +1 for UP or DOWN whatever FUNC does, and its knob routine the sign of any A-H turn, to a step that loads the next machine of the track's list.

#### MB01: the Modwerk base (plain, ba530f45) + this module, stock OS 1.74

sha256 07ef0857. BD track, list opened on BD PLASTIC.

| Check | Result |
| --- | --- |
| DOWN, DOWN | Outline BD SILKY, then BD SHARP; header Confirm? Y/N; SRC page still BD PLASTIC's (TUN SWT / TYP MOD) |
| FUNC + DOWN | Outline SY DUAL VCO, past the dotted line |
| FUNC + UP, FUNC still held | Outline BD HARD, the top of the section above |
| FUNC + UP again | Stays on BD HARD (the first section) |
| DOWN, knob A two detents right, DOWN | BD CLASSIC, BD FM, BD PLASTIC, BD SILKY |
| YES | Confirmed!; the list closes; SRC page shows BD SILKY's knobs (HLD DUS CLK) |
| List again, DOWN, NO | Outline BD SHARP, then NO: the list closes, SRC page still BD SILKY's |

#### MBC1: a sixteen-module combined set on the base with machine list sections + this module

sha256 1fba69f1. The same set without the module reproduced its reference image byte for byte first; adding the module kept its storage lockfile unchanged. BD track, list opened on BD PLASTIC; the list holds a mod machine in the BD section and two in the SY section.

| Check | Result |
| --- | --- |
| FUNC held, DOWN eight times | SY DUAL VCO, SD HARD, UT NOISE, DISABLE, then stays on DISABLE |
| FUNC still held, UP twice | UT NOISE, SD HARD |
| FUNC released, DOWN three times | SD CLASSIC, SD FM, SD NATURAL |
| FUNC + UP three times | SD HARD (this section's top), SY DUAL VCO, BD HARD |
| FUNC + DOWN, then UP, then YES | SY DUAL VCO, the BD section's mod machine, Confirmed!: the mod machine's SRC page |

Both runs: the only CPU exceptions were TRAP #0, as on the builds without the module.

#### MB02 and MBC2: after the code review

The knobs now go through stock's own accumulator, as stock's list does; the arrows pass on if the list has no step function (never on OS 1.74); YES loads only while the track still has the machine the list opened with. MB02 (the plain base + this module, sha256 e2adbc2a) and MBC2 (the sixteen-module set + this module, sha256 31f0c670, storage lockfile unchanged), BD track, list on BD PLASTIC:

| Check | Result, both builds |
| --- | --- |
| DOWN, FUNC + DOWN | BD SILKY, then SY DUAL VCO; SRC page still BD PLASTIC's |
| FUNC + UP twice | BD HARD, then stays |
| Knob A and B turns, with and without FUNC | The outline does not move. Stock OS 1.74 alone does not move either for the same emulated turns (one to eight steps a turn): rytm-emu's turns do not get through stock's accumulator, so knobs are not tested |
| UP, YES | BD HARD loads: Confirmed!, its SRC page (WAV HLD TIC) |
| List again, DOWN, NO | BD CLASSIC outlined, then NO: still BD HARD's page |

### Not tested

- On the unit: MIDI out of a load, and the module alone without other modules.
- In rytm-emu, the knobs A-H: its turns do not get through stock's accumulator, stock's own list included.
- A track's list with no dotted line.
- The list opened from a sound's SOUND SETTINGS menu, if it opens there.
