# Octatrack base 0.8.11: admission handoff (23 December 2026)

Nothing here ran on a unit or in an emulator. Branch `q/admit-cpu`, twins built from `566da8d21`, release form committed in `d2a5ca983` (same base source). origin/main at `c6ce27805` is merged, with Mini Verb 0.3.1 and Tape Echo 0.2.0 as released.

**Do not flash the twins.** Both are RAM-only, and exist only on the computer that built them, under `~/.cache/modwerk-local/ot/q-admission`. The last round of repairs was tested by its author but not reviewed again.

| Build | Folder | Base | Packed / free of 851,712 |
|---|---|---|---|
| Twin, picks to 90 % | build/ (boot build/base) | a882b40a | 851,304 / 408 |
| Twin, picks to 95 % | build95/ (boot build95/base) | 1e749333 | 851,292 / 420 |
| Release form, 90 % | release/ | 6dac6ab2 | 847,892 / 3,820 |

| Image or package | SHA-256 |
|---|---|
| build/base/NOT_FLASH_CANDIDATE.bin | 47fa42dc68b90b1ae68f2c435289962231606dba4e42e50dfe94189b4af1a77f |
| build95/base/NOT_FLASH_CANDIDATE.bin | 0ff54646e7589d2c11052897e2fdae1a75c5374815c2c14d2851895cbc9444e7 |
| release/NOT_FLASH_CANDIDATE.bin | 9b3e5db1681c61d67211ff8877265bac6bc0a192a3fa26df9be142648cca22ff |
| FM Synth, both twins | a83a8c3ed60ad3f90f25837886a456760d276161e9e5bb414790d364e5796fd3 |
| CX OSC, both twins | 6a3d86852a33341b0efc03542e5ef147a044cbbf53f6de690471efb474da8fe1 |
| Grain, both twins | 0c0292f9dd0c6a9b566ed63bb4266caab299e1605249fae6d0399c176a6aa688 |
| Amiga, both twins | ebdb86007ddb75d0639773af79177d3b2cbcd1395372943c243b90197d99c2a2 |
| Analog BD, both twins | df46d6e9693dbd847b7dd893d31cb92cab1f8dca43c29f9dec43921d7e995f12 |

