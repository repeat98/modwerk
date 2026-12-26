# Improved AMP: testing

Improved AMP 0.2.0-experimental in the first section, 0.1.3-experimental in the next (0.1.2-experimental from "0.1.2: stock's hold compare without a table" down, 0.1.1-experimental from "0.1.1: the UI task's functions built cold" down, 0.1.0-experimental from "The package's own image flashed: IA15" down), Analog Rytm MKII OS 1.74, on the Modwerk base (core-ar2 0.7) with the
amp record hook. The sections from "Unit, ED02" down record the module's builds under its earlier name,
Improved Envelopes (symbols `envelopes_*`, now `improved_amp_*`; HLD then read in ms). "ENV RESET AMP
pre-fade" records the pre-fade's builds from before it moved into this module. The test builds' `.syx`
files stayed on the tester's computer.

## 0.2.0: one curve of round times, and two fixes, 22 Dec 2026

Three changes. All other code, the AMP HLD curve and OVR's are as in 0.1.3.

1. **The curve.** AMP ATK and DEC and FILTER ATK, DEC and REL read `tools/curves.json`: 0, then from each envelope's floor
   0.1 ms steps to 3 ms, 0.2 to 5, 0.5 to 10, 1 to 20 and 2 to 30 ms, then equal ratios to 10 s. The tables and the knob
   texts follow it.
