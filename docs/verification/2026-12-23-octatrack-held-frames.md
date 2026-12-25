# Octatrack MKII held-frame comparison, 23 December 2026

**All four longer waits stopped audio.** Keep 0.8.11 on hold. Changing only the release time of a single late frame did not fix the stall on this MKII.

## What ran

OS 1.40C, confirmed 0.8.10 in flash (`0541c8f4461502ac`, 23 saved modules). The [development build](https://github.com/repeat98/modwerk/commit/0ebad4e85cfb522469124e9b5ced6cb2879ad14d) is based on 0.8.11 without #3157. RAM only, no modules loaded, no USB audio. The vendor link stayed connected during playback. Rebuilt in WSL with GCC 16.2.0, Elekloader `3b31ef3c0` and OS 1.40C.

- Base identity `02baf8f97848d1db3ace548dc87dffd62996a54190af6986513a5f35dd08caba`.
- Image SHA-256 `30b6fe194c3e2460b514118b6bad9f2915a3f7c8d92ff4ea154c43fcc483c3bc`, 849,580 bytes.
- Used C04, Part 1 as found. Eight STATIC tracks, trig mask `1111` hex on each, pitch and rate locks, LFO settings on T1–4. Six sample list entries showed the loop and two showed a bass sample. The working Part differed from its saved copy and from the [previous run](https://github.com/repeat98/modwerk/blob/c73dc1620105ec6d47cd9d5bd0a4dca4dc71fce2/docs/verification/2026-12-22-octatrack-dsp-handover.md). Checked the Part and pattern hashes before playback. No scene edits or saves.

For each row, set `late:US` on the stopped twin, start C04, check the counters, then run `stretch:100:1:60`. It extends one interrupt at a time to make the next entry about 100 µs late. Stop on the first failure. Read the stall, log and guard timings before a power cycle. Each restart after a stall brought back the original inventory. After stall 72, the unit returned to confirmed 0.8.10 with all 23 original module IDs, names, handles and layouts matching, and 23 saved on the card. This deliberately risks stopped audio and loud transients. Mute monitoring first.

| Release target (µs) | First stop in 60 attempts | Stall | Entry before wait (µs) | Last four frame gaps (µs) |
| ---: | ---: | ---: | ---: | --- |
| 363 (next grid time) | 12 | 68 | 101.9 | 727, 361, 362, 363 |
| 330 | 32 | 69 | 101.7 | 688, 396, 364, 361 |
| 290 | 7 | 70 | 101.8 | 362, 365, 361, 653 |
| 240 | 1 | 71 | 101.7 | 604, 485, 363, 359 |
| 190 (control) | none | — | maximum 102.5 | frames advancing |
| 190 (same boot, second run) | 59 | 72 | 102.3 | 546, 556, 363, 344 |

The 190 µs control stalled after 119 holds on the same boot. One clean minute would have missed it. Each candidate stopped during its first run. These single runs cannot rank failure rates.

## Why the timing summary missed four stalls

The guard saves the eight entry delays in battery RAM (`MWLR`), before waiting. For each stop, the stall number and all eight counts agreed with the live ring read in order from `mw_late_count`. The timing trace is stamped later, after the wait. In stall 68 a 463 µs interrupt led to a 101.9 µs late entry. Holding it to the next grid time produced a 727 µs gap. Subtracting two frame intervals makes that look almost on time. The updated command on the unit showed stall 71 at 101.7 µs before the wait and 241 µs in the trace, and stall 72 at 102.3 and 187 µs respectively. A trace without a value in the 110–190 µs range cannot exclude a late entry.

Stalls 68, 69, 71 and 72 each had three more frame stamps after the held entry. Stall 70 ended on that entry. It recorded eight waits over seven requests, with seven waits after an interrupt of at least 450 µs. Its last gap followed a 202 µs interrupt, so the final wait cannot confidently be attributed to the requested stretch. Stall 69's 159 out-of-window entries were already present at startup. No stall reported a loader or eDMA error.

## What octabam changes

- [Sam Banks's FRAME GUARD](https://github.com/sambanks/octabam/blob/29da2b1781dd5164f3706df2d69a84b08ef62a26/modules/frame-guard/README.md) keeps the 16-sample frame. One frame at 44.1 kHz is 362.8 µs. The second band holds entries already 190–330 µs late to 330 µs. Here the 330 µs trial held an entry about 102 µs late, which upstream's default lower edge of 110 µs would let through. This trial leaves the second band untested.
- [Upstream #1522](https://github.com/sambanks/octabam/pull/1522) reduces the timing estimate from 47,960 to 47,904 counts per frame at 132 MHz. The Modwerk twin uses 47,957. That reduces accumulated error across consecutive late entries. In these five stops the preceding entries were close to zero. Test drift separately.
- [FRAME RECOVERY](https://github.com/sambanks/octabam/blob/29da2b1781dd5164f3706df2d69a84b08ef62a26/modules/frame-recovery/README.md) addresses a burst when a bank is reused. The [Modwerk probe](https://github.com/repeat98/modwerk/blob/0ebad4e85cfb522469124e9b5ced6cb2879ad14d/docs/verification/2026-12-22-octatrack-stability.md#separate-experiments) passed its eight isolated DSP checks here. It was disabled on the twin. The DSP still requests a bank at the same time.

Changing the grid constant alone cannot create a 32-sample block. The DSP raises the request, its two banks alternate, and the [USB callback](../OCTATRACK_API.md) runs every 16 samples. A 32-sample design would need coordinated changes to the DSP exchange, ColdFire processing and USB timing. The 363 µs trial withheld a reply for one frame and left that block size intact.

Next, compare the same playing scene with the wait enabled and disabled on a test build, tracking the bank request and the ColdFire reply around each delayed entry. A skipped bank and a stopped exchange are distinct observations. No longer hold qualified for the double-entry or recording runs. No change to #3157, release firmware, modules or admission limits.

## What the field records add (24 December 2026)

Forced holds on the bench so far: 6 stops in 172 entries of about 100 µs (stalls 67–72). Of 29 shared stall records from bases with the wait, 23 show no late frame at all, so the wait does not explain most stops.

What a skipped frame does, read in stock's code and run in the emulator: the DSP misses one edge, repeats its bank number, and stock sends the buffer it is still building. Core 1 takes no more words in both field records with that pattern. That a half-built buffer crashes it is inferred: 6 of 33 other records show the same status, and nobody has read a healthy unit's.

Neither core has a timeout. Core 0 waits at P:$4b for its audio DMA, at P:$97 for the ColdFire to take a word (whether a unit really waits there is open) and at P:$a3 for core 1. After about 2 ms without a frame the DMA stays off. The watchdog still brought some stops back after half a second (stalls of [27 October](2026-10-27-engines-play-after-boot.md)). The held-frame stops here needed a power cycle.

How the report tells the kinds apart:

| Kind | In the report |
| --- | --- |
| Late entry, held and one frame skipped | one frame 80 to 200 µs late, a gap over 500 µs, then three frames on time; core 1's TXDE clear |
| Late entry that met the next request | an entry 125 to 195 µs late, then frames back to back; frames minus pin7 is 1 or more |
| Transfer chain stopped | frame state other than 7, frames short and on time |
| Effect being loaded | manager phase 3, core 0's last packet a BIND, every frame on time |
| Frames on time, nothing under way | none of the above; the cause is open |

Lateness in the report now counts from 80 to 200 µs, the wait's own range as the trace stamps it. Above that it says "too late to hold", unless another of the last six frames fits.
