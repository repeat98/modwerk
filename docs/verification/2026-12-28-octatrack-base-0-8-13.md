# Octatrack base 0.8.13, 26 to 28 December 2026

The base knows the buffer sizes of seven faster delay and tape effects, and no longer shows SYNC FOR ALL MODULES. It comes with new versions of fourteen effects. The code ran on one MKII from RAM as a development build. The owner then flashed the release image (below).

## Comparison with 0.8.12

OS 1.40C, layout off.

| Build | Base identity |
| --- | --- |
| 0.8.12 | `369c74e1b37b6c3e2cf63a4496a55d609aa82d7ed0843d55e26947785a9368f8` |
| 0.8.13 | `027aa40c9bd6153f579e1e2c6a1a18d1f071cf3dff844ea82921965b34e2eb0b` |

- `controller_policy.c`: reviewed buffer sizes for BBD Delay 0.1.3, Cassettebox 0.1.1, E-Verb 0.1.3, Grainbox 0.1.1, Loopbox 0.1.2, Tuned Comb 0.1.1 and Verberation 0.1.1, by package hash. The rows of the versions before them stay.
- `modset.c`: modules built for one exact base no longer count towards the notice after a start; MISSING lists only the effects and machines a project uses, so four of these six modules never appear there ([change note](../../changelog/2026-12-26-octatrack-no-sync-notice.md)).
- Size: 236 more container bytes, 17,316 free.

## The fourteen effects

Ringbank 0.1.1, Void 0.1.2, Shatter 0.1.1, TapeHead 0.1.3, FET76 0.1.1, LOFI2 0.1.2 and Fuzzbox 0.2.2 also work on 0.8.12. The seven above need 0.8.13 for their buffer sizes. Ten render the version before them sample for sample in the DSP emulator. Tuned Comb, Cassettebox, Loopbox and Grainbox differ where their TESTING.md says.

## On the owner's MKII, 28 December 2026

Development builds `bb1b300c` and, after BBD Delay and Grainbox got their unit costs, `2db94123`; both from RAM, all tracks muted, bank D (empty). Bank D was compared byte for byte after each run and was as before. No run skipped a frame, and the crash and stall records did not change.

Every knob of each effect was turned end to end while the pattern played, on T1, then on T1 and T5 together. BBD Delay and Grainbox ran it with the packages before their unit costs (`a938ba08…` and `396c99fd…`); only the two bytes that declare the cost changed since.

All tracks at once, each effect at the settings it starts with (LOFI2 starts as a passthrough; eight copies in SHIFT were not run):

| Effect | Slots | Copies T1–T4 / T5–T8 | DSP peak |
| --- | --- | --- | --- |
| TapeHead | FX1 and FX2 | 8 / 8 | 33 / 42 % |
| Void | the same | 8 / 8 | 32 / 41 % |
| LOFI2 | the same | 8 / 8 | 36 / 45 % |
| Shatter | the same | 8 / 8 | 37 / 45 % |
| Tuned Comb | the same | 8 / 8 | 46 / 55 % |
| FET76 | the same | 8 / 8 | 52 / 60 % |
| Cassettebox | the same | 8 / 8 | 52 / 60 % |
| Fuzzbox | the same | 8 / 8 | 54 / 61 % |
| Ringbank | the same | 8 / 8 | 57 / 68 % |
| Verberation | FX2, a stock FILTER on every FX1 | 4 / 4 | 53 / 61 % |
| Loopbox | the same | 4 / 4 | 55 / 63 % |
| E-Verb | the same | 4 / 4 | 57 / 66 % |
| BBD Delay | the same | 4 / 4 | 58 / 65 % |
| Grainbox | the same | 4 / 4 | 57 / 65 % |

On the first build BBD Delay and Grainbox stopped at 4 / 3: declared in executed instructions, the base booked them at 497 and 525 cycles. One more copy cost, in cycles a sample (T1–T4 / T5–T8):

| Effect | As picked | At the model's dearest settings | Now declared |
| --- | --- | --- | --- |
| BBD Delay | 270 / 260 | 290 / 281 | 340 |
| Grainbox | 259 / 249 | 261 / 253 | 425 |
| Loopbox | 229 / 224 | 238 / 231 | executed instructions |

