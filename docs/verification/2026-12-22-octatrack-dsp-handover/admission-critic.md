**Verdict: do not ship A as written.** Fix points 1 to 5 first. Points 6 to 9 block B and C. The rest are wrong refusals and wrong numbers.

Tags: [code] read in the code, [calc] recomputed, [open] not verified. Paths are under $HOME/coding/modwerk-worktrees/q-base/ (EL = sdk/machines/octatrack/elekloader/). L/M/B/B+ = 35.9 / 79.4 / 98.7 / 112.8 % stock.

**1. The DSP ledger already admits real overload, and the plan leaves it to "Later". [calc, code]**
- The plan's worst case (94.6 %) is not the worst. With its own prices, four Fuzzbox beside four FILTERs on T1-4 is 709+1,464+2,172 = 4,345 = 95.9 %.
- Over the 19 modules I priced plus the stock effects, at dearest knobs, a full ledger reaches **103.7 % on T1-4 and 99.2 % on T5-8**.
- Example: 3 DJ EQ + FILTER + SPRING + 3 LOFI2 books 3,521 of 3,565 (EL/build_core.py:313). It really needs 4,677 of 4,532, or 103.2 %.
- The LOFI2 manifest (line 124) records an MKII that locked with four LOFI2 and FILTER on T5-8. I compute 105.1 % for that at default knobs. The same line says the base admits at most two a core; the ledger admits three.
- Fix in 0.8.11: T1-4 allowance 3,370, and charge LOFI2 674, Fuzzbox 543, Echo Hall 375, Ring SC 175.
  - The allowance alone still leaves 100.9 %.
  - With those prices the worst is 98.4 / 97.7 %. With FILTER at 366 as well, 97.9 / 96.5 %. All of C1 gives about 93-94 %.
  - The allowance alone costs no place in the plan's FILTER table. LOFI2 at 674 drops from 3 to 2 on T5-8.

**2. A3's drop rule can disable the brake it relies on (A4, SYNTIZ). [code, calc]**
- At 128.9 % the ceiling (122 %) drops renders. A frame with a dropped render reads low, and note_stock still subtracts the machine's full cost, so stock reads too low.
- The scratch design adm/design-live then substitutes the ladder: 109+11.6 = 120.6, under 122. SYNTIZ is never silenced and keeps crackling. That contradicts "silenced within about 2 s".
- adm/minimal/patch.py, the "tested code", has no drop gate at all.
- Fix: a window with drops may never lower or cache a figure, but a higher reading must always reach the brake (the live path in adm/design-ux/patch4.py). Test SYNTIZ with real drops, not a fed-in 112.8.

**3. A3 trusts stock measured while tracks were muted. [code]**
- "Silenced tracks" covers tracks the base silences, not the musician's mutes or solos. The mute state is only read in B1.
- Play a busy pattern muted, unmute, then pick: the pick is judged by the quiet figure, which stays cached for up to 10 minutes. The 64-reading hold does not help when the muted reading came first.
- The hole exists today. A3 makes more depend on it.
- Fix: do not cache while anything is muted or soloed, or key the entry by the mute mask (0x80000008, which other modules in the repo already reference). Ship with A3.

**4. "The cache clears … not on every sync" opens a new wrong admission. [code]**
- Today a set change clears it (played_check, EL/status.c). Modules with ColdFire hooks but no cost row are booked at 0.
- After installing one, stock measured without it would stay trusted for up to 10 minutes.
- Fix: keep the clear on a set change. It costs four seconds of play.

**5. A1 zeroes prices before the busy run that would prove them, and its rule also zeroes Ringbank. [code]**
- Ringbank has sites 0 and features 0, so the rule as written catches it. It needs a named exception: its points (1.6, 6.3, 7.8, 4.9) are a real cost.
- The better evidence is in frame-costs.json. Glitchbox (0.9, -1.8, 4.6, -2.4), Echo Hall (-1.2, 0.9, 4.4, -0.4), Shatter and Resonator scatter around 0, so their prices are one noisy maximum.
- Fuzzbox and Grainbox at about -7 to -9 are not proof of 0. All these readings were taken with the transport stopped, none on B or B+.
- If Glitchbox really cost 4.6, three would make B 112.5 and B+ 126.6. No effect can be silenced.
- Fix: run unit run 2 (about a minute per effect, on B and B+) before the table goes out, because it reaches older bases too.

