# Octatrack base 0.8.12, 25 and 26 December 2026

Module effects may use all four FX2 delay blocks of a DSP core, and those that a Part change brings in together start one a frame. The code ran on one MKII from RAM as a development build. The release image ran there from RAM too, and the owner played on it. Nothing was flashed.

## Comparison with 0.8.11

OS 1.40C, layout off.

| Build | Base identity |
| --- | --- |
| 0.8.11 | `6c6d1700b69096dc79df56ad1f33d2aef368b248d4a677c59070f218fc1243a1` |
| 0.8.12 | `369c74e1b37b6c3e2cf63a4496a55d609aa82d7ed0843d55e26947785a9368f8` |

What changed is in the change notes of 25 December: [delay memory](../../changelog/2026-12-25-octatrack-fx2-delay-memory.md) and [starts](../../changelog/2026-12-25-octatrack-effect-starts.md). [Delay blocks](../OCTATRACK_DSP_WINDOW.md#fx2-block-2-holds-module-buffers) says why block 2 is safe to open. The package hash of Vibrato 0.1.0 in the reviewed buffer sizes was mistyped and is corrected; that row never applied before.

## On the owner's MKII

Development build `09e5b12b` of the sources at `583540c7b`, from RAM, all tracks muted, bank D (empty). The base code has not changed since. Bank D was compared byte for byte after each run and was as before. No run skipped a frame or left a new crash or stall record.

Copies admitted at once, T1–T4 / T5–T8:

| Effect | Slots | Copies |
| --- | --- | --- |
| Mini Verb, Echo Hall, Glitchbox, Scat Johnson, Dub Johnson | FX2, a stock FILTER on every FX1 | 4 / 4 |
| Midiverb | the same | 3 / 3 |
| E-Verb | the same | 3 / 2 |
| TZ Flanger, Vibrato, Phaser, Mackity, Resonator 0.1.2 and 0.1.3 | FX1 and FX2 | 8 / 8 |
| Johnson Johnson 0.1.2 | FX1 and FX2 of one core | 8 on either core, 8 on the unit |
| Mini Verb, Echo Hall, Glitchbox with Sidechain Compressor keyed on T1 and T5 | FX2 | 4 / 4 |
| Air Chorus, the same | FX2 | 1 / 1 |

A development build of 0.8.11 took 3 / 3 Mini Verbs in the first setup.

| Case | Result |
| --- | --- |
| 180 Part changes while playing: 60 between stock effects and 16 Mackity, 60 with 16 Vibratos, 60 between 16 TZ Flangers and 8 Mini Verbs | no stop, longest frame 82.9 % |
| 190 more with the new modules: 40 with Johnson Johnson, 150 with Resonator | no stop, longest frame 87.0 % |
| Eight Mini Verbs recorded over USB, 20 channels | the four copies on T5–T8 alike, no clicks in the tails, Main and Cue at exact zero |

Peak DSP load read 97 to 99 % for single readings while effects were switched. The meter is read bit by bit and mixed an old and a new window; the figure is wrong, not the load. Older than this base and not changed.

Afterwards the unit went back to the flashed 0.8.11 image from RAM, with all 27 modules and nothing missing.

## The second session, 26 December 2026

On the MKII, the same development build, metronome on (Cue volume 32, Main 64), tracks muted, bank D:

| Playing | DSP peak T1–T4 / T5–T8 | Longest frame, USB streaming | Skipped |
| --- | --- | --- | --- |
| no module effect | 34.2 / 42.1 % | 102.6 % | 0 |
| eight Mini Verbs on FX2 | 59.7 / 66.7 % | 99.7 % | 0 |
| eight Echo Halls on FX2 | 68.0 / 76.7 % | 100.6 % | 0 |
| the same with Resonator on every FX1 | 67.1 / 74.5 % | 101.5 % | 0 |

The click itself cannot be recorded over USB: stock adds it after the point USB takes Main and Cue from. In `ot_emu`, with noise through eight Mini Verbs, the outputs held only the click ([details](../OCTATRACK_DSP_WINDOW.md#fx2-block-2-holds-module-buffers)). That is an emulator result, not a unit's.

The release image `369c74e1…` (`.bin` SHA-256 `ea5809f4…`) started from RAM on the MKII. The owner's project loaded, the UI ticks ran on and 26 of 27 saved modules came back. Sidechain Compressor stayed out with refusal 0x102: its package is bound to the exact base and needs the next sync. A release image takes no key presses over USB, so no pattern was played. A `PLAY` step sent to it ended in an error.

**After that the unit left USB.** The next step was a RAM boot of the flashed 0.8.11 image, at 08:41. The unit's log shows that start running for at least 25 minutes with no crash or stall, only without USB. A power cycle brought it back with all 27 modules. The cause is not known; [the traps](../OCTATRACK_HARDWARE_TRAPS.md) have an earlier case.

**The owner's hands-on test, 09:07 to 09:13.** The release image from RAM, Johnson Johnson 0.1.2 and Resonator 0.1.3 as a trial beside 24 saved modules. The owner's words: "ok, works well". Which effects and settings were played was not noted. In the first five minutes the unit's log counts 214 seconds of playing, no skipped render, no late frame, no new crash or stall record, and DSP peaks of 59.4 % on T1–T4 and 42.9 % on T5–T8.

A Part saved with the old versions, in the emulator: Johnson Johnson 0.1.1 and Resonator 0.1.2 on FX1 and FX2 of T1–T3 with changed knobs, taken out, then 0.1.2 and 0.1.3 loaded and played. Each kept its effect id and slots, and no byte of the Part changed.

## Flashed

The owner flashed the release image (`369c74e1…`, .bin `ea5809f4…`) from the card with OS UPGRADE on 26 December, was asked to switch the unit off and on afterwards, and reported that it works. Read over USB afterwards, before anything else was sent: active base `369c74e1…`, 26 modules loaded by themselves with the same ids and handles as on its RAM start, nothing missing, Sidechain Compressor out with refusal 0x102. The modules saved on the unit were still Johnson Johnson 0.1.1 and Resonator 0.1.2. The log's one new incident is a freeze of the UI task inside stock's flash erase (PC `0x40020672`), right before the restart into 0.8.12: the upgrade itself.

## Not tested on a unit

- The metronome's click at the outputs while all four FX2 slots of a core hold delays or reverbs: the owner was asked to try it, but no result was noted.
- A project saved with the old module versions and opened with the new ones.
- Midiverb, E-Verb and Air Chorus with an empty FX1, Tuned Comb, Cassettebox, and each effect's dearest settings on full slots.
- A long soak, an external MIDI clock, and an MKI.