Part changes while playing, 60 for each pair of full sets: Ringbank and E-Verb, Void and Verberation, LOFI2 and Loopbox, Tuned Comb and Cassettebox, Fuzzbox and Shatter, TapeHead and FET76, Grainbox and BBD Delay, Grainbox and TapeHead. No stop, longest frame 83.2 %, both Parts unchanged.

With Sidechain Compressor on T1 and T5 FX1, T1 keyed from T5 and T5 from T1, each of E-Verb, Verberation, Loopbox, BBD Delay and Grainbox played on all eight FX2 slots: none refused, no skipped frame, DSP peak at most 57 % on T1–T4 and 66 % on T5–T8.

Load readings with `npm run device:price`: every one of the fourteen adds 0 % of a frame at rest and in use, and was admitted alone on an empty and on a medium pattern with nothing dropped.

Recordings over USB, two takes of 20 seconds each, old and new version on the same tracks at the same settings. None has a gap or a skipped frame. With USB Audio streaming the longest frame was 101 to 105 % of a frame, with the old versions as with the new. The figure is how far the difference lies below the signal, for the closest pair of bars; higher is closer. The last column is the frame curve: percent of a frame for the first copy and each further one.

| Effect | Old against new | Two takes of the old | Why takes differ | First / each |
| --- | --- | --- | --- | --- |
| Ringbank | 93.3 dB | 93.1 dB |  | 1.1 / 0 |
| Void | 3.3 dB | 3.4 dB | its noise is new in every take, the level is the same | 0 / 0 |
| Shatter | 120.4 dB | 119.8 dB |  | 0.5 / 0 |
| TapeHead | 112.3 dB | 112.9 dB |  | 0.1 / 0.1 |
| FET76 | 113.4 dB | 114.8 dB |  | 0 / 0 |
| LOFI2 | 27 dB | 15.9 dB | its oscillator runs freely | 0.9 / 0.9 |
| Fuzzbox | 114.2 dB | 113.8 dB |  | 1 / 0.2 |
| Cassettebox | 9.7 dB | 9.6 dB | its wow, flutter and hiss are drawn at random; HISS 0: 34.3 against 38.7 dB | 0 / 0 |
| BBD Delay | 55.1 dB | 51.2 dB | its bucket clock runs freely | 0 / 0 |
| Verberation | 30.4 dB | 11.6 dB | its modulation runs freely | 0.5 / 0.5 |
| E-Verb | 104.6 dB | 104.6 dB |  | 0.1 / 0.1 |
| Loopbox | 120.5 dB | 7.3 dB | its loops are drawn at random | 1.4 / 0.2 |
| Grainbox | 17 dB | 12.9 dB | its grains are drawn at random | 0.7 / 0 |
| Tuned Comb | 119.7 dB | 118.5 dB |  | 1.2 / 1.2 |

Module memory of the fourteen packages: [module pool record](2026-12-28-octatrack-module-pool-allocation.json).

## In the emulator

A Part set up with each old version and still in memory kept its effect and every byte when the new version replaced it, and played without a fault (`ot_emu`, all fourteen). No Part was saved to a card or loaded from one.

## The release image, flashed

On 28 December 2026 the owner flashed the release image `027aa40c` on the same MKII: "flashing worked". Read over USB after the restart: base `027aa40c`, 26 of the 27 saved modules back, no skipped or late frame. Sidechain Compressor stayed out (refusal 0x102) until its sync, as it does after every new base. The unit's log holds a freeze entry from the upgrade itself, with the same addresses as at the 0.8.12 flash; the crash and stall counters did not move. The saved set still held the old versions of the fourteen effects.

## Not tested on a unit

- The new versions of the fourteen effects on the release image, and a power cycle with them saved.
- The missing notice after a base update.
- A saved project opened with the new versions.
- Listening by ear; the owner heard emulator renders of Grainbox, Loopbox and Tuned Comb.
- The metronome beside the new delays.
- Eight copies of LOFI2 in SHIFT, or four in SHIFT with a FILTER on FX1.
- An MKI.