2. **Sample previews hold.** HLD 0 is stock's AUTO and no hold here. Stock's two preview routines (the sampler's and
   GLOBAL > SAMPLES') lock AMP HLD to 0 and DEC to 16: as this module's values, no hold and a decay of about 3 ms, so a
   preview was a blip of about 10 ms in every version before. Four sites now lock AUTO and the first DEC value no shorter
   than stock's 16 (81 on this curve, looked up).
3. **New sounds hold.** A new or cleared sound took stock's default HLD 0. The default is now 127, AUTO: one data site in
   stock's parameter list. A project made with CREATE NEW starts on AUTO too; stock's PRESETS project is stored with HLD 0
   and keeps it. Without the module, stock reads the stored 127 as a hold of about 16 s (README, Changes to stock flows).

**Saved sounds.** A sound saved with 0.1.3 or earlier keeps its ATK, DEC and REL bytes and plays them on the new curve, so
its times change: 127 was 30 s (ATK) or 45 s (FILTER DEC and REL) and is 10 s; 45 was 15 ms and is 9.5 ms (FILTER DEC and
REL 14 ms). Nothing converts them and there is no switch: the author's decision.

**The floors.** The track's filter at full resonance is the tone (7 to 10 kHz, nothing else sounding), recorded from the
track's own output at 48 kHz, velocity 127, on BD and on SD with its machine on DISABLE. An attack's length is its 10 to
90 % rise / 0.8, a decay's its fall from -1 to -40 dB x 60/39, a filter decay's or release's the 90 to 10 % of its pitch
sweep x 3.144. The method read made-up tones of known length right from 0.2 ms (attacks), 0.8 ms (FILTER DEC), about
0.6 ms (FILTER REL) and 1 ms (AMP DEC; between 0.5 and 0.8 ms within 0.07 ms). The rule, written down before any reading:
a floor is the shortest value from which on, on both tracks, a position's length differs from the next by 2 standard
deviations of single hits, moves by at least half of what the texts say, and is at most 25 % longer than its text.

First 0.1.3's curve was recorded (ten hits at 29 positions from 0 to 15 ms). Neighbouring values were told apart well below
the floors; what set them was the text, off by up to 0.4 ms. The new tables allow for that: AMP ATK is built 0.125 ms
longer than its text and for 0.967x the OS's speed, AMP DEC 0.125 ms shorter, FILTER DEC and REL 0.25 ms shorter.

**The new curve, on the author's MKII**, OS 1.74, from RAM, 22 Dec 2026, by the automated rig, in a private set of 45 modules
(RHV3, image CRC `e6a05b21`) whose Improved AMP has these tables and texts; there the base points stock at them, not this
package's `ptr` sites. Ten hits at 23 values of each knob, on BD and SD, none missing. Lengths in ms, BD / SD:

| Envelope | At 0 | First value | 1.5 ms | 5 ms | 15 ms | 94 ms (FILTER DEC, REL 131) | 296 ms (FILTER DEC, REL 379) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AMP ATK | 0.46 / 0.45 | 0.5: 0.55 / 0.56 | 1.50 / 1.49 | 5.14 / 5.15 | 15.3 / 15.4 | 95.9 / 96.1 | 301.8 / 301.9 |
| AMP DEC | under 0.6 (the method's limit) | 0.5: 0.53 / 0.52 | 1.48 / 1.48 | 4.92 / 4.94 | 14.9 / 15.0 | 94.0 / 94.3 | 294.8 / 295.8 |
| FILTER ATK | 0.35 / 0.34 | 0.5: 0.57 / 0.56 | 1.49 / 1.48 | 4.93 / 4.96 | 15.0 / 15.0 | 94.2 / 94.2 | 296.1 / 295.4 |
| FILTER DEC | 0.88 / 0.87 | 1.0: 1.23 / 1.21 | 1.62 / 1.60 | 4.91 / 4.84 | 14.8 / 14.7 | 130.1 / 129.6 | 377.0 / 374.1 |
| FILTER REL | 0.87 / 0.86 | 1.0: 1.23 / 1.21 | 1.62 / 1.61 | 4.88 / 4.84 | 14.7 / 14.7 | 130.2 / 129.6 | 377.5 / 375.4 |

- **The rule holds from the first value on, for all five knobs on both tracks**, at every value measured: 1 to 12, 15, 20,
  26, 31, 36, 41, 46, 51, 74 and 87.
- **The texts:** the first values are 4 to 15 % long (FILTER DEC and REL 21 to 23 %); from 0.8 ms (FILTER DEC and REL
  1.9 ms) all are within 4 %. AMP ATK plays 2 to 4 % long from 2.4 ms on, the same on both tracks.
- **AMP DEC's first value is the least certain:** the method is up to 0.07 ms off there, and on BD the step to 0.6 ms is just
  over the rule's 2 deviations (2.1; on SD 30).
- **Two older cases did not count:** `improved-amp-sound` and `improved-amp-sound-filter` need a BD that rings for 3 s. The BD
  of the kit in use rang 235 ms, so their checks failed; the recordings above measure the same times.
- **Long times**, one hit twice, BD / SD, the difference from the text: 

| Envelope | 1.01 s (FILTER DEC, REL 1.19) | 3.19 s (3.45) | 8.39 s (8.49) |
| --- | --- | --- | --- |
| AMP ATK | +2.4 / +2.5 % | +3.6 / +3.6 % | +2.2 / +2.3 % |
| AMP DEC | -0.8 / -0.5 % | -2.3 / -2.1 % | -5.5 / -5.5 % |
| FILTER ATK | 0.0 / -0.2 % | +0.2 / 0.0 % | 0.0 / 0.0 % |
| FILTER DEC | -0.4 / -0.9 % | -1.3 / -1.7 % | -2.6 / -3.3 % |
| FILTER REL | -1.1 / -1.3 % | -0.8 / -1.0 % | -0.7 / -1.0 % |

This replaces two older statements: that AMP DEC's values 1 to 8 all measured 1 to 2 ms because of the amp's own 0.8 ms
slew (read from the main outs with a low looped tone, too slow to show less), and that FILTER DEC and REL under 15 ms were
not resolved.

**On this computer.** `tools/check_tables.py`: the source's tables are the scripts', and all 128 texts of the five knobs are
their curve's times, none twice on a knob, at most 6 characters.

**rytm-emu, this version alone.** On a development base (send-bus, 01c31caf), PU03: `improved-amp-times` and
`improved-amp-filter-times` show 0, 0.5ms, 2.9ms, 9.5ms (ATK 0, 1, 25, 45), 0, 0.5ms, 2.9ms, 19ms, 353ms, 9.2s, INF (DEC 0,
1, 25, 55, 89, 126, 127) and on the FILTER page 2.9ms (ATK 25), 3.8ms and 10.0s (DEC and REL 25 and 127), as the curve
says; the HLD, OVR and ENV RESET cases show their pages as before. The two fixes, with a card holding two samples for
GLOBAL > SAMPLES:

| Case | 0.1.3 (PU01) | 0.2.0 (PU03) |
| --- | --- | --- |
| The sampler's preview, YES held: the voice's amp state | 3, decaying | 1, held |
| GLOBAL > SAMPLES' preview, YES held | 3 | 1; 3 after YES is let go |
| BD's sound cleared (TRK + PLAY), then a pad hit: the voice's HLD | 0 | 127 |
| LOAD PROJECT > CREATE NEW: HLD of 9 stored sounds, and BD's voice after a pad hit | 0 | 127 |
| AMP page cleared from HLD 20 (rig case `improved-amp-new-sound`) | 0 | 127 |

On the published plain base (8c2aecf9), IA24 replays the three screenshots: HLD's and ENV RESET's byte for byte, DEC's with its
new number.

**On the unit, this version alone.** PU04 (image CRC `75db4982`, SHA-256 `c61a81b7…86ca`; the same code as PU03): this package's
source on a development base with a USB test link (send-bus, 01c31caf), from RAM on the author's MKII, OS 1.74, 22 Dec 2026,
20:49 to 21:06, by the automated rig, in a scratch project. Nobody listened. Ten hits at six values of each knob, lengths in ms,
BD / SD:

| Envelope | At 0 | First value | Value 11 | Value 20 | Value 36 | Value 74 |
| --- | --- | --- | --- | --- | --- | --- |
| AMP ATK | 0.45 / 0.45 | 0.5: 0.55 / 0.56 | 1.5: 1.50 / 1.49 | 2.4: 2.44 / 2.44 | 5: 5.13 / 5.15 | 94.2: 95.9 / 96.1 |
| AMP DEC | under 0.6 (the method's limit) | 0.5: 0.53 / 0.52 | 1.5: 1.48 / 1.48 | 2.4: 2.36 / 2.36 | 5: 4.92 / 4.94 | 94.2: 94.0 / 94.3 |
| FILTER ATK | 0.35 / 0.34 | 0.5: 0.57 / 0.56 | 1.5: 1.47 / 1.48 | 2.4: 2.39 / 2.37 | 5: 4.96 / 4.96 | 94.2: 94.2 / 94.1 |
| FILTER DEC | 0.88 / 0.86 | 1.0: 1.23 / 1.21 | 2.0: 2.05 / 2.03 | 2.9: 2.88 / 2.85 | 7.5: 7.30 / 7.30 | 131: 130.3 / 129.4 |
| FILTER REL | 0.87 / 0.86 | 1.0: 1.23 / 1.21 | 2.0: 2.04 / 2.03 | 2.9: 2.87 / 2.86 | 7.5: 7.37 / 7.30 | 131: 130.2 / 129.5 |

- **Screens:** `improved-amp-times` and `-filter-times` show the 21 screens of the run above, pixel for pixel. `-hld`, `-hld-func`,
  `-ovr` and `-env-reset` show what rytm-emu shows (HLD 0, 0.005 to 124 steps and AUTO, the FUNC stops 0.125 to 64, OVR 0, 1, 64 and
  127, the four ENV RESET values); only the kit's own values beside them differ. The rig calls these cases errors, as no reference is stored.
- **GLOBAL > SAMPLES, FUNC + YES:** held, the voice stays in its hold (HLD lock 127, DEC lock 81) and the sample sounds to its end;
  let go after 150 ms, it stops 150 ms sooner.
- **The sampler's preview of a take:** in its hold while YES is held, in its decay after.
- **A cleared AMP page** (`improved-amp-new-sound`): HLD is AUTO.
- **`improved-amp-save`:** HLD at 1 step and ENV RESET AMP, saved with the kit and changed, are back after the kit is reloaded.
- **Not run on the unit for 0.2.0:** the published plain base, a flash, a project save and load, a power cycle, CREATE NEW, the audio
  load (no code was added to the audio block), pads, a person's ear.

### Test procedure, 0.2.0 (22 December 2026)

Build: revision `bbdec99bbb9d`, package `IA24.syx` SHA-256 `b1ead12f5246dc2e8ed2ffb1529c4c0665d479d3f3503cb88dae83af63bdf448` (alone on the published plain base 8c2aecf9). `npm run test:procedure -- analog-rytm-mkii:improved-amp --no-unit --package IA24.syx`, 32 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result |
|---|---|---|---|
| 1 | Software checks | host | passed (`npm run module:doctor -- improved-amp`) |
| 2 | Beside every other module | contract | not run: the Rytm has no such gate yet; the curve ran on the unit beside 44 other modules (RHV3) |
| 3 | Name the build | host | passed: IA24; the release package links to the same bytes |
| 4 | DSP cost model | contract | not run: Octatrack only |
| 5 | Emulator rehearsal | emulator | not run from the runner; the rig's cases ran in rytm-emu by hand on PU03, the screenshots on IA24 (above) |
| 6, 7, 10 | Read the unit, scripted pass, put back | unit | not run from the runner (`--no-unit`); the rig ran the cases on PU04 by hand (step 11) and put the flashed build back |
| 8 | Soak | unit | not run: no Rytm soak yet |
| 9 | Cost on the unit | unit | not run: no code was added to the audio block, the tables have the same size |
| 11 | Agent by hand | unit | PU04 alone from RAM: envelopes, screens, both previews, a cleared page, a kit saved and reloaded (above): passed |
| 12 | Submitter's own stage | unit | the author's: not run by ear; the measured times stand for it by their decision |

Edge cases for this change:

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| The first values after 0 | The hardware's own ends are as long as they are | Unit, alone and in the set, BD and SD, ten hits a value | pass: each is its own length, 4 to 23 % over its text |
| The longest times | The rate words are coarsest there | Unit, in the set, BD and SD, 1 s to 8.5 s | pass: within 4 %, AMP DEC 5.5 % short at 8.4 s |
| AMP DEC 127 | INF sits beside a curve that ends at 10 s | Unit, alone: the screen; rytm-emu: the preview's lookup | pass: reads INF; the lookup stops at 126 |
| A preview let go early | It now has a hold to leave | Unit, alone: YES for 150 ms | pass: it stops |
| A sound saved with 0.1.3 | Its bytes read the new curve | Read in the code; not run | not run: the bytes are kept, the times change |
| Settings saved with the kit | HLD's default moved | Unit, alone: a kit saved, changed and reloaded | pass: HLD and ENV RESET are back |
| A cleared page, a cleared sound, a new project | Stock's default HLD was 0 | Unit, alone: the page; rytm-emu: all three | pass: HLD is AUTO |
| ENV RESET AMP's fade, the hold count | They follow the attack's records | Code review: they decode any rate word | not run on a unit for 0.2.0: that code is unchanged |

## 0.1.3: ENV RESET AMP's fade at twice the rate, 4 Dec 2026

The change: the pre-fade's rate words in `src/pre-fade.s` go from exponent 6 to exponent 5
(`0xb006a7ec`/`0x3006a7ec` to `0xb005a7ec`/`0x3005a7ec`), twice the rate. Nothing else in the module
reads them: `follow()` decodes any rate word, and the window (10 blocks, 6.7 ms) and the retrig
half-spacing count blocks, not the ramp. Fingerprint (as below, the same seven files):
`3fcc0ffa…c076`, `evidence.sourceSha256`. The test builds' `.syx` files stayed on the tester's
computer.

- **Why.** On 4 December 2026 the author's rig (Unit rig, below) put nine sequenced BD trigs 250 ms
  apart on a voice still at the top of its hold (ATK 0, HLD 4 steps), ENV RESET AMP, on BD HARD
  (stock), BD ANALOG (Analog BD 0.2.3) and a third BD machine. With 0.1.2's rate the voice was still 6
  to 17 dB above silence when the next hit sounded (Hilbert envelope, 1 ms smoothing; the ramp took
  about 7.5 ms from the top against the level model's 4 ms, longer than the window).
- **Unit rig.** ER02 (sha256 `dcb0b1d6…fa30`, unpacked CRC `964f4d0c`): the same 25-module private set
  as the run above on the development base with the USB test link (`22c40a35`), with this release's
  fade and a private speed-up of the trig scan's idle path that is not in this release. Loaded to RAM on
  the author's Analog Rytm MKII and run by the automated rig with the author's go, scratch project, the
  main outputs recorded through an audio interface (inputs 11/12, 48 kHz). The same case, and two
  retrig cases on BD HARD (four strikes a trig, HLD holding each into the next; 120 and 200 BPM).
  - Peak level in 0.5 ms bins before every trig after the first, on all three machines: the voice falls
    from the top to silence in about 2 ms, starting about 6.5 ms before the hit, and stays silent 4 to
    5 ms. What remains there is a slow offset from the interface's input settling: with a straight
    line taken out, the signal over the 3.5 ms before each hit is -93 to -103 dBFS (RMS) before every
    later hit of every AMP take; at ENV RESET OFF it is -54 to -61 dBFS, the voice still sounding.
  - The retrig cases: at AMP the same fall and gap before every strike after a pattern's first, 75
    and 125 ms apart (-93 to -103 dBFS, 30 strikes); at OFF the voice still sounds there. Their own `dips` measure (a 30 dB fall of the peak) counts the
    interface's offset as level, so it reads 9 of 15 and 0 of 9: a measure fault, not the module's.
  - The attack stage (ATK 84, each hit still in its attack at the next trig): at AMP every hit
    restarts the ramp, as for 0.1.2.
- **Emulator.** IA20 (sha256 `578b518f…d745`: the Modwerk base's published plain variant `6dce8111`
  and this release alone, linked by `scripts/link-image.mjs`) in rytm-emu `2ac0f1f` (the author's
  local build): capture.json's two plans ran to 89 AMP page and 18 ENV RESET frames, and the three
  committed captures came out byte for byte the same.
- **Not run for 0.1.3:** this release alone on a unit (the rig ran it in the private set above), the
  package flashed, a project save and load, a power cycle, the audio load (the fade's code is the
  same size and runs the same instructions), pads and MIDI notes (no pre-fade, as before), a person
  listening to the gap before each hit.

## Test procedure, 0.1.3 (4 December 2026)

Build: revision `d59de8c45c23` with this record's edits uncommitted (no source change), package `Rytm-IA20-os1.74.syx` SHA-256 `578b518f4adc9f4e633070b7bb7483222a06f9b28c100322e9f69f9377e3d745` (IA20, alone on the published plain base). `npm run test:procedure -- analog-rytm-mkii:improved-amp --no-unit --package ../amp-013/Rytm-IA20-os1.74.syx`, 30 s. Emulator results are not hardware evidence; only what ran on the unit is.

| # | Step | Layer | Result |
|---|---|---|---|
| 1 | Software checks | host | passed (`npm run module:doctor -- improved-amp`) |
| 2 | Beside every other module | contract | not run: the Rytm has no such gate yet; on the unit the fade ran beside 24 other modules (ER02) |
| 3 | Name the build | host | passed: IA20 |
| 4 | DSP cost model | contract | not run: Octatrack only |
| 5 | Emulator rehearsal | emulator | not run from the runner: IA20's published base has no USB test link for the rig's cases; capture.json's plans replayed on IA20 to the committed screens byte for byte |
| 6, 7, 10 | Read the unit, scripted pass, put back | unit | not run from the runner (`--no-unit`); the rig's cases ran on ER02 by hand (step 11) |
| 8 | Soak | unit | not run: no Rytm soak yet |
| 9 | Cost on the unit | unit | not run: the fade's code is the same size and runs the same instructions; only two constants change |
| 11 | Agent by hand | unit | ER02 from RAM, the rig's three cases (0.1.3, above): passed by the peak level and the signal before each hit; the rig's own `dips` measure fails on the retrig cases (the interface's offset) |
| 12 | Submitter's own stage | unit | the author's: not yet |

Edge cases for this change (the pre-fade's ramp at twice the rate):

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| A trig on a voice at the top of its hold | The point of the change | Unit, ER02: nine trigs 250 ms apart, three BD machines, ENV RESET AMP and OFF | AMP: silent 4 to 5 ms before every later hit; OFF: still sounding |
| A trig on a voice still in its attack | The ramp starts from wherever the attack is | Unit, ER02: ATK 84, each hit in its attack at the next trig | AMP: every hit restarts the ramp, as for 0.1.2 |
| A retrig series (four strikes a trig) | Each strike's fade is its own | Unit, ER02: BD HARD at 120 BPM (125 ms apart) | AMP: silent before every later strike; OFF: still sounding |
| A fast series (75 ms apart) | Less time between strikes | Unit, ER02: BD HARD at 200 BPM | AMP: silent before every later strike |
| A roll faster than twice the fade | The code fades over half the spacing there | Not run on a unit | Not tested: a faster ramp only reaches silence sooner |
| The level follower and the hold count | They read the fade record | Code review: `follow()` decodes any rate word; the hold count ignores the fade | Unchanged |
| Pads and MIDI notes | No pre-fade, as before | Not run | Not tested; the code path is unchanged |

## 0.1.2: stock's hold compare without a table, 17 Nov 2026

The change: stock's hold compare in `amp_env_commands` (0x40109bc2..0x40109bd1, every block of state 2:
the hold counter against the entry for the knob's value in the hold table) no longer reads the
module's 512-byte table of 0x7fffffff, which a `ptr` site pointed it at. Two byte sites make it compare
the counter with 0x7fffffff held in a0: the table's lea becomes `movea.l #0x7fffffff,%a0` (6 bytes) and
the indexed compare `tst.l %d1; cmp.l %a0,%d1` (4 bytes). The compare sets the same flags as before
for every counter and every HLD value, so the branch after it, the state and the counter move as
before; a0 is scratch from there to the loop head, which loads it again (the record hook's entries may
use it). No change in behaviour is intended. Fingerprint (as below, the same seven files):
`ff15f650…e13c`, `evidence.sourceSha256`. The test builds' `.syx` files stayed on the tester's
computer.

- **Reading.** Stock OS 1.74 read from the tester's own copy: the only code that writes the voices'
  amp states and hold counters is `amp_env_commands` (no other absolute reference to them); the hold
  table was read only at this compare. The two sites overlap no other site of this module or the base, and a scan of the whole
  image finds no stock branch into them after their first byte.
- **Package.** `.run` 8,364 bytes (0.1.1: 8,876), 512 fewer; it is 0.1.1's `.run` with the table taken
  out, byte for byte, and its relocations the same moved by the table's length. `.bss` unchanged
  (160). Linked alone on the plain base (IA17, sha256 `32787aac…f6e0`) the module takes 8,716 bytes of
  the shared mod area (ramSpare 110,288; 0.1.1's package on the same base, IB11: 109,776). Beside the
  two sites, the image differs from IB11 only in addresses that moved with the table and in the
  base's count of the `.run` length.
- **rytm-emu** (`2ac0f1f`, the author's local build). IA17 against IB11 from cold boot, the same input:
  BD pad hits with HLD turned through 0, one step, 16 steps, 126 and AUTO, turned to and from AUTO
  inside a hold and a gate, ATK raised, SD and CH hits and a fast series inside an 8-step hold: the
  analog voices' recording and every DAC word the same, and voice 0's state and hold counter, read
  every million instructions (4,300 readings, through states 1, 2 and 3), the same. With voice 0 put in
  state 2 and its counter poked to 0x7fffffff, 0x7ffffff0, 0x80000000 and 0, both images move it the
  same way. The screenshot plans: all 89 AMP page frames and 18 ENV RESET frames the same bytes as
  IB11's, and the three captures the same as those committed since 0.1.0.
- **Host.** The pre-fade scan's host test passes (68 checks); `improved_amp_voice` and the pre-fade are
  byte-identical to 0.1.1's, so their earlier host results stand.
- **On the unit.** IA18 (sha256 `d41c5c59…f4cc`, unpacked CRC `8acf944e`): this version on the
  development base with the USB test link (`8e336c94`) alone, linked on RB08's store lock (ramSpare
  94,896; 0.1.1's package on the same base and lock, IB12: 94,384). Loaded to RAM on the author's
  Analog Rytm MKII (RB08 in flash) and run by the automated test rig with the author's go, 17 Nov
  2026, in a scratch project, 120 BPM. With a looped sample on BD, the two hold cases measure every
  hold as 0.1.1 and 0.1.0 did (len20 at HLD 0 8.5 ms; HLD 15 19.0, 31 60.5, 42 135.0 for a short and a
  long note, 57 308.0; 42 at 90 BPM 176.0; AUTO 108.5 for a 100 ms note and 509.5 for 500 ms; 42 at
  the track's faster speed 92.5 and back 134.5): every sound check of `sound-hld` and
  `sound-hld-speed` passes. Their screen compares of stock's SCALE page fail on its speed digit, as
  for 0.1.1. Of the other cases env-reset, filter-times, hld, hld-func, ovr, save, times,
  prefade-swing and first-trig pass. The rest (the pre-fade's and the other sound cases) ran without a
  sound that rang through them: the BD's sample was cleared or quietened by the rig's cases
  part-way through (a rig fault, not traced), so they measure the sound, not the module; their code
  is byte-identical to 0.1.1's. The author also played holds by ear on IA18 and heard nothing wrong.
- **Not run for 0.1.2:** the package flashed, a project save and load, a power cycle, the audio load,
  the pre-fade cases with a ringing sound.

## 0.1.1: the UI task's functions built cold, 16 Nov 2026

The change: the functions that run only in the UI task (the tick, the knob texts, FUNC + turn's HLD jump
and their helpers) are marked `IA_UI`, `__attribute__((cold))`, so GCC builds them for size, out of the
hot code. `improved_amp_voice`, the pre-fade and every hook stay at -O2. No change in behaviour is
intended. Fingerprint (as below, the same seven files): `fa0f2eac…b1c7`, `evidence.sourceSha256`. The
test builds' `.syx` files stayed on the tester's computer.

- **Objects.** Before and after compared: every function left at -O2 has byte-identical instructions
  apart from relocation offsets. An independent review of the change found no defect.
- **Memory.** `.run` 8,876 bytes (0.1.0: 9,192), 316 fewer. Linked alone on the plain base (IA16,
  below) the module takes 9,228 bytes of the shared mod area (ramSpare 109,776; 0.1.0's IA15: 9,548).
- **Images.** All on OS 1.74: a development build of Modwerk's base with the USB test link (`8e336c94`,
  the send-bus base from a private tree that leaves out the send bus, as in the author's combined
  images) plus four modules, each with the same change: Control In Actions, Filter Hz, Improved AMP and
  Quick Mod Assign. CB00 (`2df46aa4…48f9`) carries their sources before the change, CA01
  (`cfc5ee3b…61fa`) after it; both are rytm-emu RAM-boot builds. CA02 (`8c732687…b5b5`) is CA01's
  sources on the store lock of RB08, the build in the unit's flash. These sources differ from this
  folder's only in the text of the macro's comment; they were linked before the version number moved to
  0.1.1, so CA02's link log names 0.1.0-experimental.
- **rytm-emu.** CB00's screens and measures were recorded as references; CA01 passes all 26 emulator
  cases against them (identical screens and measures), Improved AMP's 8 among them: env-reset,
  filter-times, hld-func, hld-speed, hld, ovr, save and times.
- **On the unit.** CA02 loaded to RAM on the author's Analog Rytm MKII (RB08 in flash) over the
  development link, run by the automated test rig with the author's go, 16 Nov 2026 (reports kept on the
  tester's computer). Screen references: the repository's unit references for this module. Of the 25
  cases 18 pass: env-reset, filter-times, hld-func, hld, ovr, save, times and prefade-fast (on a fresh
  kit), and, with a looped sample on BD (these cases need a sound that rings), first-trig, prefade,
  prefade-cond, prefade-edit, prefade-locktrig, prefade-micro, prefade-mute, prefade-retrig,
  prefade-series and prefade-swing. 7 fail:
  - sound, sound-filter, sound-hld and sound-ovr: their exact lengths and peaks were written for one
    particular ringing sound, and the looped sample measures differently;
  - hld-speed, sound-hld-speed and sound-hld's screen compares: the track-speed digit on stock's SCALE
    page;
  - prefade-lock: the lock screen differs, and one extra dip, likely the sample's loop point.

  Earlier passes on the author's edited kit and on a fresh kit failed the sound cases because the BD did
  not ring (about 126 ms). The audio path's functions (`improved_amp_voice`, the pre-fade) are
  byte-identical to 0.1.0's.
- **Screenshots.** IA16 (sha256 `4579c5bf…b37a`: the Modwerk base's plain variant `1c14b6b0` and this
  version's exported package alone, linked by `scripts/link-image.mjs`) in rytm-emu `2ac0f1f` (the
  author's local build with a RAM-boot patch) with `media/capture.json`'s two plans: the three captures
  are byte for byte those committed for 0.1.0, and every frame of both plans (89 on the AMP page, 18 to
  ENV RESET) is the same bytes as IA15's (0.1.0's package, `0d7be506…3105`, relinked here byte for
  byte) in the same build.
- **Not run for 0.1.1:** IA16 or the package on a unit, a flashed image, a project save and load or a
  power cycle, and the audio load (the audio path's code is unchanged; 0.1.0's figures stand below).

## The package's own image flashed: IA15, 12 Nov 2026

The author flashed IA15 (sha256 `0d7be506…3105`: the Modwerk base's plain variant `1c14b6b0` and this
package alone, linked from the committed package, no test link) to their Analog Rytm MKII, OS 1.74,
and worked in a scratch project; the BD voice was recorded over USB (OVERBRIDGE) and played by MIDI
notes on the auto channel, the FILTER page set open by CC.

- **Boot.** It booted from flash to the normal screen, as the author reported. Notes at 120 BPM and 1x:
  `len20` 9.5 at HLD 0, 135.5 at HLD 42 (one step), 510.0 at HLD 66 (four steps), 309.5 for AUTO with a
  300 ms note.
- **Pads.** The author hit the BD pad three times with HLD at 42: each hit stayed within 1 dB of its
  peak for 127.0 to 128.5 ms, where a MIDI note at the same HLD did for 126.0. (A pad hit came out
  2.2 dB louder than the note at velocity 100, so its `len20` reads longer, 152.5 to 168.5.)
- **Project save and load.** On the BD, HLD 66 and SOUND SETTINGS > ENV RESET at AMP; the project
  saved; HLD turned to 0 and ENV RESET to OFF unsaved; the project loaded again: HLD read 4 and ENV
  RESET AMP, as the author reported, and a note held 509.5 ms, as before the save (509.5). Run twice.
- **Power cycle.** Off and on, booted into the project: HLD 4 and ENV RESET AMP, as the author
  reported; a note 509.0 ms, then 134.5 at HLD 42 and 10.0 at HLD 0.
- **Not run on the flashed image:** the sequencer, so ENV RESET AMP's fade before sequenced trigs (run
  on IL05 and IL06 above), and a sound saved to the pool.

## This version on a unit: IL06 and IA15, 12 Nov 2026 (the hold ended by the module alone)

After an independent review of the source below, two changes, both in how a timed hold ends: stock's
own hold compare (0x40109bc2), which this module points at its own table, now reads entries out of
its counter's reach, so only the module's count of steps ends a hold; and a voice in its gate or
hold whose record the pre-fade has taken is no longer left to the writer's skip, so its count goes
on under a fade. Before, stock's compare, still reading a time table, ended a hold early when HLD was
turned to AUTO late in a long hold at a slow tempo, and could end one during a fade. Fingerprint
(as below): `5d08df1f…7331`, `evidence.sourceSha256`.

- **Before the unit.** A host model of stock's envelope states (read from `amp_env_commands`, OS 1.74),
  the pre-fade's record and the writer's skip, with the source before and after: 400 random scenarios
  (HLD, ATK, tempo, speed, note-off, HLD changes, tempo changes, chokes) end the same; the two cases
  above now differ as intended (HLD 114 at 30 BPM turned to AUTO in the hold with the note held: the
  decay at the note-off, not at the turn; a 10-block fade inside a 4-step hold: the hold still ends on
  its step). rytm-emu: IA15 (this package's image, sha256 `0d7be506…3105`) against IA14, the 89 AMP
  page frames and 23 ENV RESET frames the same bytes, the fade words the same in all 19,400 readings.
  An independent review of the change read stock's state machine and found no path where a hold
  never ends.
- **On the unit.** IL06 (sha256 `8f1f4df1…f90f`, the module alone on the development base with the
  USB test link, loaded to RAM), the cases this change can reach: the hold's lengths (`len20` 10.0,
  20.0, 61.5, 135.0, 135.0 with a 400 ms note, 308.0, 176.5 at 90 BPM; AUTO 109.0 and 509.5), the hold
  against track speed (135.0, 93.5 at 3/2x, 135.0), and the pre-fade before sequenced trigs (18 dips at
  AMP and at AMP+FILT, none at OFF, FILTER or for MIDI notes): all pass. The hold-length case first
  failed on the SCALE SETUP screen it opens: the popup's edges had not finished drawing in its
  reference; it now compares the popup's content, and passed. Then HLD turned by CC during a note,
  measured on the BD: a 4-step hold with no turn 500.5 ms; turned to AUTO 200 ms into a held 800 ms
  note, 800.5 ms (the gate took over); AUTO turned to 1 step 60 ms into a 400 ms note, 138.5 ms; a
  4-step hold turned to AUTO 250 ms after a 100 ms note, 482.0 ms. Stock moves the live HLD byte to a
  CC's value over 100 to 230 ms (read over the link: 66 to 127 passed 112, 125 and 126 and arrived at
  234 ms; 127 to 42 passed 51 and arrived at 99 ms), and the hold follows the byte as it moves: the
  last two are as long as that, not as long as the turn's moment would say.
- **Not run on the unit for this change:** the other 22 cases (the screens are the same bytes in
  rytm-emu, the rest untouched by it), the package's own image, the idle meter.

## The source before: IL05, IA14 and the idle load, 11 Nov 2026 (HLD in steps)

The author's Analog Rytm MKII, OS 1.74, run hands off by the author's automated test rig, as its reports
have it, in the evening of 11 November 2026. That source (0.1.0-experimental; fingerprint, the `sha256`
of `sha256sum build.json src/amp-write.s src/hot.h src/improved-amp.c src/ovr.s src/pre-fade.c
src/pre-fade.s`: `bceb210f…3e33`) differs from the one of the next section in
the hold. HLD was a fixed time, shown as steps of the tempo it was drawn at. It is now counted in steps
of the voice's track on the musical clock, so it follows the tempo and the track's speed; 13 knob
values sit exactly on the step grid, where FUNC + turn stops; and the knob's text is the same at every
tempo. ATK, DEC, REL, OVR and the pre-fade are as they were (the trig scan now also leaves what the
clock moved each block).

- **The 25 cases.** IL05 (sha256 `776adbab…1e82`): this module alone on the development base with the USB
  test link, loaded to RAM. Five cases were rewritten for the hold in steps (HLD's screens, FUNC + turn,
  HLD against track speed by screen and by sound, the hold's lengths); their reference screens, and the
  kit save case's, were kept in this run after a look at each one. The other 20 passed in the first run
  against the references of 10 November, the five in the run after their references were kept. Read:
  - Screens. HLD 0, 1, 6, 15, 42, 126 and 127 read 0, 0.005, 0.032, 0.080, 1, 124 and AUTO. HLD 42 reads
    1 at 120 and at 90 BPM, and with the BD track's scale at 1x, 3/2x and 3/4x (ADVANCED scale mode, the
    SCALE SETUP screens compared). FUNC + turn from 0 reads 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 8, 16,
    32, 64 and AUTO, a turn more stays there, and three turns down read 64, 32 and 16; from HLD 7 (0.037)
    it reads 0.125 and 0.25 up, 0.125 and 0 down.
  - The hold by sound: BD hits by MIDI note, ATK 0, DEC 55, the sequencer stopped. `len20` 10.0, 19.5,
    61.0, 135.0 and 308.0 at HLD 0, 15, 31, 42 and 57 at 120 BPM and 1x: holds of 9.5, 51.0, 125.0 and
    298.0 ms for 0.080, 0.411, 1 and 2.38 steps (10.0, 51.3, 125.0 and 298.0). The same 135.0 with a 400 ms
    note. At 90 BPM HLD 42 reads 176.5, a hold of 166.5 ms (one step is 166.7). With the track at 3/2x it
    reads 93.0, a hold of 83.0 (83.3), and 135.0 again back at 1x. AUTO reads 108.5 and 509.5 for a 100
    and a 500 ms note. The musical clock, read twice 200 ms apart with the sequencer stopped, had moved
    8,640,000 units, its rate at 120 BPM: these holds were counted on a running clock, not on the
    fallback for a standing one.
  - The rest, as in the sections below: `len20` 9.5, 102.5 and 2943.5 at DEC 55, 89 and 127; OVR's peak over
    OVR 0 +0.15, +1.26, +2.52, +4.72, +5.91, +6.65, +7.19, +7.70, +8.20, +8.77 and +8.84 dB at 1, 8, 16, 32,
    48, 64, 80, 96, 112, 126 and 127; FILTER DEC 7.0, 13.0, 25.0 and 37.0 and REL 56.0, 61.5, 73.0 and 85.0
    at 65, 75, 85 and 89; 18 dips for 19 sequenced trigs at AMP and at AMP+FILT, none at OFF, at FILTER or
    for MIDI notes; 15 dips for the retrig lock, 6 for the series a note trig ends, 9 at 200 BPM (74.5 ms
    apart), 3 and 15 with lock trigs (61.5 ms apart), 6, 3 and 4 with the conditions, 3 a time round with
    micro timing (197.0 ms apart), 14 at swing 50 % and 66 % (124.5 and 85.5 ms apart), 8 around the mute,
    0, 8 and 0 around the ENV RESET edit, and 2, 1, 0, 1 for the sound locks.
- **The package's own image.** IA14 (sha256 `c64b0477…cffe`): the plain base and this module alone, no
  link, loaded to RAM; the package built in isolation links to the same bytes. The unit stopped answering
  the link, as an image without it does. Fifteen MIDI notes with CCs on the auto channel, which set the
  BD's AMP page and its FILTER page (lowpass open, no envelope), at the 120 BPM and 1x the cases left
  (the image has no link to read them by), the BD voice recorded: `len20` 9.5 at HLD 0; 26.0, 73.0, 135.5,
  260.0 and 510.0 at HLD 19, 33, 42, 53 and 66, holds of 16.5, 63.5, 126.0, 250.5 and 500.5 ms for 0.125,
  0.5, 1, 2 and 4 steps (15.6, 62.5, 125, 250 and 500); 308.0 at HLD 57; 110.0 and 514.0 for AUTO with a
  100 and a 500 ms note; 101.5 at DEC 89; attack 15.5 at ATK 45; OVR's peak +1.25, +6.57 and +9.10 dB at
  8, 64 and 127 (through the filter fully open, not as the kit has it). Keys, screens, the sequencer and
  a boot from flash were not part of it.
- **External MIDI clock.** IL05 again, later that evening, with CLOCK RECEIVE on and the sequencer
  stopped. MIDI clock was sent over USB without START at 90 BPM, then at 150 BPM, then stopped, and a
  BD hit at HLD 42 was recorded in each phase. On its own clock the tempo word read 120.0 BPM and one
  step held 125.5 ms. With the 90 BPM clock the tempo word read 90.0 and the musical clock ran at 90.2
  BPM's rate (two reads 6 s apart): the step held 165.5 ms (166.7). With 150 BPM it read 150.0 and 150.2:
  101.5 ms (100.0). After the clock stopped the Rytm kept 150.0 BPM and its clock ran on at that rate:
  100.0 ms, 1.5 s and again 12 s after the last tick. In all five phases the clock moved every block
  by twice the tempo word (40 reads a phase of what the module counted, within 2 units of it): with
  the sequencer stopped an external clock sets the tempo and the clock never stood, so the fallback
  for a standing clock was not reached.
- **Idle load.** IM05 (sha256 `80ce9b6d…13df`): the development base, the meter of the next section and
  this source. Sequencer stopped, 120 BPM, the kit with four tracks on ENV RESET AMP+FILT, six windows of
  20 s: the audio block 67.40 to 67.51 % busy, 1.09 to 1.14 % of it in the amp record hook. The source
  before read 67.27 to 67.29 % and 1.00 to 1.02 % in that kit (next section's table), so this one costs
  about 0.1 point more at idle. Where it goes was not traced: in rytm-emu, which counts instructions
  only, the same meter reads 356 ticks a block in the hook for this source and 348 for the one before.

Before the unit: a host model of the hold decision, old code against new. Of HLD 0 to 126, 114 hold
exactly as many blocks as before at 120 BPM and 1x, and the 13 on the grid differ by at most 4 % (HLD 19
24 to 25 blocks, HLD 42 188 to 189, HLD 114 11,695 to 12,001). A step holds 30 to 300 BPM and the seven
speeds as the arithmetic says (HLD 42 at 1x 189 blocks, at 2x 95, at 1/8x 1,501); a tempo halved 100
blocks into a one-step hold ends it at block 278; a clock that stands from block 50 on ends it 12
blocks late, on the fallback; blocks whose record the pre-fade takes are counted. All 127 knob texts
were printed and read. The scan's 68 written cases pass, and the scan before and after gave the same
marks on 10 million random states. rytm-emu, IA14 against IA08: the fade mask, the started bits and the
series' words are the same in all 19,400 readings, the ENV RESET frames are the same bytes, and the AMP
page's frames differ only where HLD's text shows (HLD 42 reads 1). Two independent reviews: the code,
and the rig's cases before the unit run (it had the speed screens compared and every FUNC stop looked
at, and added the read of the clock).

Runs that told nothing, and why:

- External sync, first try. MIDI clock was sent to the unit over USB at 90 and at 150 BPM, without
  START, and then stopped. The unit's clock and tempo word stayed at 120 BPM throughout and HLD 42 held
  124.5 to 125.0 ms in every phase: CLOCK RECEIVE was off. The run above was made after the user
  switched it on.
- The first run on IA14 recorded the BD 30 dB down and short. The unit boots with the working kit it
  kept, not the saved one, and that one had the BD's filter closed from a filter case; the flashed
  build played it the same until the saved kit was reloaded. The run above set the FILTER page by CC.
- Five cases stopped the first run for want of references (the new texts and screens), not on a
  failure. The tool that loads an image to RAM hung reopening its MIDI port after three of four boots;
  the image ran each time.

Not run on a unit in this version:

- An external MIDI clock with the sequencer running on it (START sent), and a clock that stands: the
  fallback is read in the code and run in the host model only.
- A tempo or speed change during a hold; NORMAL scale mode (the pattern's one scale); speeds other
  than 3/2x by sound and 3/4x by screen; holds over 4 steps by sound; the hold of a sequenced trig; a
  hold shorter than a block.
- A boot of this package's image from flash, and its keys, screens and sequencer (IA14 ran from RAM
  with notes and CCs only).
- A power cycle, a project save and load, a sound stored to the +Drive and loaded again.
- Pads; a pattern change inside a fade; probability conditions.
- The comparison with stock (OVR's curve, the FILTER times): run on the earlier source, 10 November.
- OVR's curve by ear, and with another sound or unit.
- The audio load while a pattern plays: the meter was read with the sequencer stopped.

## The source before the hold in steps, on a unit: IL04, IA12 and the idle load, 11 Nov 2026

The author's Analog Rytm MKII, OS 1.74, run hands off by the author's automated test rig, as its reports
have it. That source (fingerprint, the `sha256` of `sha256sum build.json src/amp-write.s
src/hot.h src/improved-amp.c src/ovr.s src/pre-fade.c src/pre-fade.s`: `d2f40562…05d6`; HLD was then a
fixed time) differs from the one of the runs of 9 and 10 November (next section) in what an
idle audio block costs and in nothing a musician can see or hear; that is what these runs check.

What changed: the words the two amp record entries read every block share one cache line; an idle
voice leaves both entries without reading the stored records; the trig scan returns early when no
queued event's time is inside its window and no track has both AMP in ENV RESET and a retrig series
running; the OVR reader keeps its last answer a voice.

- **The 25 cases.** IL04 (sha256 `662faad7…12b5`): this module alone on the development base with the USB
  test link, loaded to RAM. All 25 cases pass in one run against the references kept on 10 November.
  Read in that run: `len20` 9.5, 19.5, 61.0, 134.5 and 308.0 at HLD 0, 15, 31, 42 and 57, 108.5 and 509.5
  for AUTO with a 100 and a 500 ms note; 10.0, 101.5 and 2943.5 at DEC 55, 89 and 127; OVR's peak over
  OVR 0 +0.15, +1.26, +2.52, +4.73, +5.92, +6.67, +7.20, +7.72, +8.21, +8.78 and +8.84 dB at 1, 8, 16, 32,
  48, 64, 80, 96, 112, 126 and 127; FILTER DEC 7.0, 13.5, 25.0 and 37.0 and REL 56.0, 61.5, 73.5 and 85.5
  at 65, 75, 85 and 89; 18 dips for 19 sequenced trigs at AMP and at AMP+FILT, none at OFF, at FILTER or
  for MIDI notes; 15 dips for the retrig lock, 6 for the series a note trig ends, 9 at 200 BPM (74.5 ms
  apart), 3 and 15 with lock trigs (61.0 ms apart), 6, 3 and 4 with the conditions, 3 a time round with
  micro timing (197.5 ms apart), 14 at swing 50 % and 66 % (124.5 and 85.5 ms apart), 8 around the mute, 0,
  8 and 0 around the ENV RESET edit, and 2, 1, 0, 1 for the sound locks. Each is within the tolerance of
  the next section's figure.
- **The package's own image.** IA12 (sha256 `e28ebdd4…ed3f`): the plain base and this module alone, no
  link, loaded to RAM. The unit stopped answering the link, as an image without it does. Eleven MIDI
  notes with CCs on the auto channel, the BD voice recorded: `len20` 9.5, 134.5 and 308.0 at HLD 0, 42
  and 57; 111.0 and 512.0 for AUTO with a 100 and a 500 ms note; 102.0 at DEC 89; attack 15.5 at ATK 45;
  OVR's peak +1.25, +6.66 and +8.86 dB at 8, 64 and 127. The same eleven on IL04 just before: 9.5, 134.5,
  308.0; 113.5, 513.5; 102.5; 15.0; +1.25, +6.66, +8.86. Keys, screens, the sequencer and a boot from
  flash were not part of it.
- **Idle load.** A meter built for this test stamps the 132 MHz timer at the audio block's first and
  last handler and at the amp record hook's first and last entry (88,000 ticks a block). Sequencer
  stopped, 120 BPM, three windows of 20 s an image, each image the development base, the meter and:

  | Image | Kit | Audio block busy | In the amp record hook |
  | --- | --- | --- | --- |
  | nothing more | four tracks on ENV RESET AMP+FILT | 65.75 to 65.82 % | 0.14 % (the meter's own) |
  | the source of 9 and 10 November | the same kit, reloaded | 67.85 to 67.95 % | 1.29 % |
  | this source | the same kit, reloaded | 67.27 to 67.29 % | 1.00 to 1.02 % |
  | the source of 9 and 10 November | no track on AMP | 67.59 % | 1.28 % |
  | this source | no track on AMP | 67.17 to 67.21 % | 0.92 to 0.94 % |

  So the module took about 1.8 points of the block and takes 0.4 to 0.6 less. The base line was read in
  the kit's state before its reload, where the earlier source read 67.58 %; it was not read again
  after. About 0.6 point of what is left is outside the hook and was not traced.

Before the unit: the old scan and the new one gave the same marks on 20 million random states of the
memory they read, and each of eight deliberate faults put into the new one was caught; 68 written cases
of the scan pass; rytm-emu, IA12 against IA08: the 112 frames of the AMP page and ENV RESET runs are the
same byte for byte, and the fade mask, the started bits and the series' words are the same in all 19,400
readings of the trig, roll, swing, stop and series-end runs (the clock a constant 1,680 units apart);
the OVR reader's kept pairs read 0x0000, 0x003e, 0x01ef, 0x182f and 0xfe00 for 0, 1, 8, 64 and 127; four
independent reviews, one of them modelling the OVR reader over every live word.

Runs that did not pass, and why:

- The scratch kit no longer held the test sound: the BD's SAMPLE page had been cleared and the project
  saved by hand, so the BD played a 50 Hz sample. The first run counted no fades in eight pre-fade
  cases; the fades were in its recordings (eight stretches 30 dB under the peak, 250 ms apart, in the
  ENV RESET edit take). The BD was set back over the link: sample 52 looped, TUN +24, level matched to
  the references' -12.4 dBFS.
- The kit's active scene held the BD's OVR at 19, and the BD's velocity modulation moved FILTER DEC:
  the OVR and FILTER sound cases failed until another scene was selected and the three depths were set
  to 0. With them the three passed, and then all 25 in one run.
- Five runs stopped at `a person is at the unit` while the link itself swept the tempo; nobody was at
  the unit. The cases not yet run were run again.
- One RAM boot fell back to the flashed image, and two came up with the link disarmed.

Not run on a unit in this version:

- A boot of this package's image from flash, and its keys, screens and sequencer (IA12 ran from RAM
  with notes and CCs only).
- A power cycle, a project save and load, a sound stored to the +Drive and loaded again.
- Pads; an external MIDI clock; a pattern change inside a fade; probability conditions.
- The cases the next section lists as read in the code only.
- OVR's curve by ear, and with another sound or unit.
- The audio load while a pattern plays: the meter was read with the sequencer stopped.

## The earlier source of this version on a unit: IL02, 9 and 10 Nov 2026

The author's Analog Rytm MKII, OS 1.74. Image IL02 (sha256 `a569c9f5…284c`): a development build of the
Modwerk base (core-ar2 0.7) that adds a USB test link, and this module alone, built from this folder's
`build.json` and `src/` as they stood at commit `2e4ea335` (fingerprint, the `sha256` of `sha256sum
build.json src/amp-write.s src/improved-amp.c src/ovr.s src/pre-fade.c src/pre-fade.s`: `54f0d4b9…b4b4`).
It was loaded to RAM over USB: the unit's flash was not written, and a power cycle ends it. IS01 (sha256 `c08c226d…ee90`) is the same base and link without the module, for the
columns marked stock.

Run hands off by the author's automated test rig, as reported in the rig's run record; the figures below
are copied from it. The link presses keys, turns knobs and reads the screen; USB MIDI sends CCs and notes
on the auto channel; the BD voice's USB audio channel (OVERBRIDGE mode) is recorded at 48 kHz. Scratch
project, kit 1, pattern A01, 120.0 BPM, the BD track playing a sample at 1043.5 Hz, unless said. 25
cases; each passed in its last run on the unit. Measures, in ms: `len20` is from the first hit's onset
to where it falls 20 dB under the take's peak; a dip is the voice falling 30 dB under the peak for 1 ms
or more inside a hit and coming back, from within 10 dB of the peak and inside 20 ms on each side: a
fade before a trig while the voice still rings.

Screens:

| Read | Shown |
| --- | --- |
| AMP ATK at 0, 1, 25, 45 | 0, 0.2ms, 5.0ms, 15.0ms |
| AMP DEC at 0, 1, 25, 55, 89, 126, 127 | 0, 0.2ms, 5.0ms, 25ms, 300ms, 39.4s, INF |
| AMP OVR at 0, 1, 64, 127 | 0, 1, 64, 127 |
| AMP HLD at 0, 1, 6, 7, 15, 42, 126, 127, 120 BPM | 0, 0.005, 0.032, 0.037, 0.080, 1.00, 124, AUTO |
| The same at 139.0 BPM (9 Nov) | 0, 0.006, 0.037, 0.043, 0.093, 1.16, 144, AUTO |
| HLD 42 at 90 BPM; at track speed 1x, 3/2x, 3/4x, 1x | 0.75; 1.00, 1.50, 0.75, 1.00 |
| FUNC + turn on HLD, from 7 | 1.00 (139 BPM: 1.16), AUTO, back to 1.00, 0 |
| FILTER ATK, DEC, REL at 25; DEC, REL at 127 | 5.0ms; 45.0s |
| SOUND SETTINGS, ENV RESET | OFF, AMP, FILTER, AMP+FILT, stopping at both ends |
| HLD 42 and ENV RESET AMP saved with the kit, changed to 10 and OFF, kit reloaded | 42 and AMP again |

Sound, one MIDI note a take, ATK 0 and DEC 55 unless set (lengths by DEC and HLD: the range over six
runs that day):

| Measure | Read |
| --- | --- |
| `len20` by DEC | 9.5 to 10.0 at 55, 102.5 at 89, 2941.0 to 2942.5 at 127 (INF, a 3 s take; 2858.0 in the run with the late stream, below) |
| ATK 45 | attack 15.5 (1.0 at ATK 0), the peak -12.43 dBFS against -12.48 |
| `len20` by HLD | 10.0 at 0, 20.0 to 20.5 at 15, 61.0 to 61.5 at 31, 134.5 at 42, 307.5 to 308.0 at 57 |
| HLD 42 | 134.5 to 135.0 for a 100 ms and for a 400 ms note and at 90 BPM, 134.5 at track speed 3/2x: a time, not steps or the note |
| HLD AUTO | 108.0 to 109.5 for a 100 ms note, 509.0 to 509.5 for a 500 ms note: the note's length |

OVR, the hit's peak against the same hit at OVR 0, in dB (-12.43 dBFS at 0 and -3.79 at 127 on both
images; on IL02 an earlier run read `len20` 134.5 to 135.0 at eleven values from 0 to 127):

| OVR | 1 | 2 | 8 | 12 | 16 | 32 | 48 | 64 | 96 | 112 | 126 | 127 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| stock (IS01) | +1.29 | +2.50 | +5.86 | +6.47 | +6.84 | | | +8.17 | | | | +8.64 |
| module (IL02) | +0.14 | | +1.25 | | +2.50 | +4.63 | +5.77 | +6.48 | +7.51 | +8.00 | +8.56 | +8.64 |

So the ends are stock's, and the module's 8 gives stock's 1, 16 stock's 2 and 64 stock's 12. Three runs
read OVR 64 as +6.37, +6.48 and +6.51.

FILTER envelope as sound, the lowpass closed and opened fully by the envelope, `len20` (DEC: a held
note, SUS 0; REL: a short note, SUS at the top):

| Value | 23 | 65 | 75 | 85 | 89 |
| --- | --- | --- | --- | --- | --- |
| stock DEC | 37.0 | 336.0 | 528.5 | 826.5 | 985.5 |
| module DEC | | 7.0 | 13.5 | 25.0 | 36.5 |
| stock REL | 85.5 | 385.0 | 580.0 | 882.5 | 1045.5 |
| module REL | | 56.0 | 61.5 | 73.5 | 85.5 |

The module's 89 is stock's 23, as the tables are built.

ENV RESET's fade. HLD 57 holds each hit into the next, so a fade shows as a dip:

| Pattern on the BD track | ENV RESET AMP | OFF |
| --- | --- | --- |
| A trig on every second step, 19 trigs | 18 dips (AMP+FILT: 18; FILTER: 0) | 0 |
| Eight MIDI notes 250 ms apart, no pattern | 0 | 0 |
| A note rings, PLAY, the trig on step 1 strikes it; stopped before step 3, and after it | 0 dips, the note longer (493.5 against 307.5); 1 dip | |
| Two trigs with a retrig lock (RATE 1/16, LEN 1/4), 5 trigs played | 15 dips | 0 |
| A retrig lock on step 1 and a note trig on step 3, which ends the series; three times round | 6 dips; first hit 557.5 | 0; 557.5 |
| The same retrig lock at 200 BPM, three times round | 9 dips, the shortest 74.5 apart | 0 |
| Note trigs on 1 and 3, a lock trig without a note on 2; three times round | 3 dips (none for the lock trig) | |
| A retrig lock on 1, a lock trig on 3 with RTRG at 1/32; three times round | 15 dips, the shortest 61.0 apart; first hit 745.0 | 0; 745.0 |
| Trigs on 1, 2, 3; then step 2 on FILL (FILL mode off); then on 2:2; three times round each | 6, 3 and 4 dips, 3 hits each | |
| Trigs on 1, 3, 5, 7, step 3 late and step 5 early by 5/384 | 3 dips a time round, 197.5 and 276.5 apart | |
| A trig on each of steps 1 to 15, swing 50 %, then 66 % | 14 dips: 124.5 to 125.5 apart, then 85.5 and 164.5 in turn | |
| A trig on every second step; five play, the track is muted by CC 94 for 1.5 s, five more play | 8 dips, 2 hits; the hit before the mute 1307.5 long, as in a take stopped there instead | 0 dips, 2 hits; 1307.5 |
| ENV RESET edited in SOUND SETTINGS while the pattern plays: OFF, AMP, OFF | 0 dips, 8 in 2 s from 0.5 s after the edit, 0 | |

Sound locks, trigs on steps 1, 3 and 5 (the first after PLAY is never faded for): the kit's sound at AMP
2 dips; step 3 locked to a pool sound at OFF 1; the kit's sound at OFF 0; step 3 locked to a pool sound
at AMP 1. In each take's first 520 ms, which end between steps 3 and 5: 1, 0, 0, 1. So a sound-locked
trig is judged by its own sound, and the kit's sound's trig after it by the kit's.

The first eleven cases, run again against their kept references: every hit's length within 1 ms and
its peak within 0.03 dB of the first run's, the dips equal.

Seen on the way, as the rig's record has it (the five takes' reading and the kit's BD lengths are
from the kept takes themselves, not from the record):

- The first note after loading an image to RAM came out near silent in some boots (about -62 dBFS
  against -12.4, no 1 kHz tone on the BD voice or on MAIN); the second and third notes were at full level
  in all of them. One case, the note about a second after the unit answered again: IL02 7 of 12
  boots, IS01 (without the module) 3 of 11. With 3 s before the first note: 0 of 7 (IL02 4, IS01 3). So
  it happens without the module, and the wait avoided it each time; its cause and a boot from flash are
  not decided. In five kept takes the quiet note's level moves at the trig and again 126 ms later, where
  HLD 42 ends: the amp envelope ran on time and the sample did not sound.
- Not every run passed. Runs failed on screen references kept at another tempo (139.0 against 135.7
  BPM), on a case's own fault (the SOUND SETTINGS row it started from), on a late audio stream (next
  line) and once on a screen read that got no reply; one was stopped by a touch of the panel, as the
  rig is meant to. Each case's last run passed.
- In two whole runs the rig's audio stream began one 85.3 ms block late: onsets read about 142 ms
  instead of 58 ms, with lengths, peaks and dips unchanged. The recorder was corrected for it.
- Kit values meet the new curves at once: the kit's BD, untouched, read `len20` 642.5 on IS01 and 9.5 to
  10 on IL02 (one boot each), as "Changes to stock flows" in the README says.

Not run on a unit with this source:

- The package's own image of the time, IA08 (this module on the plain base, no link), and a boot from flash.
- A power cycle, a project save and load, a sound stored to the +Drive and loaded again (a kit save and
  reload was run, and pool sounds stored by hand played through sound locks, above).
- Pads: a pad hit, and a pad roll let go just before its next hit (the tail is expected to be cut: README).
- An external MIDI clock: a late tick, and a retrig series' end there. Read in the code only.
- A pattern change inside a fade (read in the code in part), and probability conditions.
- A lock trig without a note shortly before a trig of the same kit, when the kit's sound and the track's
  sound differ in ENV RESET: stock loads the kit's sound again after a trig with parameter locks, and a
  lock trig still queued is not counted (`src/pre-fade.c`), so the fade can come late or not at all there.
- A mute during a running retrig roll; two events of one track due in the same block; a retrig hit
  shortly before the track's next trig; an RTRG rate outside the knob's range in a pattern's data. Read
  in the code and run as a host test of the scan's model.
- Above 187.5 BPM, a retrig tick moved a block by a queued event that fires inside the series (the
  200 BPM take has no such event).
- OVR's curve by ear, and with another sound or unit; the FILTER times against their texts (the takes
  above compare them with stock's).
- The screen lag once reported on trig + RTRG (ER05), with and without the module.
- Memory and audio load on the unit: `resources` are read from the link and the code.

## The earlier source of this version in rytm-emu: IA08, 9 Nov 2026

IA12, this source's own image, was compared with IA08 run for run (first section).

Build IA08: the plain Modwerk base and this module alone, linked on stock OS 1.74 by
`scripts/link-image.mjs`; sha256 0c5420f573e80245192fe9414f678e8d993033efbd9e636ef0edf2ee1d3625c1, ramSpare 111,136 (the base alone: 119,004). rytm-emu
2ac0f1f, headless `dtboot`:

- Boots to the main screen; CPU exceptions only TRAP #0 (vector 32), as the plain base.
- AMP page: DEC turned down reads "2.2ms" under DECAY TIME; HLD 6 reads "0.034" and HLD 42 "1.06" under HOLD TIME
  (steps at the emulator's 127.0 BPM, track speed 1x, a step 118.1 ms: 6 is 4.0 ms, 42 is 124.7 ms).
- SOUND SETTINGS, ENV RESET: LEFT and RIGHT step FILTER, AMP, OFF, AMP, FILTER, AMP+FILT, one value a press.
- OVR (CC 81 on track 1, a break after the reader at 0x40109b1e): the CV word in d0 is 0x0000, 0x003e, 0x01ef,
  0x182f and 0xfe00 for 0, 1, 8, 64 and 127 (stock: 0x0000, 0x0200, 0x1000, 0x8000, 0xfe00); d1 to d7 and a0 to a7
  are the same in all five runs.
- Pre-fade, BD on ENV RESET AMP with trigs on steps 1, 5, 9 and 13 (the scan's mask and the entry's started bit read
  every 250k instructions): both are set for voice 0 for 5 or 6 readings (6.3 to 7.5 ms) before each trig, four
  steps apart, and clear between. None before the first trig after PLAY (queued less than a fade ahead).
- Pre-fade, RTRG held with the BD pad over the same pattern: the mask is set for 5 or 6 readings before each
  retrig, one step apart, without a gap inside a fade. (An earlier build of this version gated the retrig scan on
  stock's byte at 0x8000fc13 + track; the mask then flickered within each fade. That byte only says a tick is due
  this block and the gate is gone.)
- Pre-fade, the end of a retrig series (the same pad roll from a snapshot, the series' length word at 0x42ade0e4
  set by hand to run out around one hit: 13 lengths, 338 to 352 blocks, read every 60k instructions): up to 343
  blocks the series ended before the hit's tick, the hit did not play and the mask stayed clear; from 344 the hit
  played and the fade came before it, as in the run without a length. (An earlier build of this version faded
  for the hit that never plays: the mask was set for 3 readings up to the series' end.)
- Pre-fade, BD trigs on steps 1 to 4 in the emulator's default pattern, which has swing (another track's event
  times alternate 4,644,000 and 6,156,000 clock units), read every 250k instructions with the track's slot
  states: the trig after a swung one is queued while that one still waits and sits in the track's second event
  slot, as does the first trig queued after PLAY. The mask is set for 5 readings before each of the four trigs
  of every loop. (An earlier build of this version, IA05, read the first slot only, as EN05 and ER04 did: the
  second-slot trigs fired with the mask clear, so they played as stock.)
- The AMP page run's 89 frames and the ENV RESET run's 23 are the same, byte for byte, as IA05's and IA07's,
  and the OVR words and every reading of the trig, roll, swing and series-end runs are the same as IA07's, the
  build before.
- Independent code reviews of the pre-fade and text changes, each finding confirmed in the OS 1.74 code and
  fixed in this build. First: a hit after a retrig series' length ran out was faded for, which cut the last
  hit's tail; a trig that plays a note ends the track's series, and the retrigs after it were still predicted;
  HLD's number in steps was rounded twice. Second: only the first of a track's three event slots was read
  (above); a queued event takes its track's turn in the block it fires in, so a retrig tick due then is stepped
  a block later, which the series' end now allows for; on external MIDI clock a series' last hit within a block
  of its end can be judged wrong (README). Third: stock
  fires one queued event a track a block, the lowest due slot first, and the scan now counts blocks the same
  way instead of clock time; a lock trig without a note whose RTRG is on rewrites a running series' rate,
  now followed; a pattern change clears queued trigs (README). Fourth: a trig of the kit the track's sound
  came from loads no sound in stock, so it is judged by the track's sound as it stands; the RTRG rate is a
  signed byte shifted by its low six bits, counted the same way; a retrig hit shortly before a trig is cut
  short (README); a series further behind than its slots can hold it up plays as stock. Fifth, of the
  fourth's fixes: they match the OS code and no defect was found; a trig with parameter locks makes stock
  load the kit's sound again on the next trig, which a lock trig still queued does not yet tell the scan
  (above, not tested; `src/pre-fade.c`); comments corrected, the image unchanged.
- A host build of `src/pre-fade.c` with the OS's memory as an array: 54 cases of the scan's model pass (slots,
  two events in one block, lock trigs and rates, the series' end, sound locks, the kit's sound, held and muted
  tracks).

IA08 itself has not run on a unit; the unit runs are above.

## Unit, EN05 (envelopes on the amp record hook), 9 Nov 2026

EN05 `.syx` `d02af414…a2d8`: the Modwerk base b02d611f with the envelope rewriter (3b68c7a80, order 50)
and the pre-fade (74f91057, order 20) as two modules on `ev_amp_record`, the pairing this module now
carries in one. Rig over USB MIDI, Overbridge channels recorded at 48 kHz.

| AMP DEC (looped sine at ~1042 Hz) | design t60 | measured |
|---|---|---|
| 3 / 5 / 8 | 0.6 / 1.0 / 1.6 ms | 1.25 / 1.25 / 2.25 ms (the VCA's slew floors the shortest) |
| 12 / 15 / 20 / 25 | 2.4 / 3.0 / 4.0 / 5.0 ms | 2.75 / 3.0 / 4.0 / 5.25 ms |
| 35 / 45 / 65 | 10 / 15 / 50 ms | 10.5 / 15.0 / 50.25 ms |

With the tone at 264 Hz the short decays read four to seven times long: the method needs a tone near
1 kHz or higher below DEC 45.

| AMP HLD (an analog BD sound, DEC 25) | design | measured decay start, minus HLD 0 |
|---|---|---|
| 5 / 10 / 15 / 21 / 31 / 42 | 3.33 / 6.67 / 10.0 / 18.0 / 51.3 / 124.7 ms | 2.29 / 6.08 / 9.46 / 17.5 / 50.54 / 124.04 ms |
| 57 / 70 / 85 | 298 / 627 / 1481 ms | 297.4 / 626.8 / 1480.5 ms |

First takes of the HLD sweep hit USB capture gaps (runs of digital silence) and were repeated. The
pre-fade's EN05 results are under [EN05](#en05-on-the-bases-amp-record-hook-2026-11-09).

## Unit, EV15 / ED02 (DEC, REL and HLD curves), 6 Nov 2026

Build ED02 (unit pass): RC31's set and no-send base b530a147 with Improved Envelopes (head de6be7d02:
idle skip fcdf99a0, the tables from `tools/dec_table.py`, HLD texts in whole ms below 2 s). sha256 6060d48f640ae90ed2306a0cbbfff7dca8b9a275e6636e3fa70fb830fba55f81,
lock RC31's NS01 (unchanged), ramSpare 15,708. Independent review of ED01: no bugs; its HLD text finding
(79/80 and 81/82 read alike) is fixed in ED02. rytm-emu 2ac0f1f boots it ("cpu exceptions: 32:..."
only) and the five `ptr` sites hold the tables' addresses.

On the unit (track 1 as it is, the looped sine; MIDI CC 78-80 from the rig, takes recorded from MAIN OUT
over USB; envelope read at 0.083 ms steps, -3 dB to -23 dB slope, t60 = 60 dB x ms per dB):

| AMP DEC | design t60 | measured |
|---|---|---|
| 1 / 2 / 3 / 5 / 8 | 0.2 / 0.4 / 0.6 / 1.0 / 1.6 ms | 1.0 / 1.0 / 1.25 / 1.5 / 1.75 ms (the VCA's slew floors the shortest) |
| 12 / 15 / 20 | 2.4 / 3.0 / 4.0 ms | 2.5 / 3.25 / 4.25 ms |
| 25 / 30 / 35 / 45 / 55 | 5 / 7.5 / 10 / 15 / 25 ms | 5.0 / 7.5 / 10.0 / 15.0 / 25.0 ms |
| 65 / 75 / 85 / 89 | 50 / 100 / 200 / 300 ms | 50.3 / 100.8 / 201.3 / 301.5 ms |
| 95 / 100 / 105 / 110 | 0.66 / 1.28 / 2.47 / 4.78 s | 0.665 / 1.284 / 2.476 / 4.763 s |
| 113 / 115 / 117 / 120 | 7.10 / 9.25 / 12.04 / 17.88 s | 7.04 / 9.19 / 12.00 / 17.69 s |

From 5 ms up the AMP decay is within 0.7 % of the text; below 5 ms the VCA slew (~0.8 ms) sets the floor,
so DEC 1..8 differ by less than a millisecond.

| AMP HLD (ATK 0, DEC 25) | design | measured decay start, minus HLD 0 (3.3 ms) |
|---|---|---|
| 1 / 2 / 3 / 5 / 8 / 10 / 15 | 0.67 / 1.33 / 2.0 / 3.33 / 5.33 / 6.67 / 10.0 ms | 0.58 / 1.33 / 1.92 / 3.25 / 5.25 / 6.58 / 9.92 ms |
| 21 / 31 / 42 / 46 / 57 | 18.0 / 51.3 / 124.7 / 151.3 / 298 ms | 17.9 / 51.25 / 124.6 / 151.2 / 297.9 ms |
| 70 / 85 / 90 / 100 | 627 / 1481 / 1972 / 3497 ms | 627.3 / 1481.2 / 1972.0 / 3496.7 ms |
| 110 / 126 | 6.20 / 15.5 s | 6.20 / 15.50 s |

FILTER DEC and REL (self-oscillating tone, FRQ 86, ENV +6, level through the map of a linear ATK 64,
log-linear fit from 80 % to 10 %, two takes each): time constant against the text's t60 / ln 1000.

| k | DEC | REL |
|---|---|---|
| 45 / 55 / 65 (15 / 25 / 50 ms) | 1.017 / 1.016 / 1.015 | not measurable (too short to track) |
| 75 / 89 / 100 (100 ms / 300 ms / 1.28 s) | 1.014 / 1.015 / 1.012 | 1.015 / 1.015 / 1.015 |

DEC 30 (7.5 ms) was too short to track. The 1.5 % is the method's, as on EV14.

Some takes of the HLD sweep came back with a one-off USB capture gap (a stretch of digital silence);
those were repeated and the clean take is the one above.

On the unit's screen (ED02, the author): AMP HLD 90 reads 1972ms and fits the field.

Not tested: FILTER DEC/REL below 15 ms and AMP DEC below 5 ms to better than the VCA's slew, the other knob texts on the unit's screen (host-checked: all 128 values of each knob distinct, at most 6 characters), FUNC jump to HLD 42, saving and reloading.

## Idle CPU, LR03 / LP01 (6 November 2026)

The amp writer called `envelopes_voice` for every voice every block. Now (8028baf2) a voice skips the C call when its rate and level words equal the last
ones it took and that call left the level follower as it was. The follower is a pure function of its
state and the record outside the attack words, so the skipped call would have changed nothing. Stock
(read in amp_env_commands) sends rate 0 / level 0 to an idle voice every block, and the same one-pole
record in the decay state, which a voice stays in until its next trig.

- Measured on the author's MKII with the private lag-telemetry base, RC31's set, scratch project,
  sequencer stopped, no USB audio, 50 one-second readings: LR01 (RC31) 70.84 % of the audio block,
  LR03 (RC31 with this source) 70.37 %. Pad mash (LR02, with two other idle changes): 81.7 % against
  82.7 %, ~10 % fewer presses.
- Independent code review: no findings (registers, ColdFire encodings, skip equivalence).
- rytm-emu: LP01 boots, TRAP #0 only. Rig re-run on the unit: pending.

## Unit, EV14, 6 Nov 2026

Build EV14: EV13's set with Improved Envelopes at 4efb6fbe (FILTER ATK table for the filter's 1.00x
speed, FILTER text unscaled; 18a15a2e adds only docs); sha256
61163e6089ca427505e2c25fcd3401e13dd828a23094cd3d5be856bf5d83cc9f, lock NS01, ramSpare 17,788.
Flashed by the author. FILTER ATK by the ~1.3 kHz method of the EV13 section (FRQ 86, ENV +6, ends
extrapolated, four takes each; mean / spread):

| FILTER ATK | Target | Measured | Ratio |
|---|---|---|---|
| 10 / 15 / 20 / 25 | 2 / 3 / 4 / 5 ms | 1.88 / 3.01 / 3.83 / 4.87 ms (spread 0.04-0.21) | 0.94 / 1.00 / 0.96 / 0.97 |
| 30 / 35 / 40 / 45 | 7.5 / 10 / 12.5 / 15 ms | 7.50 / 9.99 / 12.50 / 15.01 ms (spread <= 0.008) | 1.000 |
| 50 / 55 / 64 / 72 / 80 | 23.8 / 37.9 / 87.2 / 183 / 384 ms | 23.86 / 37.96 / 87.40 / 183.46 / 385.03 ms | 1.001-1.003 |

Below 3 ms one tone cycle (~0.5 ms) is a large part of the ramp, so 2 ms and shorter are within the
method's error. Everything else of EV13 carries over (AMP code unchanged).

## Unit, EV13, 6 Nov 2026

Build EV13: EV09's set and base (no-send b530a147, lock NS01) with Improved Envelopes at a6df46ff
(FILTER ATK table, rounded knob times); sha256
6c7598110742557956310a49906aa44d20978273f31d66a394eb8fa4de9c3cbb, ramSpare 17,708. Flashed by the
author; scratch project, track 1 a looped sine. MAIN OUT over USB audio, settings by USB MIDI CC.

EV13 and EV14 also carried an earlier ENV RESET AMP pre-fade; the pre-fade's own runs are under
[ENV RESET AMP pre-fade](#env-reset-amp-pre-fade).

**FILTER ATK on the new table** (method as EV09 below: LP2, RES 127, FRQ 40, LEV 0, ENV +24, AMP ATK 0
/ HLD AUTO / DEC INF, FILTER SUS 127 / DEC 0, single MIDI notes; rise start to top, by zero crossings).
Target = the curve; this build's table carried the 0.984 speed (superseded below).

| ATK | Target | Measured | Resolution (two periods) |
|---|---|---|---|
| 64 / 72 / 80 / 96 | 87.2 / 183 / 384 / 1691 ms | 88.7 / 183.7 / 381.9 / 1710 ms | 4-7 ms |
| 45 / 55 | 15 / 37.9 ms | 16.1 / 42.3 ms | 4-5 ms |
| 1 / 5 / 10 / 25 / 35 | 0.2 / 1 / 2 / 5 / 10 ms | 1.6 / 1.9 / 1.5 / 11.3 / 11.5 ms | 1.5-5 ms |

The long end matches within 2 %. Below 15 ms the filter tone is too low for this method to time the
ramp (a few cycles across it), so short FILTER ATK times were not measured this way (see the ~1.3 kHz runs below). A run at FRQ 70 put the top
of the sweep past the tracker's 12 kHz range and was discarded.

**Filter envelope re-measured at ~1.3 kHz** (same EV13 unit, same day). The low tone above (139 Hz,
7 ms a cycle) blurs short segments, and timing the rise between thresholds cut its ends off. Here:
FRQ 86, ENV +6 (a 12-semitone sweep from ~1.3 kHz), each segment's ends extrapolated from line fits
over 10-30 % and 70-90 % of the sweep, four takes per attack value, two per decay/release value
(medians; three single takes where a fit failed are left out).

| FILTER ATK | Target (curve) | Median measured | Ratio |
|---|---|---|---|
| 15 / 20 / 25 | 3 / 4 / 5 ms | 2.96 / 3.90 / 4.94 ms | 0.99 / 0.97 / 0.99 |
| 30 / 35 / 40 / 45 | 7.5 / 10 / 12.5 / 15 ms | 7.61 / 10.15 / 12.71 / 15.25 ms | 1.015-1.017 |
| 50 / 55 / 64 / 72 / 80 | 23.8 / 37.9 / 87.2 / 183 / 384 ms | 24.26 / 38.57 / 88.82 / 186.42 / 391.19 ms | 1.017-1.019 (spread <= 0.06 ms) |
| 5 / 10 | 1 / 2 ms | 0.82 / 1.66 ms | below the method's ~0.5 ms cycle |

The table then carried 0.984, so the filter ran at 0.984 x 1.018 = 1.00x the OS model.

| FILTER (time constant) | 24 | 40 | 56 | 72 | 88 |
|---|---|---|---|---|---|
| DEC, model ms | 47.2 | 120.7 | 268.5 | 566.0 | 1164.4 |
| DEC, measured / model | 1.013 | 1.011 | 1.008* | 1.002 | 0.987 |
| REL, measured / model | 1.014 | 1.016* | 1.015* | 1.013 | 1.014 |

(* one of two takes; the other's fit failed.) Level read back through a linear attack's pitch map,
log-linear fit between 80 % and 10 %. So the filter envelope runs at the model's speed: 4efb6fbe
builds the FILTER ATK table for 1.0 and shows FILTER times unscaled (EV14). EV14's table is not yet
played on the unit.

Not tested on the unit in EV13: knob texts (rytm-emu: FILTER ATK reads 1.0ms, 4.2ms, 11.0ms, 16.5ms,
2.2s on the curve), FUNC jumps, choke, saving and reloading, CPU cost.

## Unit, EV09, 6 Nov 2026

Build EV09: RC30's set with envelopes in place of env-reset-amp, on the private no-send base b530a147,
lock NS01; sha256 6cccc5e5c91bd24e89c1220ecddef3c569386aed9b44e9f3d79c590999c3f908 (source b6727c48;
the display-name commit 0764febb is in it). Flashed by the author; track 1 as the author set it (a
looped ~1 kHz sine), only AMP ATK/HLD/DEC sent over USB MIDI (CC 78/79/80), MAIN OUT over USB audio.

| Check | Target | Measured |
|---|---|---|
| ATK peak 10 / 25 / 35 / 45 / 55 / 64 / 72 / 80 | 2 / 5 / 10 / 15 / 37.9 / 87.2 / 183 / 384 ms | 2.5 / 5.0 / 10.25 / 15.5 / 38.25 / 87.5 / 183.5 / 383.75 ms |
| ATK 0 / 1 / 5 (0 / 0.2 / 1 ms) | | 0.75 / 1.5 / 1.25 ms (the VCA's own slew) |
| Decay start HLD 0 / 1 / 7 / 15 / 31 / 47 | 0 / 15.6 / 62.5 / 125 / 250 / 500 ms | 2.5 / 17.5 / 64.2 / 126.8 / 251.5 / 501.5 ms |
| AUTO, note 100 / 300 ms | 100 / 300 ms | 102.5 / 301.5 ms |
| Never cut, ATK 87 ms: HLD 0 / 2 / 7 (62.5 ms) | peak at 87 ms | 87.5 / 87.5 / 87.5-87.8 ms (HLD 7 re-run 3x: one sweep take had a late USB note) |
| Second MIDI note on a decaying voice (ATK 64/72, DEC 100/110) | attack continues from the current level to the first peak | -14.27 vs -14.28 dB, all three; the second peak came 23 / 24.5 / 52 ms after the note, from 0.9 / 1.2 / 2.0 dB below the peak |
| AMP DEC slope, DEC 6..126 | 0.918 x model (text) | 0.90-0.925 x model (DEC 108/114 captures failed) |

Decay start = the 3 dB point minus 3 x the measured dB slope. The VCA ran attacks at 0.957x and decays
at 0.918x the OS timing model on EV06; EV07 on builds the ATK table and the AMP ATK/DEC text for it.

### Filter envelope timing (EV09, same day)

Track 1's filter self-oscillating (LP2, RES 127, FRQ 40, sample LEV 0, ENV depth +24, AMP ATK 0 / HLD
AUTO / DEC INF), its pitch tracked by zero crossings: the envelope's level was read back through the
pitch-to-level map of a linear attack (FILTER ATK 48), so the cutoff curve does not bias the fit.

| Segment | Values | Measured / model |
|---|---|---|
| Attack (rise start to top) | ATK 16 / 32 / 48 / 56 / 64 / 72 / 80 | 0.956 / 0.979 / 0.983 / 0.984 / 0.984 / 0.985 / 0.986 |
| Decay (time constant, SUS 0) | DEC 24 / 40 / 56 / 72 / 88 | 0.905 / 0.902 / 0.895 / 0.887 / 0.873 |
| Release (time constant, SUS 127) | REL 24 / 40 / 56 / 72 / 88 | 0.906 / 0.904 / 0.902 / 0.902 / 0.901 |

FILTER ATK text scaled by 0.984, DEC and REL by 0.90 (EV10..EV13). Superseded: the ~1.3 kHz runs in
the EV13 section show both were this method's bias; from 4efb6fbe the filter has no factor.

These runs used stock's FILTER ATK table (118 ms..3.7 s attacks). The new FILTER ATK table
(`envelopes_flt_atk`, site 0x4010d2aa, EV11 on) is checked in rytm-emu only (knob text); its times on
the unit, and the filter's speed below 118 ms, were not tested then (now measured: EV13 section).

## Unit (Analog Rytm MKII, OS 1.74), 6 Nov 2026

Build EV04: RC30's set with Envelopes in place of Env Reset Amp, base 8b0cafbc, sha256
374157b56041b15bff1d9795371cc60c6a7f0388c7075378e1365287a549d393 (source 818f7b08). Flashed by the
author; scratch project.

Automated: track 1 (BD) on an analog BD sound with its DEC 127, filter open, no FX, AMP DEC 40, played over
USB MIDI (channel 1, note 0, velocity 100), MAIN OUT recorded over USB audio; script envtest.py (private
rig, not in the repo). The sound's own body falls about 3 dB over the first 150 ms and it has an onset
click, so hold and AUTO are judged against the HLD 47 take (held to 500 ms), not by an absolute peak.

| Check | Result |
|---|---|
| HLD 0, ATK 0 | falls from the hit (below the held take by 20 ms) |
| HLD 1 / 7 / 15 / 31 (15.6 / 62.5 / 125 / 250 ms) | leaves the held take after about 20 / 80 / 150 / 300 ms (sample points 10-50 ms apart) |
| AUTO, note 100 ms / 300 ms | leaves the held take right after note-off (125 / 400 ms points) |
| AUTO, ATK 64, note 50 ms | decays from the note-off, mid-attack (AUTO is outside the never-cut rule) |
| Never cut: ATK 64 (87 ms) with HLD 0, 2 (24 ms), 7 (62.5 ms) | identical takes; peak 87 ms, decay from 85 ms |
| ATK peak: 55 / 64 / 72 / 80 (37.9 / 87.2 / 183 / 384 ms) | 36.8 / 87.3 / 171.5 / 348 ms (long ones peak early on the sound's falling body) |
| ATK rise 10-90 %: 0 / 1 / 5 / 10 / 25 (0 / 0.2 / 1 / 2 / 5 ms) | 1.0 / 1.0 / 1.25 / 1.75 / 3.75 ms (hardware slew ~0.8 ms floors the shortest) |
| ATK 64 rise 10-90 % | 64.8 ms = 0.74 of the 87.2 ms ramp, as earlier probe measurements |

Not tested on the unit: knob texts and the AMP picture (rytm-emu only), FUNC jumps, filter
DEC/REL times, retrigs, choke, saving and reloading, CPU cost.

## ENV RESET AMP pre-fade

The pre-fade was built and tested as version 1.1.0 of a private copy of Env Reset Amp before it moved
here; `src/pre-fade.s` and `src/pre-fade.c` are that code, with the sound-lock lookup added after EN05.
ER02 to ER05 are private test builds in a 14-module set with the Modwerk base, OS 1.74, module at -O2.

### Before the build: how the Rytm schedules a trig (rytm-emu `2ac0f1f`)

- The sequencer queues each trig in the track's first event slot (`0x42ac5fb0` + 224 x track, 1) about 60 ticks
  ahead and clears it when it fires. With every trig at 50 %, exactly the queued trigs fired (5 of 9); without a
  condition all 9 were queued and fired. A muted track's trig stays queued and does not fire, so the module reads
  the mute masks itself.
- Retrigs run on a per-track counter stock steps once a tick (`0x4012089a`): RT_COUNT `0x42adf5d0`, the firing
  table `0x402909b8` and the deadline `0x8000fdec`; the scan counts the same way.

### ER02: fade, then the drop at the trig (2026-11-05)

ER02 combined `.syx` `eb51f80c3ebdd0ba5aae74b3ac852da6601c9f0f99b02cd8a70dac65b2b355b5`. In rytm-emu (BD at ATK 16,
ENV RESET AMP, trigs on 1, 5, 9, 13) each sequenced trig was preceded by five blocks of the fade record, then
Env Reset Amp 1.0's drop to silence and the attack; with BD muted, no fade and no drop.

On the unit, outputs recorded in Ableton Live (48 kHz, 24-bit):
- A sustained synth sound retrigged every ~0.5 s: with ENV RESET FILTER the waveform steps from +0.017 to -0.025
  in one sample at each trig (the oscillator's phase reset), peak above 3 kHz 0.011; with AMP+FILT it falls over
  ~4 ms before the trig and the new hit rises from there, peak above 3 kHz 0.0018.
- RS and CP sharing voice 7, alternated every 0.5 s, peak above 3 kHz at each transition:

  | ENV RESET | CP over CP | RS cuts CP | CP cuts RS |
  | --- | --- | --- | --- |
  | both FILTER | 0.0061 | 0.0064 | 0.0020 |
  | RS AMP+FILT, CP FILTER | 0.0060 | 0.0013 | 0.0022 |
  | RS FILTER, CP AMP+FILT | 0.0010 | 0.0063 | below 0.0008 |
  | both AMP+FILT | about 0.001 at every transition | | |

  The incoming trig's setting decides. The fade (mode B resent every block) was only about -8 dB down when the trig
  fired; ER02's drop did the rest.
- Pad hits tapped by hand: 0.0027 to 0.0128 above 3 kHz, the largest clicks in any take (the drop).

### ER03: the drop removed (2026-11-05)

ER03 combined `.syx` `1d2cb24d6bdcc2e667a7dac92135949d6382ed5e6c7caa934530cc3052892162`: no drop at the trig, retrig
series predicted. On the unit (AMP+FILT, sequenced, RTRG pad roll, sequenced retrig, pad taps) no trig restarted
from silence: the shallow fade alone was left. Not a pass.

### ER04: the fade sent as stock sends its attack (2026-11-05)

ER04 combined `.syx` `132bc5dc90e5285feb2f447e88401f4a08602f178fee7562d8dae87c1acc2ede`: the ramp (mode B) once, then
mode 3 with the same target and rate every block until the trig; window 10 blocks (6.7 ms). On the unit, an analog
BD sound sustained at about 30 Hz, AMP+FILT:
- Sequenced trigs: the level falls to the voice's floor (about 0.018) over ~3 ms and stays there 1 to 3 ms before
  the hit; peak above 3 kHz 0.0003, below the recording's click threshold. Patterns of 8 and 16 steps, trigs on
  several steps: every trig faded.
- One unexplained miss: on one older 8-step pattern the loop's first step did not fade (stock phase-reset step,
  0.0085 above 3 kHz). A freshly made pattern faded on every step, step 1 included, and the miss did not come back.
  Not reproduced on EN05: micro timing (step 1 half a step early, 161 of 161 hits faded), an 8-step loop (140 of
  140 and 141 of 141), 2 min on the internal clock.
- RTRG on the same sound (12 s) and a sequenced trig with RTRG (3.7 s): no event above 0.0008 above 3 kHz (stock
  restarts measure 0.006 to 0.013); each hit down to silence before the next.
- Hand-played hits over a sequenced retrig: they break into the roll as stock does; largest content above 3 kHz
  0.0002.

### ER05: retrig prediction bounded (2026-11-05)

ER05 combined `.syx` `433d576306ee9b20d02993a4d2d0903f9ca63ff1906cbe50fedea3ecdcc4f1ec`. From a code review of ER04:
the prediction gives up on a deadline already past, so it walks at most about twice the fade in ticks, and a series
whose next hit follows sooner than twice the fade gets half its spacing to fade in.

On the unit (Nathaniel Pavel, recordings 0040, 0041, 0043, the analog BD sound on AMP+FILT):
- A fast RTRG roll (17 s, hits every ~10 ms): every hit sounds (about 7 ms of each), falls to the floor for 2 to
  3 ms and restarts; no step at the restarts. Content above 3 kHz up to 0.0035 is each hit's own onset, the same on
  every hit.
- An RTRG roll at 1/16 and sequenced trigs: each hit dips to the floor first; largest content above 3 kHz 0.0004
  and 0.0005.
- Reported by the tester: the screen felt a little laggy while holding a trig and pressing RTRG. Not yet compared
  with the same gesture without the module.

### EN05: on the base's amp record hook (2026-11-09)

EN05 `.syx` `d02af414…a2d8` (see the EN05 section above). On the unit (Nathaniel Pavel's setup, test run driven
over USB MIDI by the developer's rig, all 12 Overbridge channels recorded at 48 kHz). BD (an analog BD, about
261 Hz at -35 dBFS, AMP DEC 100, HLD 0) on AMP+FILT and SD on FILTER, trigs on steps 1, 5, 9 and 13, step 13 with
a 1/16 RTRG:
- Internal clock, 2 min at about 141 BPM: every one of the 493 BD hits, sequenced steps and retrigs, fell to digital
  silence before its trig. The voice goes to zero within about 0.5 ms, about 7 ms before the trig (the ramp has a
  fixed rate, so a quiet voice gets there sooner than ER04's ~3 ms), and the trig starts from silence on time.
- External MIDI clock at 120 BPM, 20 s each: AMP+FILT 67 of 68 hits faded (32 to 67 dB down); BD set to OFF, none of
  71 (about 4 dB, as stock); SD on FILTER about 4 dB throughout.
- External clock with one tick held back on purpose: when the tick before a trig's own tick arrives d ms late, that
  trig fires d ms early against the clock's estimate and its fade is d ms shorter: 2 ms late left about 4 ms of
  silence, 4 ms a partial fade, 6, 8 and 10 ms none. A late tick on the trig's own step only lengthens the silence.
  The one miss above was a 12 ms stall of the rig's own clock.
- MIDI notes on BD (the pad path): as stock, about 4 dB dip.
- 3 min of sequencer with 1,888 BD MIDI notes and AMP HLD/DEC sweeps over 2 min of it: no dropout, SD steady at 12
  hits per 8 s, the unit answered notes afterwards and the fade still held (109 hits, median 41 dB down).

## rytm-emu (2ac0f1f), EV02-EV04

- Boots to the main screen; CPU exceptions only TRAP #0, as RC30.
- HLD text: 24ms (2), 31ms (3), 125ms (15), 500ms (47), 10.5s (116), 13s (120), AUTO (127).
- AMP DEC text: 63ms (7), 3.3s (68), 39.5s (124). (EV02 showed 0 / 1667s: fixed in EV03.)
- ATK text: 6.5ms (28), 38ms (55).
- FUNC + turn on HLD: 0 -> 15 -> 127 and back (stock's debounce paces it).
- AMP picture: HLD 0 attack straight into decay, AUTO with the note at 127.
- State traces (voice 0): HLD 0 + ATK 0 -> decay one block after the trig; HLD 0/2 + ATK 38 ms ->
  decay at 57 blocks (38 ms); HLD 15 -> 3024 ticks (125 ms); AUTO -> state 1 (gate); HLD turned to
  AUTO during a timed hold -> state 1.

## Review

Independent code review (two rounds): findings fixed in 5437e197 (MAC-mode -60 dB times, follower
start at silence, AUTO turned mid-hold, slow-rate floor); second round found no new bugs.
