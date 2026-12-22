# Octatrack base 0.8.11: admission handoff (22 December 2026)

Nothing here ran on a unit or in an emulator, nothing was pushed. Worktree `$HOME/coding/modwerk-worktrees/q-admit-cpu`, branch q/admit-cpu, tip `3183295b7`.

**Do not flash the twins.** Both are RAM-only.

| Build | Folder | Base | Packed / free of 851,712 |
|---|---|---|---|
| Twin, picks to 90 % | build/ (boot build/base) | 8db26518 | 850,852 / 860 |
| Twin, picks to 95 % | build95/ (boot build95/base) | 90977fc8 | 850,848 / 864 |
| Release form, 90 % | release/ | 85a27267 | 847,520 / 4,192 |

Each twin holds Analog BD, FM Synth, CX OSC, Amiga and Grain, with full hashes in its pair.json. Sidechain Compressor and Output Matrix for a twin are in its trust/controllers/. Do not load Recorder Loop, CC Map or USB Audio on a twin: they are built for the release form only. The builds before the review are in old/. The twins have 860 bytes left, so further base code needs something else to go first.

## Every value set

**DSP, cycles a sample (a frame is 4,532.5)**

| | T1-T4 | T5-T8 |
|---|---|---|
| Stock's own work, no effects | 709.8 | 850.2 |
| Room for a new pick, 90 % / 95 % twin | 3,369 / 3,596 | 3,229 / 3,455 |
| Room for a set the project already holds, 90 % twin and release (94 %) | 3,550 | 3,410 |
| The same on the 95 % twin (96 %) | 3,641 | 3,501 |

- Changed by this review: Shatter 417 > 466, Tuned Comb 585 > 525 (margin; read 231 with no audio), Analog BD 725 > 307 a voice, Amiga 1,344 > 1,120 a voice.
- Sidechain Compressor was free. Now its key tap costs 43 on each core and each COMPRESSOR 188 instead of 109, while it is installed.
- The bank's other Parts are judged at the saved-set room, no longer at the pick room.
- Unmeasured packages: 7/4 of what they declare, or their own hardware figure. All other prices: `sdk/machines/octatrack/dsp-costs.json`.
- Self-test: fails at a DSP peak over 99 % (was 90 %), because it fills the cores as a saved set may. Its CPU limit stays 90 %.

**CPU, percent of a frame**

- Pick line 110, brake and render ceiling 122 (unchanged). A pick of 2 % or less is made past 110, but only under 122.
- First visit to an unread eight-track pattern: the brake takes 112.8 instead of 109.
- One long frame counts for the brake for 4 s; a second one near it within 32 s keeps it for 32 s. A single dropped render counts for nothing.
- A muted track that trigs is guessed at 9.5 %. A muted track without trigs changes nothing.
- A machine with no silent price is taken as 5.4 % while silent (Analog BD, CX OSC). Guess.
- A machine must save more than 2 % to be silenced, so FM Synth plays on.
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
| mackity | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 > 5 > 5 |
| midiverb | 3/3, 3/2, 3/3 | 6 > 5 > 6 | 6 > 5 > 6 | 6 > 5 > 6 | 6 > 2 > 2 |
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
| johnson-johnson | 4/4, 4/4, 4/4 | 8 | 8 | 8 | 8 > 3 > 3 |

- Before it has played, a busy eight-track pattern takes none of Euclid, Ringbank, Resonator, Glitchbox, Shatter, Scat, FET76 and Echo Hall, as before.
- Mini Verb and Tape Echo are for main's 0.3.1 and 0.2.0. This branch still ships 0.3.0 and 0.1.9, which are charged by their own declarations and fit less often.
- The drop on the busiest pattern (Mackity, Midiverb, Johnson-Johnson) is the new 122 % stop.

