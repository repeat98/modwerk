# Shred testing

Only what was run is recorded, with where it ran. Results in dsp_host and the emulator are not hardware evidence.

## 0.1.0-experimental

### In dsp_host (no firmware, no unit)

5 December 2026, Windows, Docker image `modwerk-dsp-host` (Octabam's `dsp_asm`, `dsp_host` and `dsp56kDisassemble`), `sdk/octatrack/tools/dsp_gate.py` 4c33a6ac, source after commit c07f00e57.

- `python3 -B verify.py`: every gate passed. Every instruction decodes as written (signed products only, no `rep`, no `mpysu`), no label is a prefix of another, state stays inside X:(r7+$00..$3f). Mono (both outputs equal), sound out and no stray write at the defaults, the dearest setting with a loud tone and a trig every block, every knob swept with trigs, and the sweep with a 5-frame trig split. Exact silence out for silence in at the defaults, the dearest setting and every knob at 0, with and without trigs; a burst's tail ends in exact silence (at the dearest setting after about 2 s: the narrowest bells ring through +35 dB of drive, -72 dB at 1.5 s, then exact zero). The same output from state filled with two seeds and from garbage state before init. Two instances each render as they do alone.
- SHRED has no bit-exact model. Each optimisation since 4 December was held to the commit before it sample for sample in dsp_host, on four settings with and without a trig every block (88,192 samples each): identical, except the first five calls after init in the one-job-a-call change (5ab758c85), which works the coefficients out one call apart.
- `python3 -B perf.py`: static floor 162 cycles a sample; measured worst 201.4 executed instructions a sample (every knob swept from the dearest setting, a trig split of 1 frame); unsplit 148.8 at the defaults, 181.9 at the dearest, 179.2 moving, 183.5 swept. Stress: eight instances, four a core, every parameter word new every block, a trig every block, splits of 1-15 frames, -guard and -dirty: exit 0, 0 clobbers, 0 stray writes, per-core peaks 796.5 and 757.9.

`npm run perf:audit -- check evidence/performance.json --stamp`:

| Check | Result |
|---|---|
| record | dsp record for shred@0.1.0-experimental |
| cycles | 4 x 162 = 648 of 3120 per sample per core (21%), measured 201.4 per instance |
| stock benchmark | 201.4 vs FILTER 236 (0.85x); the dearest stock effect is 330.94 |
| stress | 4 per core, eight tracks, 3 LFOs and 12 locked slots, 2 s, no clobber, no hang |

### Sound quality

5 December 2026: `npm run fx:audit -- plan out/fx-shred --tail 4`, rendered with `python3 -B verify.py --fx-audit out/fx-shred out/fx-shred-renders --open` (DIST 127, CUT 127, ENV 0, the rest at the defaults: the harshest sound; the dearest setting closes the high-cut and leaves only -100 dBFS), then `npm run fx:audit -- check out/fx-shred out/fx-shred-renders`.

| Signal | Out dBFS | Harmonics dBc | Aliasing dBc | DC dBFS | Verdict |
|---|---|---|---|---|---|
| 1.1 kHz, -12 dB | -11.8 | -7.1 | -19.0 | -85.8 | over the -60 dBc default |
| 1.1 kHz, -1 dB | -11.8 | -7.1 | -18.7 | -88.5 | over |
| 2.7 kHz, -12 dB | -11.8 | -8.5 | -14.6 | -86.5 | over |
| 2.7 kHz, -1 dB | -11.8 | -8.5 | -14.3 | -86.4 | over |
| 5.3 kHz, -12 dB | -11.9 | -11.8 | -11.2 | -85.3 | over |
| 5.3 kHz, -1 dB | -11.9 | -11.8 | -11.0 | -87.0 | over |
| 9.1 kHz, -12 dB | -12.1 | -85.5 | -8.3 | -85.6 | over |
| 9.1 kHz, -1 dB | -12.1 | -91.9 | -8.2 | -87.5 | over |
| idle | | | | | digital silence: ok |
| DC alone | | | | -25.0 from -60 in | over the -45 dBFS hold limit |
| DC under a tone | | | | -75.3 | ok |

- **Aliasing.** The drive is a hard clip, as the stock FILTER's DIST (measured on the unit, 27 November 2026: no gain up to 32, +0.37 dB a step above, a hard clip at 0.2 of a word), with no oversampling, so its harmonics above 22 kHz fold back. The limit is the audit's default, not a rule. The author designed and tuned the sound by ear on the unit and kept it ("klanglich zufrieden", 4 December 2026); oversampling would change the sound and cost cycles. On a kick most of the energy is under 200 Hz, where the folded harmonics are far down; the tones above are the worst case. Not compared with the stock FILTER's own aliasing.
- **DC.** There is no feedback loop: -60 dBFS of DC in comes out at -25 dBFS because the drive's +35 dB at DIST 127 amplifies it, as any gain stage does. The 30 Hz low cut that blocked it was removed at the author's wish on 4 December 2026 (it took the lows under 40 Hz too). Under a tone the DC stays at -75 dBFS. A sample with a DC offset carries it, amplified, to the output.
- Clipping on the store: 0 samples on the rails for every tone (the hard clip sits at 0.2 of a word, under full scale).

### Measured laws (the author's unit)

From the author's recordings through the stock effects (shred_ref.py holds the fits; no stock code or table was read):

- 26 November 2026, noise through the stock EQUALIZER and FILTER, recorded over USB: frequency f(v) = 19.2 Hz x 2^((v - 20) / 10.64) for the EQ bells and the FILTER's WIDTH with BASE 0 (within 5 %); EQ Q (half-gain bandwidth) 3 x 2^((v - 85) / 34.4); bells +24 / -24 dB; FILTER Q 0.52 x 2^(v / 24.2), 12 dB an octave.
- 27 November 2026, sine steps (STEP48 and STEP100) through the stock FILTER: DIST no gain up to 32, then +0.37 dB a step (+19.6 dB at 85, about +35 at 127), into a hard clip at 0.2018 of a word; none at DIST 0. The stock EQ clips at 0.80 of a word. SHRED does both.
- dsp_host renders of SHRED matched the stock EQ and FILTER at the measured settings within 1-2 dB.

### The trig

The envelope and HDCR start on bit 15 of halfword 30 of the track's frame record (r6+$18 on FX1, r6+$12 on FX2), its low nibble the trig's sample. Found with `ot_emu --block-dump` on stock 1.40C (a FLEX track trigged every 4 steps at 140 BPM set it at frames 2, 1183 and 2364), then heard on the author's MKI with base 0.8.3 on 27 November 2026: the envelope restarted on every trig, on FX1 and on FX2; read through x:$208 + $1e it never arrived. Posted as board finding c8515a95.

### On the unit, during development

The author's Probe-Octa (MKI, OS 1.40C), base 0.8.3 until 3 December 2026, then the site-built base ddb56b72. Every build was loaded as a trial with `npm run device -- try PKG --seconds 10 --accept` and kept; the agent saw the verdict (no crash, stall, freeze or skipped track logged) each time, and the author listened and played it.

- 26 November to 2 December 2026: the layout, the defaults, HDCR and bell 3's curve were tuned by ear over about 30 commits (git log). Reported by the author (not observed by the agent): two layouts and one HDCR trial (its length tied to DCY, "klingt nicht gut") were taken back; the clicks on trigs went away with the smoothed cutoff, and a loop with trigs on steps 1 and 3 played cleanly.
- 4 and 5 December 2026: the 30 Hz low cut removed (5efc89c6d), then three optimisations that change no sample (above). Each kept on the unit; the author: "funktioniert".

### Test procedure on the unit

5 December 2026, the author's Probe-Octa (MKI, OS 1.40C), RAM-booted on development twin `117eb07f` of base 0.8.5 (`ddb56b72`: `build_core.py --dev` with the beta flags but `--usb-input`, `--stream-channel` and the controller rows), a new test project, bank A (A01 medium, A02 empty, A04 four steps with trigs on two tracks), transport stopped. `npm run test:procedure -- shred --package shred.mwrm --share SOCKET --no-emulator --soak-pc-channel 1`: package `49671f541efd6f6a50eb2e5c077940c8ea3c9843f05d9d5d025164b2618cda3a`, built from `314f536e` with `module:dev --cycles 202 --cycles-kind executed --state 64`. The checkout carried one uncommitted change, none in the module: the soak's MIDI bridge address taken from `MODWERK_SOAK_MIDI` in `scripts/test-procedure.mjs` and `scripts/octatrack-soak.mjs`, since Windows reserved port 50124 on this computer (its own Fix pull request). 575 s.

| # | Step | Result |
|---|---|---|
| 1 | Software checks | passed (`module:doctor -- --draft shred`) |
| 2 | Beside every other module | in step 1's compatibility line |
| 3 | Name the build | passed |
| 4 | DSP cost model | passed |
| 5 | Emulator rehearsal | not run: no emulator session on this computer |
| 6 | Read the unit | passed: Part 1 on A04, working = saved |
| 7 | Scripted unit pass | passed: FX2 alone on T1 (peak 46.8 % of a frame, admitted in 126 ms) and T5 (54.5 %, 124 ms); eight instances at once, playing: CPU 42.2 %, T1-4 peak 62.5 %, T5-8 peak 70.5 %; 12 of 12 Part switches ran their own effects within 3 s; the inventory as before |
| 8 | Soak | passed: 2,400 operations in 122 s, 265 pattern changes, no crash, stall or frozen frame; the Part put back |
| 9 | Cost on the unit | passed: at rest frame +0, CPU +0; in use on T1 FX2 frame +0, CPU +0.4, DSP T1-4 +3.7; curve on T1, T3, T6, T7 first 0.4, each 0.4; admitted alone on the empty (longest frame 39.7 %) and the medium pattern (78.6 %), 0 dropped, 0 stalls |
| 10 | Put back | passed: inventory as at step 6, Part 1 on A04, working = saved |
| 11 | Agent by hand | in a RAM trial of the same package: T1, FUNC+FX1, LEVEL to SHRED, YES; the FX1 page and EFFECT 1 SETUP match the README; captured as `media/shred-main.png` and `media/shred-setup.png`; rolled back, Part reloaded |
| 12 | The author's own stage | on the flashed base 0.8.5 (`ddb56b72`): the agent kept package `49671f54` (`device -- try --accept`, verdict clean); the author put SHRED on the kick track, saved the Part, power-cycled, listened and played a second instance on FX2. Reported by the author: "Alles gut". After the power cycle the agent read the unit's inventory: Shred (`e2c8223f`) still installed |

A first run the same day (package file `shred-202.mwrm`, the same bytes) passed the same steps; its price was filed under the file's name, so it was run again.

Edge cases:

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Both DSP cores, FX1 and FX2 | the trig word sits at a different offset on FX1 and FX2 | device:test on T1 and T5 FX2; the captures on T1 FX1; verify.py feeds both words | passed |
| Eight instances at once | 64 state words each, one coefficient job a call | device:test, playing; perf.py's stress run | passed |
| Part switches and pattern changes | the state must start clean on a new Part | device:test's 12 switches; the soak's 265 pattern changes | passed |
| Every knob moving every block | the coefficient queue under locks and LFOs | perf.py's stress run (dsp_host only) | passed, 0 clobbers |
| Saved in a Part, power cycle | persistence of the effect id 10 | the author's stage; the inventory read after it | reported fine; still installed |