**6. B3 in the shared table would silence machines that play fine today. [code, calc]**
- `paused` rows reach every base with the frame-cost feature, without A3 or B1.
- Two Analog BDs on M: 98.5+17.4+8.2 = 124.1, over 122, so silenced at entry although they play at about 109.
- Fix: gate the rows by base version and ship them with B1 and the corrected Analog BD price.

**7. B2's ladder change cannot work as written. [code]**
- The set table's reserveBySteps overrides the compiled ladder on every sync (`tuned()` in EL/status.c, set-package.ts). "In this base only, never in the shared table" would have no effect.
- 104.8+8 = 112.8 is already over the 110 line. One SYNTIZ on an unplayed eight-track pattern becomes 124.4 and is silenced.
- Fix: send it by base version, like A2, and decide that SYNTIZ result deliberately.

**8. B+ has no safe end state, and the pass criteria only name B. [calc]**
- Even silenced, three Analog BDs reach 127.8 and two Amigas 122.2, both past the ceiling. Eight Euclids reach 128.4 and six Midiverbs 124.8, with nothing to silence.
- A single frame of about 128 % has stopped the DSP (EL/machine_registry.c, comment above FRAME_CEILING).
- Fix: put B+ in every pass criterion. Move Euclid's dry bypass (C4) and one for Midiverb ahead of any claim about busy patterns, or cap the total of "free" (2 % or less) effects.

**9. Unit run 11 aims past the known stall point. [calc, code]**
- Three Analog BDs from L to B is 137 %. "Stop at an entry over 190 µs late" comes after the damage.
- The Analog BD stall log (abd-stall-stall.txt) shows a stop with frames of at most 280 µs (77 %), DSP at 52 % and no late entry. That cause is unexplained and would confuse the result.
- Fix: load the `paused` cost first, then one voice, two, three, and M before B.

**10. C1's numbers do not close. [calc]**
- DJ EQ uses the measured 401; every other stock effect uses the model's worst case (DJ EQ 406 there). 8×406 = 3,248, over 3,229, so the assert at EL/dsp.c:30 fails. Fix: T5-8 allowance at least 3,248, or restate the assert.
- FET76 fits 4 on T1-4 (3,348 of 3,370), not 3. Shatter also fits 4 (3,328). Ringbank misses a third by about 2 cycles.
- Shatter's 466 is a bad reading: its dearest mean is above its own peak (395). Drop it from "under-charged" and re-read.
- Johnson-Johnson has been swept: 112/169 measured, 447 charged.
- C1 also refuses sets that run (three E-Verb beside FILTERs is 85.6 % at default, 91.1 % at dearest). It needs a rule for saved sets, so none loses an effect silently.

**11. Wrong refusals that stay, not listed in the plan.**
- The USB stream factor: about 84 of some 427 field refusals.
- FM Synth's rest of 6.4, booked while unused.
- A one-off spike held for 32 s by A3 (up to 6 points).
- An unchanged saved set keeps old prices, because the table travels only with a set change. Whether a base update re-sends it is [open]. Fix: re-send when the table differs, or say so in the release notes.

**12. Boxes and gauges. [code]**
- A new reason must be code 5. Code 4 is already "the Part budget" (EL/machine_registry.c cpu_refuse; CPU_WHY in src/community/octatrack-diagnostics-contract.ts:392).
- "PLAY 5 SEC FIRST" must not show for a queued pattern, when the DSP would refuse anyway, or when measured stock would still refuse. No ColdFire machine fits B or B+, so there it sends people in a circle.
- STATUS CPU would show the longest frame while the site shows the mean, both called CPU. Label both.
- Fix the torn DSP meter windows before the B runs: their 85 % and 92 % limits rely on that meter.

**13. A5 is optional but is the only guard for the first step after a Part or bank change.** Without it, two Amigas start at 126.8. The addresses it needs are already used in EL/build_core.py:510-531. Fix: make it a condition of the release. Whether the pattern and Part bytes change in the same tick is [open].

**Recomputed and correct:** places on L/M/B today, played-machine counts on M, 126.8/108.1, 137.0/151.1/113.7, 114.3/128.4, own work 709/850, and the 871 limit.

**Not checked:** no build, host test, emulator or unit run. DSP prices come from three knob settings without audio, so signal-dependent effects may cost more. The field refusal counts and the 128 % stall figure come from earlier records.