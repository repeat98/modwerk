# DRSYNTH testing

Records are in [sdk/drafts/float/TESTING.md](../../../drafts/float/TESTING.md), up to v11. v12 to v18 have no record there.
0.25.0 (v25) on base 0.8.702, a personal build from the sources in #3129: host tests and DSP emulation, and the unit results below.

## Octatrack MKII, 18 December 2026

Development twin `3c4554178d1da522` of base 0.8.701, loaded to RAM; DRSYNTH package `634d2d0538315d28`.

- All 14 of the owner's modules and DRSYNTH loaded together as a trial. No crash, stall or skipped render. The owner
  held four keys at once and played chords: no glitch heard (reported by ear).
- Installed, on no track: frame +0.2 points, longest frame unchanged (82.6 to 82.1 %). The trial rolled back by itself.
- On T1 with single-note trigs, medium pattern: frame +29.2 and +29.5 points in two runs; longest frame 79.7 to 110 %
  and 82.4 to 110 %, no render skipped. DSP +2 to 3 points: the cost is on the ColdFire.
- A trial does not roll back while a track uses DRSYNTH: a power cycle cleared it.
- Not tested: chords over a busy pattern, two DRSYNTH tracks, Keep and reboot, protection at power-on, long sessions.

## v18 to v21 on the MKII, 18 and 19 December 2026

Development twins, loaded to RAM. "Busy pattern": trigs on steps 1, 5, 9 and 13 of T1 to T6. Longest frame in percent.

- Cost, on the optimized build still labelled V18 (package `9f23353e`), alone on T1 on the busy pattern: 83.7 to 106.8, so +23.1;
  installed on no track +0.1. v21 was not read with the price tool; its second PLAY on the busy pattern reads 105.3.
- First PLAY after a boot, busy pattern, 14 modules: v19 134.3 and one render dropped, a click; v21 120.2 and none dropped
  (one run), 105.3 on the second PLAY.
- v21, busy pattern: pattern alone up to 106.8, single keys 109.3, four-note chords 111.7, nothing dropped.
- KEY at 0 and at 127 cost the same (4.3 % mean work, single notes).
- The owner played v21 from 23:42 to 00:02: no click reported, KEY works, processor 81 %. Log: longest 92.3, nothing dropped.
- Picking DRSYNTH after the busy pattern played is refused with the 14 modules installed; after an empty pattern it is accepted.
- v22 (chord notes started one per block) was dropped: its twin ran but never appeared on USB, cause unknown.

## v21 to v25 on the MKII, 19 December 2026

- v21 on the release base 0.8.701: installed, kept over a power cycle, and DRSYNTH saved on T1 is there after save and restart.
  First PLAY 6 s after power-on skipped one DRSYNTH render and held one late frame (device log).
- Digests aligned for the write lease (base): mean lease 13.6 to 10.0; pattern alone 106.8 to 104.5.
- v23, notes one frame after their trig: pattern alone 102.5, one key 104.6, four-note chords 109.7. The owner played it: works.
- v24: a second pick shows DRSYNTH IS ON T1. Cost on T1: 84.7 to 104.6, so +19.9. A PLAY about 2 s after the set loaded, with
  DRSYNTH already on T1, skipped 7 renders on T1 to T5; four PLAYs after it none.
- v25, a chord's notes one per block: first PLAY on the owner's A04 117.1, the next 103.4, nothing skipped (one run); 91.5 without DRSYNTH.

Not tested: the release base 0.8.702 on a unit, changing Parts while notes sound, long sessions, sample-heavy projects.
