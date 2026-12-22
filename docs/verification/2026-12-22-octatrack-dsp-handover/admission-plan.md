**Octatrack admission: final plan**

Basis: the "musician" rules on "smallest"'s tested code, plus "safety"'s Part-aware brake. Nothing here has run on a unit. Unchanged: line 110 %, brake and ceiling 122 %, late-entry wait, 45 % Part budget, 4-point margin. All CPU figures are the longest frame. Stock alone: L light 35.9, M medium 79.4 (six tracks), B busy 98.7, B+ busy with delays, LFOs and locks 112.8.

**A. Build tonight (0.8.11)**
Files are in `sdk/machines/octatrack/elekloader/` unless named.

1. **DSP-only effects cost 0 CPU.** `scripts/module-cpu-price.mjs` generateFrameCosts: a package with sites 0 and features 0 gets first/each/rest 0. That is Echo Hall, Glitchbox, Resonator, FET76, Shatter, Air Chorus, LOFI2, Mackity, E-Verb, Ring SC, Shred, Transient and Loopbox's rest. Ringbank keeps 4.8/1.5 until B2. Why safe on B: they carry no ColdFire hook, and Fuzzbox, VOID, Grainbox and VCA160, built the same way, read 0. Test: these are 0; BBD, Euclid, Scat, SYNTIZ and Amiga keep theirs. It reaches older bases at their next sync.
2. **Tape Echo's price follows its version.** `octatrack-link.ts:721` passes installed versions to `frameCostTable` (`set-package.ts`): 0.2.0 gets 0.9/0.2, a kept 0.1.9 gets 11.5/4.1. Main already sends the cheap row to both, so do this first. Test: both, including a switched-off 0.1.9.
3. **Measured stock.** `status.c` cpu_note_played, note_stock, measured_stock, stock_reserve. Readings restart when the pattern, Part or silenced tracks change. The highest holds 64 readings (32 s). Nothing is cached until 8 readings pass without a dropped render. A rise counts at the next reading, and a figure above the ladder wins. The cache clears on a project load or new cost table, not on every sync. Picks use it; the brake keeps the ladder for a returning pattern until B1. Test: Part change, mute change, 105.6 then 80, a window with drops, 112.8 against the ladder's 109.
4. **Never silence for nothing.** hush_pick: silencing a machine must save more than 20 (2 %). Ship only with 3. Test: FM Synth plays on, SYNTIZ at 128.9 is silenced.
5. **The brake reads the queued pattern's own Part and bank.** A new brake-only query beside `machine_registry.c:272`, addresses as in `build_core.py:510-531` (Part byte at pattern + 0x8e57). Picks must not use it. Without it two Amigas can start a busy step at 126.8; silenced in time it is 108.1. No prototype exists, so leave it out if its test is not green. Test: two Parts, two banks.
6. **A lighter effect always replaces a heavier one.** `status.c` modwerk_status_pick_busy: `if (add <= NEAR_FREE || (!machine && add <= gone)) return 0;`. Not machines: UNGEMACH to CX OSC would really go from 103.3 to 116.4 on B. Test: both directions at 115 %.
7. **Install gate.** `dsp.c:379` and `:490`: refuse above MODWERK_DSP_ALLOWANCE (3,120), not 726. Picks are still judged by the core's ledger. Test: `test_dsp.c:296-299`.
8. **Gauges and boxes**, below.

Size: the prototype adds 522 bytes; I estimate 1 to 1.3 KB for all, of 5,956 recorded free. Check the linked build.

**B. Needs a unit run first**

