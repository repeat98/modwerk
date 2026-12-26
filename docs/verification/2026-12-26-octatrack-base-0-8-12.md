# Octatrack base 0.8.12, 25 and 26 December 2026

Module effects may use all four FX2 delay blocks of a DSP core, and those that a Part change brings in together start one a frame. The code ran on one MKII from RAM as a development build. The release image itself has not run on a unit, and nothing was flashed.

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

## Not tested on a unit

- The release image `369c74e1…`, from RAM or flash, and a power cycle on it.
- The metronome sounding while all four FX2 slots of a core hold delays or reverbs. Its words share block 2.
- Listening by ear. Projects saved on 0.8.11 opened on 0.8.12.
- Midiverb, E-Verb and Air Chorus with an empty FX1, Tuned Comb, Cassettebox, and each effect's dearest settings on full slots.
- A long soak, an external MIDI clock, and an MKI.
