# Octatrack DSP updates: where the ten modules and base 0.8.11 stand

Written on the night of 22 December 2026 for picking the work up on another computer. The bench is an MKII on OS 1.40C with base 0.8.10 in flash.

## First

**Switch the Octatrack off and on once.** After the stall below, a RAM boot did not bring it back on USB. Flash was never written, so it should start 0.8.10 and its own modules.

## What is live

Euclid 0.1.7, Mini Verb 0.3.0 and 0.3.1, and Tape Echo 0.2.0. The files on the site match the tested ones.

## What is not live, and why

| Work | Branch | State |
|---|---|---|
| Base 0.8.11, fixes only | `base/octatrack-0811-fixes` | **Do not release.** The DSP stalled on the unit (record 66). |
| Analog BD 0.1.8 | `q/analog-bd-voice` | On hold for stall 65. Its earlier removal fault was the base's and is fixed. |
| Amiga 0.3.2, FM Synth 0.1.8, CX OSC 0.2.0 | `q/fm-cx-dsp` | Work, but cost more CPU than the released versions. |
| Grain 0.2.1 | `q/fm-cx-dsp`, `q/grain-dsp` | Its DSP engine never switched on in the tested build. A fix is committed and has not run on a unit. |
| New admission rules and gauges | `q/admit-cpu` (contains `q/admit-dsp`) | Reviewed and repaired in software. No unit run. |
| SYNTIZ, Ungemach | `q/syntiz-ungemach-dsp` | Need wider DSP slots in the base. |

FM Synth, CX OSC, Grain, SYNTIZ and Ungemach belong to other authors. They need the author's OK or the owner's waiver before a release.

## Base 0.8.11: what ran on the unit

Twin `dd9e97b7`, RAM only. Its release build is `e113e4aa`. The comparison is a 0.8.10 twin, `3351c9f0`.

| Check | Result |
|---|---|
| Remove Analog BD, Sidechain Compressor and Output Matrix after the packet number wrapped (core 0) | pass |
| All 80 compatible packages in one 30 s trial, playing | pass, no fault |
| Eight STATIC tracks with pitch and rate locks and four LFOs, no USB audio, 36 s | pass. Longest frame 110 to 116 %, no held frame. 0.8.10: 109 to 112 %, none held |
| The same while a computer records MAIN | **fail: DSP stall 66 after about 25 s.** 0.8.10 played 40 s with 5 held frames and no stall |
| PLAY while files load, slide trigs, paste and undo, Sidechain Compressor beside Mini Verb 0.3.1, the release image | not run: the unit was off USB |

**The suspect is [#3157](https://github.com/repeat98/modwerk/pull/3157).** Its new rule gives a frame up when a second frame in a row is late. The trace shows that rule firing three frames before the stop (gaps 554, 534, 364, 359 µs). One stall is a suspicion, not proof. A build without it and an A/B test are being prepared.

Stall 65, in the afternoon with Analog BD 0.1.8, does not fit: its last 128 frames were all on time. Its cause is unknown. Every base built that day contains #3157.

A pattern this full skips single blocks while a computer records over USB, on 0.8.10 as well.

## The synths cost more than before

Mean time in the frame interrupt, one machine on T5 with a sample, of 363 µs:

| Machine | Released | New |
|---|---:|---:|
| FM Synth | 134.5 | 201.9 |
| CX OSC | 152.5 | 214.9 |
| Amiga | 157 | 222 |
| Grain | 147 | 150 (DSP engine off) |

The base's check around each DSP write (Begin and End) took about 3,400 instructions per track and frame. A leaner version with every check kept is on `q/fm-cx-dsp`. It has not run on a unit. Checking the owner once a frame instead of on every write would save more, but that is a safety decision for the owner.

## Next, in this order

1. Power cycle, then read the inventory.
2. Run the A/B test for #3157. If only the build with it stalls, release 0.8.11 without it after the rows marked "not run" above.
3. Look for stall 65 on the build without #3157, last in a session: a stall needs a power cycle.
4. Measure the machines again with the leaner check. Release one only if it costs less than the live version.
5. Try the admission build at its limits, then list which effects gain or lose tracks before release.

## Rebuilding on another computer

Test builds, firmware and memory dumps are not in Git. A test build (twin) is `build_core.py` with the flags of a normal build plus `--dev`, as the start of [driving the Octatrack](../OCTATRACK_DRIVING.md) says. `scripts/twin.sh` and `env.sh` beside this file are what built this one, with its bound packages. Adjust their paths. Hosting a new base needs the owner's Cloudflare login on that computer ([hosted bases](../HOSTED_BASES.md)).

[Readings](2026-12-22-octatrack-dsp-handover/readings) and [scripts](2026-12-22-octatrack-dsp-handover/scripts) are beside this file. The scripts never save the Part. They are one-off tools: some addresses fit one build only. `$SCRATCH` and `$HOME` stand for local folders. The [admission plan](2026-12-22-octatrack-dsp-handover/admission-plan.md) and its [critique](2026-12-22-octatrack-dsp-handover/admission-critic.md) came before the repairs.

`stats cpu` is the mean load, not the longest frame. The render readings in `sustain.jsonl` and everything in `lease.jsonl` had a sample playing.