- **B1. Returning patterns.** Read 0x80000008 while muting and soloing. Then two Amigas through L, M, B, M: by hand, across Parts and banks, by arranger, with a fill, muted then unmuted. Then the brake may use the cache. Pass: no silence on the second M (107.5), silence from B's first frame, 0 stalls, 0 new skipped frames. Fail: any return above 122; keep the ladder.
- **B2. Busy stock and zero prices.** Stock B+ alone. Then Glitchbox x4, Ringbank x3, Tape Echo x3, Midiverb x6, each between two NONE readings. Pass: within 2 points of NONE, 0 drops. A failing effect gets its reading as price. The eight-track ladder becomes the reading less 8, never below 101 (112.8 gives 104.8), in this base only, never in the shared table.
- **B3. Silent cost** of Analog BD and CX OSC, and FM Synth's again, into `frame-costs-base.json` `paused`. Three Analog BDs reach 137.0 on B and 151.1 on B+, and nothing can silence them today. At 5 % each, B falls to 113.7. Pass: L to B silences them, under 122.
- **B4. Fourth reverb a core.** `controller_policy.c`: a row for Mini Verb 0.3.1 (15,870 words, released hash) with head_safe 1 for that hash only. Pass: 4 + 4 place; T3 and T7 exactly silent for 10 s on silent input; uploads and Part changes on B with Sidechain on and off; DSP at most 85 %; 0 stalls. Fail: one non-zero sample.
- **B5. DSP truth.** All slots NONE; FILTER at its dearest; Analog BD with one and three voices. Expect own work 709 (T1-4) and 850 (T5-8), FILTER at most 366, Analog BD under 319 a voice. Stop if T5-8 exceeds 871: eight DJ EQs (3,208) would no longer fit.

**C. Later**

1. **One DSP change, all together**, after B5: allowance 4,079 (90 %) less own work, about 3,370 for T1-4 and 3,229 for T5-8; the stock and module prices below, latched at install. Today a ledger can pass sets that really use 94.6 % (four Fuzzbox beside four FILTERs on T1-4). It costs some places, so the owner decides.
2. New curves for Amiga, Analog BD, SYNTIZ, FM and CX OSC.
3. Find why the first trig costs about 25 points. This is the best hope for real room on busy patterns.
4. Silence one track at a time; ignore trigs past the pattern's length; log DSP refusals; block 2 for each proven reverb; a dry bypass for Euclid.

**Before and after**

Places on T1-4 / T5-8: FILTER on every FX1, the module on FX2, pattern played for 5 s. "n all" is the CPU limit for the whole unit.

