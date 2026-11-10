# S950 testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

Parked as a draft on 10 November 2026. Everything below is from that day.

## Host

`python3 -B verify.py`: 47 checks pass. The engine only: word length and rounding, the hold and its input averaging, the filter's response (flat an octave below, about -3 dB at the cutoff, about -36 dB an octave above, no DC offset, quiet sound kept), and the stretch at speeds 0.5, 0.75, 1.5 and 2 (pitch kept, no dropouts, no clicks at a splice). The filter's arithmetic on the host is a 64-bit product; on the unit it is the EMAC, checked there against four known products.

## Emulator

Not tested.

## On the unit

One Octatrack MKII, development twins loaded to RAM, the module as a trial that was undone each time. No Keep, no power cycle, no saved project.

Twin `5b4d38af` (main at 077ebcd21, with E-Verb, TapeHead and Euclid kept):

- S950 is row 6 of the machine list; YES assigns it; SRC shows SRR and FILT on E and F, footer "12 BIT > S950".
- The Flex slot list opens from an S950 track; YES on a slot keeps the track S950.
- SRR 127: the recorded output is a staircase, each sample held for nine.
- FILT 37 against open, on one stereo sample: centroid 315 Hz against 664 Hz, about 62 % of the level.
- Frame interrupt share, single `guard` readings, one S950 track on a stereo sample: 28.9 % silent, 36.1 % playing with FILT open, 46.1 % playing with FILT 37. The same filter in plain C read 69 %.

Twin `9fb63bca` (branch improvement/static-machine-render, b90260b52: the base's STATIC renderer entry), no other module:

- The STATIC / FLEX choice opens from an S950 track; YES opens that pool's slot list; a STATIC slot's sample plays through the filter.
- SRC SETUP shows BITS (12) on E and STRH on F.
- STRH on a 1.96 s loop on a STATIC slot: 3.96 s at 200, 0.98 s at 50, 1.94 s back at 100; centroid 97 to 111 Hz in all.

Not tested: BITS and the input averaging by ear or measurement on the unit; the stretch on a FLEX track, with slices, loops or locks; changing pool or machine on a stretched track; parameter locks, LFOs and scenes on any control; save and reload; a project without the module; Keep, Undo and removal as a kept module; a power cycle; eight tracks at once; FM Synth and VECTOR on STATIC tracks on the new base.

Seen and not explained: the frame guard's worst frame read 91 to 98 % on both twins over long windows. The unit's crash record (12) and stall record (41) were there before the first trial was read, so they are not shown to be older than it.

## Stock flows

Not tested.

## Performance

Only the readings above. No evidence/performance.json.
