# What Octatrack modules cost while nothing uses them, 23 December 2026

**Most installed modules cost next to nothing until a track uses them. A few do cost something, and FM Synth can cost a lot while only another Part names it. Load at rest does not explain 100 % CPU or a freeze by itself.** The CPU guard works as written, but it never reads the CPU meter. The site said it did, corrected with this record.

A review of code, packages, existing unit records and reports, prompted by a player who saw 100 % CPU and a freeze with a large set ([#3062](https://github.com/repeat98/modwerk/issues/3062), 30 modules, and [#3082](https://github.com/repeat98/modwerk/issues/3082), 34, base 0.8.8). Main `eff1044ce`, base 0.8.10. **Nothing new ran on a unit or in the emulator.** Readings below come from the records named. Host runs and estimates are labelled.

Three meters appear here and do not convert into each other: the **mean frame** and the **longest frame** (share of the 362.8 µs audio frame), and the **CPU meter** on STATUS (the whole processor, screen included).

## What a set costs at rest

| Case | Cost | Basis |
| --- | --- | --- |
| 69 of 77 modules, one at a time | at most +0.2 mean frame each | unit, [16 December](2026-12-16-octatrack-module-load.md) |
| 76 modules together, published versions | +9.3 mean, about +14 longest frame | unit, [qualification](2026-12-16-octatrack-qualification.md) |
| The same with the resting Repitch and Euclid drafts | +3.1 mean, about +7 longest frame | unit, one window on another boot |
| The 34 modules of #3082 | about 1 to 4 mean frame | estimate, never measured as a set |
| The 30 modules of #3062 | about 3 to 6 mean frame, 2.0 to 2.4 of it Euclid 0.1.5 | estimate, never measured as a set |
| Installed, unplaced modules on the DSPs | nothing measurable | unit, the 77 screened packages |

With 76 unused modules the CPU meter averaged about 59 to 62 % on a light pattern. The 100 % warnings in those runs came while the set was loading, before PLAY. That is the install work (hashing, publishing) and had settled within seconds.

The 16 December screen left out FM Synth, Sidechain Compressor, Output Matrix, USB Audio and Page Loop, which are in both reported sets, and Analog BD, which is in #3082.

## The modules that matter

- **FM Synth named on another Part: +25.9 longest frame, +3.7 mean, on a pattern with no FM track** ([4 December](2026-12-04-octatrack-wake-cost.md), 0.1.5, one pattern). Not read on 0.1.6 or 0.1.7, whose hooks and in-use rule are the same. One Part in any of 16 banks, working or saved, keeps it awake. So does GLIDE, or a FLEX slot whose file name starts with `SYNTH` or `FMSYNTH` in capitals.
- **FM Synth 0.1.5 kept about 11 mean points per track after its notes ended** (#2030). 0.1.6 lists the same fault. 0.1.7 fixes it, and reached main 15 minutes after #3082 was filed.
- **Repitch 0.2.1: +3.1 mean while unused.** 0.2.2 (#1866) read +0.2 and is still a draft. In neither reported set.
- **Slow LFO, Track Solo and Sidechain Compressor: about 1.1 to 1.5 mean together**, in both reported sets, no fix published.
- **Output Matrix with OUT CFG on MATRIX: +13 mean** on a 0.7.x base. That is a mode in use, but no track shows it. Not repeated on 0.8.x.
- **CX OSC named on another Part: not measured.** Its hooks return then, as FM Synth's do.
- Amiga, Analog BD and SYNTIZ cost about nothing in that state.

UNGEMACH, SYNTIZ and CX OSC read zero installed and unused. Removing the "heaviest" modules frees little unless the project uses them. The site's High CPU labels rank cost in use, so they point at the wrong modules for this.

## Does the guard see it?

- **It never compares a pick with the CPU meter.** `modwerk_status_pick_busy` (`status.c`) judges the longest frame, or the stock reserve, against 110 %. A meter at 100 % without a CPU FULL box is possible by design.
- **The site said otherwise.** `OctatrackStatus.tsx` and `OctatrackLoad.tsx` promised that from 85 % CPU the unit takes no further module machine or effect. Corrected with this record: around there the screen [begins to lag](2026-11-13-cpu-guard-panel-lag.md), nothing is refused.
- **Few modules have a cost at rest on its books:** FM Synth 6.4, Loopbox 2, Grain 0.4. The rest count as 0. FM Synth awake through another Part is booked as resting.
- **After a few seconds of playing it mostly corrects itself,** because the measured longest frame then holds the real load. In a host run of the real guard code, 3 or 9 unbooked points let no first machine pick past the line. 26 did in one case of 64, before the pattern had played.
- **It cannot lower load that comes only from installed modules.** It can silence module machines and bypass some effects. With none placed it does nothing and says nothing.

## The freeze

Not explained, and no diagnostics log from it has been seen. The best measured candidate is separate from load at rest: on an MKII with **no modules loaded**, audio stopped after frame entries forced about 100 µs late, at the present 190 µs wait too ([#3188](https://github.com/repeat98/modwerk/pull/3188)). An unused set could make such late frames likelier on a busy pattern. That step is inferred.

The failed syncs in #3082 were refusal 5, busy. They were not a module count, memory or CPU limit.

## Next, in order

1. Say on the site that 48 modules is a stability limit, not a CPU allowance.
2. Measure on an MKII (below).
3. Settle the late-frame stop before base 0.8.11.
4. FM Synth, with its author's OK: while awake it sends every starting sample track through its own render path, and for FLEX reads the sample's file path byte by byte. That is the suspected cause of the 26 points, not a proven one.
5. Finish Repitch 0.2.2. Ask the authors of Slow LFO, Track Solo and Sidechain Compressor about resting while unused.
6. Base: say in the log and the CPU FULL box what uses the CPU, and which modules are awake.

Also check the open updates of Fuzzbox (#2748) and Loopbox (#2747) before merging. They would book 4.2 and 4.9 points at rest although their mean frame did not change, so that is probably reading scatter.

### Unit session

MKII, one development twin of 0.8.10, one boot. Three 8 s readings per arm, with an empty control before, between and after. Record mean and longest frame, CPU meter, both DSPs, late entries and skipped renders.

| Arm | Compare |
| --- | --- |
| A | The 34 modules of #3082 at current versions, nothing placed, stopped and playing: a medium pattern and one with trigs on all eight tracks |
| B | FM Synth 0.1.7 alone: resting, named only on T8 of Part 2, resting again |
| C | With B's Part 2 set: an empty pattern, six STATIC tracks, six FLEX tracks with short file paths, the same six with long paths |
| D | CX OSC 0.1.0: resting, then named only on Part 2 |
| E | Output Matrix: NORMAL, MATRIX with all on MAIN, and stock's STUDIO without the module |

Mute the monitors and stop at the first stall. Some arms may pass 100 % of a frame.