| Module | L | M now > A | B now > A | B+ now > A | After B4, C1 |
|---|---|---|---|---|---|
| Mini Verb 0.3.1 (PR #3173, open) | 3/3 | 3/3 | 3/3 | 3/3 | 4/4 |
| Glitchbox | 3/3 | 5 all > 3/3 | 1 all > 3/3 | 0 > 3/3 | 3/3 |
| Echo Hall | 3/3 | 3/3 | 2 all > 3/3 | 0 > 3/3 | 3/3 |
| Shatter | 4/4 | 4/4 | 2 all > 4/4 | 0 > 4/4 | 3/3, re-read |
| Tape Echo 0.2.0 | 3/2 | 4 all > 3/2 | 0 > 3/2 | 0 > 3/2 | 3/3 |
| Resonator | 4/4 | 4/4 | 4/4 | 0 > 4/4 | 4/4 |
| FET76 | 4/3 | 4/3 | 4/3 | 0 > 4/3 | 3/3 |
| Ringbank | 3/2 | 3/2 | 3/2 | 0 > 3/2 after B2 | 2/2 |
| Euclid | 4/4 | 4/4 | 4/4 | 0 > 0 | 4/4 |

Same on every pattern, before and after A (then after C1): E-Verb 3/2 (2/2); BBD, VOID 3/2 (3/3); TapeHead 4/3 (4/4); Air Chorus 2/2 (2/2); LOFI2 3/3 (2/2); Fuzzbox 4/3 (3/3); Midiverb, Loopbox 3/3 (3/3). A pattern not yet played is judged by the ladder, which on B refuses every effect above 2 % today; after A the DSP-only ones pass there too.

Machines, whole unit, unchanged by A (L / M unplayed / M played / B and B+): Analog BD 3/0/1/0; Amiga 2/0/1/0; SYNTIZ 3/0/2/0; FM Synth 2/0/2/0; Grain 1/1/1/0; UNGEMACH 1/0/1/0; CX OSC at least 1/0/1/0. **No ColdFire machine fits eight busy sample tracks. This plan does not change that.**

Going from light to busy with modules placed: DSP-only effects should add nothing. Two Amigas: 107.5 on M; 126.8 on B, silenced to 108.1. One SYNTIZ at 128.9: never silenced today, within about 2 s after A. Three Analog BDs: open until B3. Eight Euclids: 114.3 on B and 128.4 on B+ by table; nothing can silence them.

**Wrong prices**

CPU, first/each:
- A1's effects: 0. Tape Echo 0.2.0: 0.9/0.2. Ringbank: B2.
- Amiga 26.6/4 should be about 18/8.6; Analog BD 24.4/8.2 about 18/12.3; SYNTIZ 18.6/5.5 about 14/8.4. Re-read, and change both numbers together.
- FM Synth's `each` 0 was read at the guard's limit (0.1.6 read 4.2).
- Grain's Part price 35 is a worst render; the mean is about 17.
- Run needed: CX OSC, POLY8, UNGEMACH, Sidechain, Midiverb, USB Audio by width.

DSP, charged > measured (steady sweep, empty pattern, so signal-dependent effects may read low):
E-Verb 669>652, Mini Verb 0.3.1 380>367, TapeHead 517>418, Air Chorus 692>566, LOFI2 637>674, Ring SC 142>175, Tape Echo 725>563, Euclid 251>234, BBD 700>552, Vibrato 249>241, Ringbank 700>636, Resonator 448>363, Mackity 396>360, Midiverb 632>542, Fuzzbox 527>543, Glitchbox 406>349, Loopbox 636>543, VOID 671>489, Shatter 417>466, Scat 315>116, Shred 354>229, Grainbox 664>590, Cassettebox 464>443, Transient 307>263, FET76 552>471, VCA160 301>244, Verberation 517>443, Flanger 333>291, Phaser 499>379, Tuned Comb 585>231, Echo Hall 356>375, Dub Johnson 298>263.
Under-charged: LOFI2, Ring SC, Fuzzbox, Echo Hall, perhaps Shatter. Analog BD 725 and Amiga 1,344 a voice look far too high (B5, and an Amiga run). Not swept: Johnson-Johnson.

Stock, for C1: FILTER 366, SPATIALIZER 105, EQ 244, DJ EQ 401, PHASER 264, FLANGER 179, CHORUS 362, COMB 153, PLATE 310, SPRING 377, DARK 339, COMP 112, LO-FI 333.

**Gauges**

- T1-4 DSP reads up to 2 points low: `status.c:36` {2000, 1400}, and PASS[1] in `scripts/octatrack-measure.py`.
- STATUS CPU shows a mean, but picks use the longest frame: show modwerk_status_frame_load() against the line.
- STATUS MEM includes booked DSP time: show code words only.
- CPU FULL hides its reason beside a DSP row: always draw it. Add "PLAY 5 SEC FIRST" when only the ladder refused.
- The box's DSP row (cpu_refusal_box) omits the 7/4 charge: use the ledger's figure less what leaves.
- "DSP 0/1 FULL" becomes "DSP T5-8 / T1-4 FULL" (`part_dsp.h`).
- The site's 85 % rule is false: remove it (`OctatrackStatus.tsx`, `OctatrackLoad.tsx`).
- The DSP meter can mix two windows into a false peak (Air Chorus 1,180): check the serial (later).

**Unit runs, about a minute each, stall risk last**

1 NONE and FILTER (B5). 2 Zero-price effects on L, M, B (B2). 3 Mute and solo (B1). 4 Silent costs (B3). 5 Refusal boxes, unplayed then played. 6 Stock B+ (B2). 7 Two Amigas L-M-B-M (B1). 8 Queued Parts and banks (A5). 9 Block 2, silent then busy (B4). 10 Six Midiverbs, eight Euclids on B+. 11 Three Analog BDs, L to B. Stop at any stall, an entry over 190 µs late, or DSP at 92 %. Repeat 6-8 on an MKI.

Not checked: I ran no build, unit or emulator; places are arithmetic, machine counts come from the designers' host runs. Largest open risk: Analog BD on busy patterns until B3.