**Machines.** The CPU line alone, unchanged by this work, lets in on light / medium unplayed / medium played / busy: Analog BD 4/0/1/0, Amiga 7/0/1/0, SYNTIZ 7/0/2/0, UNGEMACH 1/0/1/0, CX OSC 4/0/1/0, FM Synth 8/8/8/0, Grain 5/1/2/0 (the reviewer's figures; the 45 % Part budget stops FM Synth at two). DSP voices beside four FILTERs, T1-T4 / T5-T8:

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
- On the first visit to an eight-track pattern a heavy machine (SYNTIZ, Grain, Amiga) may be silent for about 4 s. **Owner's choice:** `FIRST_VISIT` 38 in status.c; 0 lets it play and risks one frame near 129 %.
- A muted track no longer keeps a pattern unmeasured. One long moment silences a machine for 4 s, not 32.
- CPU FULL: PLAY 5 SEC FIRST and CHANGE ONE FIRST appear only where they can help. The Part budget's row says PART, not PEAK.
- SIDECHAIN PAUSED / DSP IS FULL when Sidechain has no room. The stock COMPRESSOR plays meanwhile.
- MODULE COST keeps its ~ on a price that is more than its reading. Module pages show the charge first, say "With margin" where it is one, and show a machine's DSP charge per track.

## Unit runs still needed, in this order

**At every step, stop on:** a DSP stall, an entry more than 190 µs late, or a DSP peak of 92 % or more where the step does not expect it. Use the 90 % twin until step 13. Keep each reading short (8 s).

| | Run | Pass | Fail |
|---|---|---|---|
| 1 | No effects, then FILTER everywhere: DSP mean | 709 / 850 within 5 | T5-T8 over 871 |
| 2 | Each zero-price effect on light, medium, busy, busiest, plus Glitchbox, Echo Hall and Shatter | longest frame within 2 points of no effect, 0 drops | more than 2 points, or a drop |
| 3 | Mute and solo while reading the word at 0x80000008; read the UI tick rate on a busy pattern | bits 8-15 mute, 0-7 solo; at least 54 ticks a second | other bits; under 54 |
| 4 | Analog BD, CX OSC, FM Synth playing and silenced | silent cost 5.4 % or less | more: enter it as `paused` |
| 5 | Refusal boxes: unplayed medium with Analog BD, busy, muted, chain, Part budget, a full DSP | the stated text, and following it lets the pick in | same box again after doing what it says |
| 6 | Busiest stock pattern alone | 112.8 % or less | above 112.8: raise FIRST_VISIT |
| 7 | Two Amigas, patterns medium, busy, medium, busy | about 107.5 % and no silence on the second medium; silent from busy's first frame; 0 stalls | any frame over 122 % on a return, or silence over 0.5 s on the second medium |
| 8 | The same with the busy pattern in another Part, then another bank, in a chain and in the arranger | as 7 | as 7 |
| 9 | Sidechain with one, then four keyed COMPRESSORs; Shatter and Tuned Comb with audio | 43 for the tap and 79 or less each; 466 or less; 525 or less | above: raise the price and rebuild |
| 10 | Mini Verb's second delay block (off by default) | same sound, 0 drops | otherwise leave it off |
| 11 | Busiest pattern: Midiverb and Euclid until refused | longest frame under 122 % | 122 % or more |
| 12 | Analog BD with one, three, then four voices, then Amiga, on each core. Include STOP and a Part RELOAD | 307 or less each; Amiga 1,120 or less; no stall | above, or any stall |
| 13 | 90 % twin, both cores full with the medium pattern playing, 2 minutes | peak under 95 %, 0 missed frames | 97 % or more, or a missed frame |
| 14 | 95 % twin, the same | peak under 99 %, 0 missed frames | any missed frame: stay at 90 % |
| 15 | A saved set at 94 %, then at 96 % (95 % twin), on both cores | 0 missed frames | any: lower the saved-set room |

## Do not release

- **Base 0.8.11:** not before runs 1, 3, 6, 7, 8, 9, 13 and the 94 % half of 15. The owner approves the run and the base.
- **The 95 % pick limit or the 96 % saved-set limit:** not before 14 and 15.
- **Analog BD 0.1.8:** not before 4 and 12, and not before its DSP stall is explained (transport stopped, after a Part RELOAD; findings.json, abd-dsp-price-old-engine). The lower price makes more voices possible.
- **Amiga 0.3.2 and CX OSC 0.2.0:** not before 4 and 12.
- **Effects on the zero-CPU list:** not before 2 and 11. Then it is one line for each effect.
- **Any release from this branch:** origin/main must be merged first (Mini Verb 0.3.1, Tape Echo 0.2.0 match the price table only then) and the base and packages rebuilt. FM Synth, CX OSC, Grain, Amiga and Analog BD need owner approvals; `npm run modules:generate` stops there, so the module documents still carry the old Analog BD text.

## Findings rejected, and why

- **Prices tied to exact package bytes:** a new version falling back to its own declaration is the safe side, and a package can carry its own hardware figure.
- **Fill the zero-CPU list now:** the four readings vary by up to 7 points, so they prove nothing on a busy pattern. Run 2 first.
- **The DSP meter needs over 52 ticks a second:** true, but the proposed fix can be off by a tick, and no unit is known to run that slowly. Run 3 reads it.
- **Judge saved sets at the bare reading:** the readings had no audio, and the loaded room was just lowered because peaks sit above means.
- **`scripts/octatrack-qualify.py` at 90 %:** a release gate, so the owner decides.
- **Raise the 45 % Part budget for a third FM Synth:** the plan leaves it on purpose. Only the wrong label changed.
- **One figure for STATUS, the box and its DSP row:** each says what it is; only the label was wrong.


## What the last review added

Fixes for these are in progress on `q/admit-cpu`. Until they land, follow them over the text above.

- **fm-synth-first-heavy-step** (stall-or-glitch): This is the only thing I found that could stall the twins on the first run. FM Synth is in both twins and the brake never silences it. Put it in on a light pattern, then switch to a busiest eight-track pattern: the first heavy step runs far past the 122 % ceiling. The handoff only says 'FM Synth plays on'. It does not warn against that pattern, and its line 'One that does not fit is silent from the first frame' is not true for FM Synth. Fix: Before the first run, add to HANDOFF.md: no FM Synth on a pattern with six or more trigs on one step above about 100 % stock, and do run 4 for FM Synth on the medium pattern only. Later, make FM Synth cheaper while silent so the brake can use it, or let the guard drop the first render from the predicted stock.
- **first-visit-only-eight-tracks** (stall-or-glitch): The higher first-visit figure (112.8 %) applies only when eight tracks trig on one step. On an unread heavy pattern with six or seven on a step, some machines still pass 122 % and are not silenced for up to about 1.5 s. The handoff's 'silent from the first frame' is too broad here as well. Fix: Have run 6 also read a heavy pattern with six and with seven tracks on a step, no machine in. If either is more than about 4 points over its brake figure (103.7 and 106.4), apply FIRST_VISIT from six tracks up. Until then keep machines off such patterns on their first visit.
- **analog-bd-before-stall-run** (stall-or-glitch): The report says the stall risk comes last in the unit runs. It does not: Analog BD, whose DSP stall is unexplained, is already used in runs 4 and 5. The run for that stall is 12, and runs 13 to 15 follow it. Fix: Add one line to runs 4 and 5: no Part RELOAD while Analog BD is in, remove it before any RELOAD, one voice only. Or move its part of both runs next to run 12.
- **near-free-ignores-stream** (stall-or-glitch): The stop at 122 % for picks of 2 % or less does not hold while a USB audio stream runs. The handoff's 'only under 122' is therefore untrue with a stream. This cannot happen on the twins, because USB Audio must not be loaded there, but it applies to the release form. Fix: Compare the stretched load with HUSH_CEILING unscaled in both places, and add a host case with a stream running. Do it before the release form ships.
- **paused-sidechain-still-charged** (wrong-refusal): When Sidechain Compressor has no room and is paused, the ledger still charges its work. Each COMPRESSOR stays at 188 instead of 109, and the waiting key tap is added too. A saved set that fits with stock's COMPRESSOR can then lose an effect, although only Sidechain should wait. Fix: While Sidechain is unpriced, book COMPRESSOR at 109 and add no tap for it, and charge both together once they fit. Mode 40's assertion of 188 while waiting changes with that rule.
- **fm-rest-skews-runs-6-7** (minor): Runs 6 and 7 give wrong verdicts if FM Synth is installed, because its load at rest is not in their pass figures. The handoff does not say which modules may be installed for them. Fix: State in runs 6 and 7: FM Synth not installed (run 6 with no modules, run 7 with Amiga only), or add 6.4 points to the pass figures.