Each twin holds Analog BD, FM Synth, CX OSC, Amiga and Grain, with the same hashes in its pair.json (the release packages' too, in build/pair.json). Sidechain Compressor and Output Matrix for a twin are in its trust/controllers/. Do not load Recorder Loop, CC Map or USB Audio on a twin: they are built for the release form only. Earlier builds are in old/, old2/ and old3/ (the one before this round). The twins have 408 and 420 bytes left. The room came from building a machine pick, its refusal box, the brake's list and the machine map for size, not speed; they run on the UI task only.

## Every value set

**DSP, cycles a sample (a frame is 4,532.5)**

| | T1-T4 | T5-T8 |
|---|---|---|
| Stock's own work, no effects | 709.8 | 850.2 |
| Room for a new pick, 90 % / 95 % twin | 3,369 / 3,596 | 3,229 / 3,455 |
| Room for a set the project already holds, 90 % twin and release (94 %) | 3,550 | 3,410 |
| The same on the 95 % twin (96 %) | 3,641 | 3,501 |

- Changed by this review: Shatter 417 > 466, Tuned Comb 585 > 525 (margin; read 231 with no audio), Analog BD 725 > 307 a voice, Amiga 1,344 > 1,120 a voice.
- Sidechain Compressor was free. Now its key tap costs 43 on each core and each COMPRESSOR 188 instead of 109, from the moment it runs. While it waits for room it costs nothing (host test). If a stopped project load fits only with stock's COMPRESSOR, Sidechain goes off first and the set keeps its effects (host test). The same now holds for a machine's DSP voice the Part already names, at any bank, Part or project change, also while playing: before, that machine stayed silent for as long as its bank was in use (host test). Not covered: a saved *effect* that is short of room for the same reason after a bank change while playing.
- The bank's other Parts are judged at the saved-set room, no longer at the pick room.
- Unmeasured packages: 7/4 of what they declare, or their own hardware figure. All other prices: `sdk/machines/octatrack/dsp-costs.json`.
- Self-test: fails at a DSP peak over 99 % (was 90 %), because it fills the cores as a saved set may. Its CPU limit stays 90 %.

**CPU, percent of a frame**

- Pick line 110, brake and render ceiling 122 (unchanged). A pick of 2 % or less is made past 110, but only under 122.
- Against 122 a light pick takes the stock the unit read as it is, without the 4 % margin (host test). The 110 line keeps its margin.
- **Beside a USB stream:** stock alone, taken as stretched 1.65 times, passes 122 on a medium pattern, so a light pick goes in while all effects of the Part book 4 % or less together (before stretching): two Midiverb, or two Mini Verb. After that it needs a frame under 122 (host test). The effect does not cause that overload, the stream does. Picks over 2 % are judged by the 110 line as before. The box names the stream when stopping it would let the pick in.
- First visit to an unread eight-track pattern: the brake takes 112.8 instead of 109.
- **Tight patterns:** a pattern whose machines play on though a step may pass 122. It is tight until it has played two minutes (the longest master length at 128 BPM), for as long as it is remembered once it read that heavy, and when silence cannot make it light enough (FM Synth). On such a pattern the frame guard:
  - drops the machines' renders of a step wider than any it has timed since the pattern came, once. Width is how many tracks start a voice.
  - judges every later step by the most work it saw at that width or the next wider one, never less while the pattern stays.
  - judges a note start it has not timed yet, in either of the track's two renders, by the table: the machine's first price for one track, its further price for each other one.
- What that costs: one frame (0.36 ms) of a note for each new step width. A lighter step as wide as the heaviest may lose its first frame too, every time. Nothing goes silent for a guess: in the host co-simulation two and three tracks of SYNTIZ, Grain, CX OSC, FM Synth, Analog BD and Amiga on fitting patterns lost one start each, none was silenced (before: up to 32.5 s).
- **What is left:** width alone tells steps apart. A heavier step that first comes after equally wide lighter ones, more than four seconds in, runs once at 126 to 137 % in the co-simulation. From then on it is held. main runs it on every pass.
- A frame that did pass 122 silences for 4 s. A second one within 32 s, dropped or not, now silences for 32 s (host test). So a machine that cannot fit the heaviest step of a long pattern goes silent on most of it after the first pass, as it does on a one-bar pattern. A single dropped render counts for nothing.
- A muted track that trigs is guessed at 9.5 %. A muted track without trigs changes nothing.
- A machine with no silent price is taken as 5.4 % while silent (Analog BD, CX OSC). Guess.
- A machine must save more than 2 % to be silenced, so FM Synth plays on and only the frame guard holds it.
- Played patterns: 16 kept, for ten minutes, apart with and without a USB stream.
- Part budget 45 % and the empty zero-CPU list: unchanged.

## Places: how many of one effect fit

FILTER on every FX1. Totals over both cores as before > 90 % > 95 %; one number means no change. Light, medium and busy are 35.9, 79.4 and 98.7 % stock and played for four seconds; busiest is 112.8 %. This is arithmetic from the price tables, not a unit run.

| Effect | DSP places T1-4/T5-8: before, 90 %, 95 % | light | medium | busy | busiest |
|---|---|---|---|---|---|
| everb | 3/2, 2/2, 3/3 | 5 > 4 > 6 | 5 > 4 > 6 | 5 > 4 > 6 | 5 > 4 > 6 |
| miniverb | 3/3, 3/3, 3/3 | 6 | 6 | 6 | 6 |
| tapehead | 4/3, 4/4, 4/4 | 7 > 8 > 8 | 7 > 8 > 8 | 7 > 8 > 8 | 7 > 8 > 8 |
| airwindows-chorus | 2/2, 2/2, 2/2 | 4 | 4 | 4 | 4 |
| lofi2 | 3/3, 2/2, 3/3 | 6 > 4 > 6 | 6 > 4 > 6 | 6 > 4 > 6 | 6 > 4 > 6 |
| ring-sc | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 |
| tapeecho | 3/2, 3/3, 3/3 | 5 > 6 > 6 | 5 > 6 > 6 | 5 > 6 > 6 | 5 > 6 > 6 |
| euclid | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 0 |
| bbd | 3/2, 3/3, 3/3 | 5 > 6 > 6 | 5 > 6 > 6 | 5 > 6 > 6 | 5 > 6 > 6 |
| vibrato | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 |
| ringbank | 3/2, 3/2, 3/3 | 5 > 5 > 6 | 5 > 5 > 6 | 5 > 5 > 6 | 0 |
| resonator | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 0 |
| mackity | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 |
| midiverb | 3/3, 3/2, 3/3 | 6 > 5 > 6 | 6 > 5 > 6 | 6 > 5 > 6 | 6 > 4 > 4 |
| fuzzbox | 4/3, 3/3, 4/3 | 7 > 6 > 7 | 7 > 6 > 7 | 7 > 6 > 7 | 7 > 6 > 7 |
| glitchbox | 3/3, 3/3, 3/3 | 6 | 5 | 1 | 0 |
| loopbox | 3/3, 3/3, 3/3 | 6 | 6 | 6 | 6 |
| void | 3/2, 3/3, 4/3 | 5 > 6 > 7 | 5 > 6 > 7 | 5 > 6 > 7 | 5 > 6 > 7 |
| shatter | 4/4, 4/3, 4/4 | 8 > 7 > 8 | 8 > 7 > 8 | 2 | 0 |
| scat-johnson | 3/3, 3/3, 3/3 | 6 | 6 | 6 | 0 |
| shred | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 |
| grainbox | 3/2, 3/3, 3/3 | 5 > 6 > 6 | 5 > 6 > 6 | 5 > 6 > 6 | 5 > 6 > 6 |
| cassettebox | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 |
| transient | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 |
| fet76 | 4/3, 4/3, 4/4 | 7 > 7 > 8 | 7 > 7 > 8 | 7 > 7 > 8 | 0 |
| vca160 | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 |
| verberation | 3/3, 3/3, 3/3 | 6 | 6 | 6 | 6 |
| flanger | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 |
| phaser | 4/3, 4/4, 4/4 | 7 > 8 > 8 | 7 > 8 > 8 | 7 > 8 > 8 | 7 > 8 > 8 |
| tuned-comb | 4/3, 3/3, 4/3 | 7 > 6 > 7 | 7 > 6 > 7 | 7 > 6 > 7 | 7 > 6 > 7 |
| echohall | 3/3, 3/3, 3/3 | 6 | 6 | 2 | 0 |
| dub-johnson | 3/3, 3/3, 3/3 | 6 | 6 | 6 | 6 |
| johnson-johnson | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 > 6 > 6 |

- Before it has played, a busy eight-track pattern takes none of Euclid, Ringbank, Resonator, Glitchbox, Shatter, Scat, FET76 and Echo Hall, as before.
- Mini Verb and Tape Echo are main's 0.3.1 and 0.2.0. All 33 priced packages match the price table by SHA-256, and their files are the same as on main.
- The drop on the busiest pattern (Midiverb, Johnson-Johnson) is the 122 % stop: one more would read 122.8 and 122.9 %. Mackity's eight end at 120.0 %, Air Chorus's four at 118.0 %. The host run of the real pick code gives the same four counts.

**Machines.** The CPU line alone, unchanged by this work, lets in on light / medium unplayed / medium played / busy: Analog BD 4/0/1/0, Amiga 7/0/1/0, SYNTIZ 7/0/2/0, UNGEMACH 1/0/1/0, CX OSC 4/0/1/0, FM Synth 8/0/8/0, Grain 5/1/2/0. On an unplayed medium pattern the first FM Synth reads 115.3 % and is refused. The 45 % Part budget then stops FM Synth at two (2/0/2/0) and Grain at one, because its budget price is 35. DSP voices beside four FILTERs, T1-T4 / T5-T8:

| | Before | 90 % | 95 % |
|---|---|---|---|
| Analog BD | 3/2 | 4/4 | 4/4 |
| Amiga | 1/1 | 1/1 | 1/1 (two with lighter effects) |
| FM Synth | 4/3 | 3/3 | 3/3 |
| CX OSC | 4/3 | 3/3 | 4/3 |
| Grain | 4/4 | 4/4 | 4/4 |

**Fullest core a ledger admits:** before 104.1 / 98.6 %. Now 90 / 90 or 95 / 95 % for picks, 94 / 94 or 96 / 96 % for a saved set. Machine voices are not in this figure.

**Saved sets that lose an effect on load:** of 29,524 sets that loaded before (one stock effect on every FX1, one to four of one module, one stock effect on the rest), 208 no longer load in full at 94 %, 97 at 96 %. By module at 94 %: LOFI2 70, E-Verb 44, Midiverb 44, Ringbank 20, Fuzzbox 15, Grainbox 10, Loopbox 2, Tuned Comb 2, Shatter 1. By their readings, 43 of the 208 are at or under 90 % real. The extra effects stay dry, a box says so and the project keeps them.

## What the player sees differently

- More Tape Echo, BBD, VOID, Grainbox, TapeHead, Phaser and Analog BD. One or two fewer E-Verb, LOFI2, Fuzzbox, Midiverb, Tuned Comb and Shatter.
- A machine that fits a pattern plays from the first step whenever that pattern comes back, also in short chains. One that does not fit is silent from the first frame, not after the first overload.
- On the first visit to an eight-track pattern a heavy machine (SYNTIZ, Grain, Amiga) may be silent for about 4 s. On six or seven tracks, and on tight patterns with fewer, nothing goes silent for the guess: each machine track loses one frame (0.36 ms) at the first step of each new width.
- A muted track no longer keeps a pattern unmeasured. One long moment silences a machine for 4 s, not 32.
- CPU FULL: PLAY 5 SEC FIRST and CHANGE ONE FIRST appear only where they can help. The Part budget's row says PART, not PEAK.
- SIDECHAIN PAUSED / DSP IS FULL when Sidechain has no room. The stock COMPRESSOR plays meanwhile. The same when Sidechain gives way to a machine the Part holds.
- MODULE COST keeps its ~ on a price that is more than its reading. Module pages show the charge first, for DSP, for machines and now for an effect's CPU too (Glitchbox reads 4.6 %, not 0 %; the average is beside it). They say "With margin" where it is one, and show a machine's DSP charge per track. Amiga's CPU now says "Read on another version": it was read on 0.3.0.

## Unit runs still needed, in this order

**At every step, stop on:** a DSP stall, an entry more than 190 µs late, or a DSP peak of 92 % or more where the step does not expect it. Use the 90 % twin until run 13. Keep each reading short (8 s).

**Analog BD is in run 16 only.** Its DSP stall (transport stopped, after a Part RELOAD) is unexplained, so it is not installed and no Part reloads with it before then. Runs 1 to 15 leave it off the unit.

**FM Synth stays off patterns above about 100 % stock until run 4 has read its silent cost.** At rest it costs 6.4 % on every pattern and playing 14.9 % more, which passes 122 % at 100.7 % stock. The guard can drop its render, but by the table that saves as little as 0.7 to 3.2 %: the 14.2 % silent figure is a cap, never read for 0.1.8.

| | Run | Pass | Fail |
|---|---|---|---|
| 1 | No effects, then FILTER everywhere: DSP mean | 709 / 850 within 5 | T5-T8 over 871 |
| 2 | Each zero-price effect on light, medium, busy, busiest, plus Glitchbox, Echo Hall and Shatter. No machine installed | longest frame within 2 points of no effect, 0 drops | more than 2 points, or a drop |
| 3 | Mute and solo while reading the word at 0x80000008; read the UI tick rate on a busy pattern | bits 8-15 mute, 0-7 solo; at least 54 ticks a second | other bits; under 54 |
| 4 | CX OSC, then FM Synth, on the medium pattern only, playing and silenced | silent: CX OSC 5.4 % or less, FM Synth 14.2 % or less | more. Either way enter the reading as `paused` |
| 5 | Refusal boxes: unplayed medium with Amiga, busy, muted, chain, Part budget, a full DSP | the stated text, and following it lets the pick in | same box again after doing what it says |
| 6 | **No module installed.** The heaviest patterns with delays, LFOs and locks: eight tracks on one step, seven and one elsewhere, six and two elsewhere | 112.8, 110.2 and 107.5 % or less | above: raise FIRST_VISIT by the difference |
| 7 | **Amiga alone installed**, two of them, patterns medium, busy, medium, busy | about 107.5 % and no silence on the second medium; silent from busy's first frame; 0 stalls | any frame over 122 %, or silence over 0.5 s on the second medium |
| 8 | The same with the busy pattern in another Part, then another bank, in a chain and in the arranger. Then CX OSC alone, from a one-track pattern to an unplayed seven-track one, one bar | as 7; CX OSC loses at most one frame for each new step width and no frame passes 122 %. Then two CX OSC on six tracks: neither goes silent. Then a 64-step pattern whose last step alone has eight tracks with delays and locks, four passes: that step loses its frame each time | as 7, a frame over 122 %, or silence on the six-track pattern |
| 9 | Sidechain with one, then four keyed COMPRESSORs; Shatter and Tuned Comb with audio. Then load a set that fits only without Sidechain, and switch to a bank that does while playing, once with Amiga in it | 43 for the tap and 79 or less each; 466 or less; 525 or less; the set keeps its effects and Amiga plays within a second, SIDECHAIN PAUSED | above: raise the price and rebuild. Amiga silent, or a click: stop |
| 10 | Mini Verb's second delay block (off by default) | same sound, 0 drops | otherwise leave it off |
| 11 | Busiest pattern: Mackity, Midiverb and Johnson-Johnson until refused. Then a USB stream on medium: the longest frame with no effect, one and two Midiverb | 8, 4 and 6 go in, longest frame under 122 %. Beside the stream a third Midiverb is refused and two add 7 points or less | 122 % or more without a stream; more than 7 points beside it |
| 12 | Amiga with one, then more voices, on each core | 1,120 or less each; no stall | above, or any stall |
| 13 | 90 % twin, both cores full with the medium pattern playing, 2 minutes | peak under 95 %, 0 missed frames | 97 % or more, or a missed frame |
| 14 | 95 % twin, the same | peak under 99 %, 0 missed frames | any missed frame: stay at 90 % |
| 15 | A saved set at 94 %, then at 96 % (95 % twin), on both cores | 0 missed frames | any: lower the saved-set room |
| 16 | **Last: Analog BD.** On the medium pattern: silent cost, its refusal box, then one, three and four voices on each core. Then STOP. Then, as the very last step, a Part RELOAD while stopped | silent 5.4 % or less; 307 or less each; no stall | above, or any stall: Analog BD is not released |

- With an unmeasured pattern and a machine, a few skipped renders in the first steps are intended. They count as guard skips. On a pattern whose steps are all equally wide, up to one skip for every note start is intended while the pattern is tight.
- **What settles the six- and seven-track question:** run 6. The figures there (107.5 and 110.2) are the ladder plus the same 3.8 that eight tracks read above it. Nobody has measured them.

## What is proven, and how

- **Host tests on the real base code:** the light picks at 122 and beside a stream, the box's reason, Sidechain's price while it waits, that it gives way at a load and to a saved voice, which patterns are tight and for how long, the 32 s after a second overrun, and that the guard holds a heavy step in every bar (narrower and equally wide light steps, one and two renders, one and two tracks) and lets fitting ones play. The two halves of the Sidechain hand-over (the ledger and the board) are tested apart, not end to end.
- **Host co-simulation of the guard and the brake together, not in the repository:** the pairs and threes, and patterns of 40 to 512 steps. The stock loads are the unit's readings; where in the frame they sit is my assumption.
- **Arithmetic from the price tables:** every place count, and the frame percentages on the eight-, seven- and six-track patterns.
- **Guesses:** the 4 % of light effects beside a stream, the split of a machine's start over its two renders, the heaviest six- and seven-track stock, FM Synth's silent cost, the 5.4 % for Analog BD and CX OSC, and that a machine's cost sits in the render the guard drops. A note start or hook outside it still runs.
- **From the stock code, not run:** the byte that tells the guard how many tracks start a voice. If it read wrong on the unit, the guard would count only the starts it already sees, and be as good as before.

## Tests on 1d79e7685 (same base and packages as d2a5ca983)

- Python, sdk/tests: 151 files pass, 2 fail, both as before this round. test_part_admission's test_paste does not compile on macOS (section attribute; the file is new on this branch). test_synth_release expects 0.1.7, the source is 0.1.8 and unapproved; it is a branch-only failure. The loader's test_recipe: 47 pass.
- Vitest: 24 failed, 6,521 passed, 20 skipped (vitest.log, on d2a5ca983). One of the 24 was new: module-detail-parity expected Euclid's average on the CPU gauge. The page now leads with the charge, so the test's expectation was changed with it (1d79e7685); it passes, and the full run was not repeated. That leaves 23. Eight in coldfire-cases come from this session's shell and pass in a plain one. Two in static-security-policy also fail on origin/main. The other 13 are this branch's and were there before this round: missing owner approvals and old version records (10), CX OSC's rest cost, and two in module-set-memory.
- typecheck and eslint on the changed files: clean.

## Do not release

- **Base 0.8.11:** not before runs 1, 3, 4, 6, 7, 8, 9, 13 and the 94 % half of 15. The owner approves the run and the base.
- **The 95 % pick limit or the 96 % saved-set limit:** not before 14 and 15.
- **Analog BD 0.1.8:** not before 16, and not before its DSP stall is explained (findings.json, abd-dsp-price-old-engine). The lower price makes more voices possible.
- **Amiga 0.3.2 and CX OSC 0.2.0:** not before 4, 8 and 12.
- **FM Synth 0.1.8:** not before 4.
- **Effects on the zero-CPU list:** not before 2 and 11. Then it is one line for each effect.
- **Any release from this branch:** FM Synth, CX OSC, Grain, Amiga and Analog BD need owner approvals; `npm run modules:generate` stops there, so the module documents still carry the old Analog BD text.

## Findings rejected, and why

- **Prices tied to exact package bytes:** a new version falling back to its own declaration is the safe side, and a package can carry its own hardware figure.
- **Fill the zero-CPU list now:** the four readings vary by up to 7 points, so they prove nothing on a busy pattern. Run 2 first.
- **The DSP meter needs over 52 ticks a second:** true, but the proposed fix can be off by a tick, and no unit is known to run that slowly. Run 3 reads it.
- **Judge saved sets at the bare reading:** the readings had no audio, and the loaded room was just lowered because peaks sit above means.
- **`scripts/octatrack-qualify.py` at 90 %:** a release gate, so the owner decides.
- **Raise the 45 % Part budget for a third FM Synth:** the plan leaves it on purpose. Only the wrong label changed.
- **One figure for STATUS, the box and its DSP row:** each says what it is; only the label was wrong.
