# Octatrack stability and timing trials

The base contains the stock fixes and LFO reload from [Sam Banks' Octabam at 513012d](https://github.com/sambanks/octabam/tree/513012d360f90f28fce428c719ab65cc6372f9db). See [the MIT notice](../../sdk/machines/octatrack/elekloader/stock-fixes/LICENSE.octabam). The relevant changes are [arranger capacity](https://github.com/sambanks/octabam/pull/1265), [Part publication](https://github.com/sambanks/octabam/pull/1498), [timer cancellation](https://github.com/sambanks/octabam/pull/1518) and [LFO reload](https://github.com/sambanks/octabam/pull/1511). The [lost-clock check](https://github.com/sambanks/octabam/pull/1523) is from `ed57b9c5`. Modwerk reads the last clock byte's time before the timer, so that a byte arriving between the two reads cannot pause playback. The delay scan tries four zero words together and falls back to the existing inclusive ±2,048 test from the first nonzero group. It leaves the quiet period, transfer wait and Tape Echo entry alone.

## Reproduce locally

Use Node 24, the repository toolchain, Unicorn with ColdFire support and the DSP host tools. The scene check needs Unicorn with [Octabam's patch](https://github.com/sambanks/octabam/blob/3566df8f2c57590808a848a7c74b875ea8345cb2/tools/patches/unicorn_emac_fractional.patch) for the multiplier unit. Keep every output outside Git. Set `STOCK` to your OS 1.40C file, `RAW` to its original MAIN section, `BUILD` to a new private directory, `OT_EMU` to the ot_emu executable and `DSPBIN` to the directory holding `dsp_asm` and `dsp_host`.

```sh
E=sdk/machines/octatrack/elekloader
npm run octatrack:base -- --stock "$STOCK" --beta --out "$BUILD"
python3 -B "$E/stock-fixes/verify_stability.py" "$RAW" "$BUILD"
python3 -B scripts/octatrack-emulator/verify-arranger.py "$RAW" "$BUILD"
python3 -B scripts/octatrack-emulator/verify-browser.py "$RAW" "$BUILD"
python3 -B "$E/test_recipe.py" RuntimeSlotTests.test_status_keys_on_the_host
python3 -B scripts/octatrack-emulator/verify-paste.py "$OT_EMU" "$BUILD"
python3 -B -m unittest sdk.tests.test_stock_fixes sdk.tests.test_part_admission sdk.tests.test_project_files sdk.tests.test_run_pack
npm test -- src/engine/elekloader/run-pack.test.ts
npm test -- scripts/octatrack-emulator/profile.test.mjs
```

The ColdFire checks unpack the actual linked run. The paste test boots a blank emulated card and calls the linked guard on valid and invalid clips. It compares both the live Part and the source after each call. New builds carry the `mw_run_cost` symbol. Both builders price literals and matches in bits, checking up to 96 earlier positions per three-byte key. They test prefixes through 64 bytes and the full match up to 2,048 bytes. Packages with `mw_run_lazy` keep one byte of lookahead. Earlier packages and the outer container keep their original packing. Check the bound pass, including controller rows. The reported slot size excludes the 16-byte outer header.

## Frame work and flash space

The base incorporates [sample advance and slide rest](https://github.com/sambanks/octabam/pull/1517) at `e56480b6` and [LFO rest](https://github.com/sambanks/octabam/pull/1508) at `1eb9a511`. From [v0.7.4](https://github.com/sambanks/octabam/tree/3566df8f2c57590808a848a7c74b875ea8345cb2) it takes [lock skip, scene rest and the Part copy](https://github.com/sambanks/octabam/pull/1554), its [two parameters a pass](https://github.com/sambanks/octabam/pull/1572) and the [frame loops](https://github.com/sambanks/octabam/pull/1555). All of them are Sam Banks' work under the MIT licence above.

To reproduce the comparison, set `PREV` to a private bound build from [92a91fa](https://github.com/repeat98/modwerk/commit/92a91fa625214a4921c49124c3085ce733ff6e2e). Build it with the same OS, layout and toolchain as `BUILD`. Set `NATIVE` to the [Octabam checkout](https://github.com/sambanks/octabam/tree/f7d7290663135ff8bc4ea18aa45d2854a7b332c1) with its native emulator libraries built in `out/emu`. The two builds run in separate processes because the port shares its EMAC state across machines.

```sh
python3 -B scripts/octatrack-emulator/verify-timing.py "$NATIVE" "$PREV" "$BUILD"
```

All 4,336 comparisons between the base before and after the v0.7.4 loops passed on 24 December, and 4,716 against stock. These are counts of emulated ColdFire instructions between the same entry and exit addresses, including jumps. The table shows a fixed seed for each case, without the shortcut and with it. Instruction costs vary on the processor. A whole-frame measurement on hardware is still needed.

| Work in the measured region | Without | With |
| --- | ---: | ---: |
| 16 samples at 1×, forward or reverse | 150 | 20 |
| Eight tracks without slides | 1,898 | 386 |
| Four tracks with slides | 1,898 | 1,186 |
| Eight tracks with slides | 1,898 | 1,986 |
| A trig without locks, the last one had none | 896 | 36 |
| A trig with three locks, the last one had three | 953 | 327 |
| All 32 parameters locked on both | 1,515 | 1,018 |
| No scene locks | 2,272 | 348 |
| A few scene locks on four tracks | 2,355 | 1,354 |
| A few on all eight tracks | 2,379 | 1,990 |
| A few on all eight, scene A muted | 2,629 | 1,733 |
| A few on all eight, scene B muted | 2,494 | 1,403 |
| Three in four parameters of all eight tracks | 2,970 | 3,618 |
| A track's settings out of a new Part | 1,233 | 254 |
| One of a voice's 24-byte copies | 27 | 11 |
| A voice's count of 16 samples | 56 | 17 |
| 16 frames of a 16-bit stereo sample | 109 | 90 |
| Smoothing with nothing gliding | 433 | 148 |
| Smoothing with one parameter gliding | 454 | 216 |
| Smoothing with a glide on all eight tracks | 1,646 | 1,737 |
| 24 live-mode LFOs at zero depth | 2,727 | 1,797 |
| 12 of 24 at zero depth, one in five EXP or iEXP | 2,766 | 2,449 |
| All 24 active | 2,766 | 2,862 |
| All 24 at zero depth with HOLD | 2,723 | 3,191 |
| All 24 at zero depth with EXP and iEXP | 2,985 | 3,153 |
| All 24 at zero depth with a depth subscriber | 2,871 | 1,852 |

An instrumented private ot_emu also counted every instruction of whole frame interrupts. Its synthetic project loops one 16-bit stereo sample on eight FLEX tracks at 240 BPM, with FILTER and DELAY on each and the crossfader in the middle. "Before" is the base without the v0.7.4 loops. Each number is a median, for scene locks with no scene muted / A muted / B muted. Stock splits a voice's frame more often than the base, which moves its column by up to 2,500.

| Whole frame interrupt | Stock | Before | With |
| --- | ---: | ---: | ---: |
| Empty project | 14,046 | 10,833 | 10,624 |
| Eight samples playing | 20,376 | 16,631 | 15,558 |
| Eight tracks trig at once, three locks each | 36,643 | 33,556 | 27,459 |
| Eight tracks start in a new Part, 12 cases | 39,273–43,550 | 34,300–40,524 | 25,275–32,511 |
| One scene lock | 22,853 / 23,177 / 23,024 | 16,921 / 18,897 / 18,814 | 15,648 / 15,578 / 15,685 |
| One track whole, in A and B | 22,749 / 23,028 / 22,848 | 17,358 / 19,343 / 19,211 | 16,302 / 16,325 / 16,323 |
| About three a scene on each of eight tracks | 22,766 / 23,350 / 23,213 | 19,682 / 19,192 / 19,116 | 18,039 / 17,070 / 17,195 |
| Eight tracks whole, in A and B | 22,492 / 22,383 / 23,527 | 21,871 / 20,635 / 20,765 | 20,739 / 19,406 / 19,573 |
| Eight tracks whole, in A only | 21,659 / 23,409 / 21,790 | 21,769 / 19,261 / 19,784 | 22,085 / 15,980 / 18,651 |
| Eight tracks whole, in B only | 22,994 / 23,166 / 23,346 | 22,304 / 22,138 / 19,110 | 22,489 / 21,062 / 15,917 |

These got dearer:

- Scenes with both on and no lock take 60 more than before. A track with most of its parameters locked takes up to 120 more than before, most when only one of the two scenes locks them. With all eight tracks locked it starts at about eight scattered locks in each scene (200 more) or twelve in one (81 more), and ends at 948 more with all 30 in one scene. The table above shows less of it, because its eight samples save about 860 more than an empty project does.
- Many scene locks on every one of the eight tracks take more than stock's loops: from eight a track when they are scattered or sixteen when they are neighbours, at most 1,108. With scene A muted that starts at thirteen and is at most 294, with B muted at eleven and at most 446.
- Smoothing takes 91 more while something glides on all eight tracks. A voice's count takes up to 9 more with a loop or a repeat, for one or two samples or at a very high rate, and a run of up to three stereo frames 5 more.
- With POLY8's hooks in place a track's first trig in a new Part takes 5 more.

How each shortcut works and what was compared:

- Sample advance combines equal 32-bit step and period when the remainder is in range. The tests cover forward and reverse, position wrap, unequal rates, high words, fractional remainders and nonpositive counts.
- Slides skip only a completely empty 32-byte record. The comparison includes registers, status flags and the affected memory for samples and slides.
- The v0.7.4 loops leave other values than stock in registers and flags that nothing reads afterwards. The checks compare memory, the multiplier unit and every register that stock, a base hook or a module hook reads after the exit. Before every instruction they write an interrupt's stack frame over the free stack. Random values in the other registers at the trig, scene and Part copy exits changed nothing in the 17,088 frames below.
- Trigs go from one set lock to the next. 1,376 cases cover each track, random banks, Parts and machines, and the flags that keep, restore or apply nothing.
- The scene loops blend only what a scene locks, for both scenes on and for either muted. 1,920 frames cover values of either sign, crossfader positions and the time before the first crossfader message. They use a second accumulator. Stock's frame interrupt saves all four with their extension words, MACSR and the mask, and so does the delay's routine, the only stock code above it that uses the unit.
- The Part copy runs stock's own copy while either place POLY8 hooks (`0x4000c0d6`, `0x4000c140`) is not stock's. 256 cases cover each track, both hooks and machine numbers of modules that are gone.
- 17,088 frame interrupts of the eight-track project wrote the same bytes to memory and to the device registers before and after, apart from the base's frame clock and three stock counters that follow the card and a timer. Entered with random values in the multiplier unit, each gave them and every register back, and so did 17,089 calls of the delay's routine. No glide, mono or 24-bit sample ran there. The MIDI port's interrupt cut in eleven times, the delay's never.
- The LFO phase, restart and fractional advance still run. At depth zero the output scratch may differ until the next live evaluation. The test runs the image's own TRIG modes for 12 frames at depth zero and 12 with the depth raised. It compares destinations, phase and fraction in every frame and the output once the depth is up. RND, EXP, iEXP, module waves such as Deja Vu's, HOLD and contributed destinations keep all their calls: EXP and iEXP decay their own last output, so a skipped call plays a wrong value until the next trig. If WAVE or TRIG changes while an LFO rests at depth zero, EXP, iEXP and HOLD can start from an older output than stock's until the next trig or, for EXP and iEXP, the next cycle. With a registered depth handler only track 1's LFO 3 keeps its call at depth zero, once a frame. FM Synth counts its clock there. The subscriber fixture exercises the dispatcher with an empty callback entry. The shortcut rejoins after the entire Modwerk destination hook.
- The v0.7.4 loops add 1,076 bytes to the packed base: lock skip 244, the scene loops 340, the frame loops 168 and the Part copy 324. Together they take one of the 13,354 pages of 6 KB that hold samples.
- On the bound 0.8.11 build the container fell from 851,356 to 845,756 of 851,712 bytes. Free space grew from 356 to 5,956 bytes after adding the six detours. The boot decoder is unchanged. The native and browser packers produced identical images and agreed on 128 synthetic streams, including offsets around 3,328 and 65,536.

## What to check on MKI and MKII

- Compare the two builds at 1×, pitched and reversed on eight tracks. Measure frame time and listen for glitches first on an empty pattern, then with slides and locks on every step. Clear the locks and check the Part values return.
- Change between patterns of different Parts with eight tracks starting on step one, then again with POLY8 on a track. Check each track's machine, settings and scene locks on that step. Use 16-bit, 24-bit, mono and stereo samples, short loops and slices.
- Move the crossfader slowly and by its ends, first without scene locks, then with locks on one and on all eight tracks. Mute scene A, then B. Listen for steps in level or filter and measure the frame time in each case.
- Raise depth after several silent bars and compare phase and sound across EXP, iEXP, RND, HOLD, designer waves, a locked Deja Vu loop and retriggers. Repeat with FM Synth and CX OSC loaded, including their clock and custom destinations.
- Put a recognizable arrangement on either side of a scratch arrangement. Insert at END and in the middle at 255 and 256 rows, then save and reload all three. Repeat with Arr Rows. The capacity guard alone cannot prove that all 256 rows survive reload.
- Alternate patterns across banks with two different Parts. Check step one, silence overrides and LFO AUTO CHANGE both ways, including designed waves. Repeat with Direct Jump Kyoti. The publication fix covers the stock tick. Direct Jump has a separate path.
- Close tap tempo with FUNC held, reopen it and confirm other popups redraw. Check long quiet delay tails, an opening send and Tape Echo taking over the track.
- Browse a disposable card with nested samples at 259 and 260 bytes including the slash. Use a valid shorter name that matches the prefix of a longer one. The long row must fail without loading the shorter sample. Check preview, load, the current folder and reopening the browser.
- Paste and undo a track, a Part and a FLEX SRC page at a machine limit, with a missing machine, a missing FX, a DSP pick pending and a busy USB stream. On a refused paste check that the source and destination stay as they were. Undo is never refused: paste or clear, press the key again and check that the original is back, also when it does not fit. With a module missing on T5, paste a plain track onto T1. It must be let through. Repeat while stopped and playing. Compare a load from a project made elsewhere. Keep the existing runtime fallback for loads.

The [paste entry points](https://github.com/sambanks/octabam/pull/1380) feed a scratch Part to `mw_admit_part` in the UI task. The preview never calls the pickers. FM sets a pick flag and Amiga and Grain rewrite defaults there. SYNTIZ and UNGEMACH treat an already signed track as a reselection. The guard counts their FLEX tracks across the proposed Part, with limits of three and one respectively. Keep the limits in `part_admission.h` in sync with the picker tests when adding a capped machine. A Part may already lack a machine or an effect, or hold more than its CPU or DSP budget. A paste is refused for these only when it makes them worse: a higher total, or a track, voice or effect set that has room today and would lose it. The budgets go in track order, so a lower total alone does not show that.

For the current Part, the frame check combines the change in machine and effect costs, including the first slot of each effect, and applies the current USB factor. It leaves the live bookings, picker messages and wake state alone. Both active and inactive Parts check the per-track CPU allowance, effect qualification and FX1/FX2 eligibility. The DSP preflight checks per-core voices, shared engines, code words, bank floors and committed or pending slot charges. The live allocator still decides placement and fragmentation. Callers with a queue must compose the pending edits before calling the helper. Kits' internal assignments and module-private queues remain outside the three stock hooks.

## Browser paths

The three [Octabam browser patch sites](https://github.com/sambanks/octabam/tree/513012d360f90f28fce428c719ab65cc6372f9db/modules/browse-path-guard) point at bounded builders. The 260-byte buffers include the terminating zero. An oversized result becomes an empty path to avoid opening a valid prefix. The test drives the stock folder copy and both appends together, then calls the two linked formatting operands. It checks adjacent bytes, the original inputs and a successful path after overflow. Only a card test can confirm the browser's error display.

## Separate experiments

```sh
A=sdk/machines/octatrack/module-adapters
python3 -B "$A/usb_audio_package.py" --usb-input --fast-pre --stock "$STOCK" \
  --upstream "$HOME/.cache/modwerk-upstream/elekloader" -o "$BUILD/fast-pre.mwrm"
python3 -B scripts/octatrack-emulator/verify-pre.py
python3 -B "$E/verify_frame_recovery.py" "$DSPBIN"
ELEKLOADER_DSP_ASM="$DSPBIN/dsp_asm" python3 -B "$E/build_core.py" --dev --dsp-loader --site-events \
  --frame-recovery --stock "$STOCK" --upstream "$HOME/.cache/modwerk-upstream/elekloader" --output "$BUILD/recovery"
```

The [USB PRE trial](https://github.com/sambanks/octabam/pull/1515) groups four words per store in the configurable package. Unicorn models BYTEREV through an instruction hook. Compare captured PCM, channel order, ring wrap, disconnection, PRE/POST, Main/Cue, MASTER and full speed on a unit. Release and capture modes refuse this flag.

The [frame recovery probe](https://github.com/sambanks/octabam/pull/1450) runs from A's private P memory. It reserves the last 16 words of the shared receiver tail, checked against the actual staged size. A nonzero sum equal to the sum after CUE for that same bank redirects one join iteration to scratch. Distinct blocks can have equal sums. A zero sum always takes the ordinary join. Measure both cores and capture MAIN and CUE during forced late frames, first use, silence, DC and recovery. No change to the late-entry wait or the idle thresholds. Never flash the experiment.

Compare private [impact reports](../../scripts/octatrack-emulator/README.md) with `node scripts/octatrack-emulator/profile.mjs BEFORE.json AFTER.json --phase NAME --start FIRST --end LAST`. Frame numbers are inclusive. Counts for masks 5 and 6 are emulator instructions. The comparison reports phase-wide coverage separately. Hot PCs describe only the original peak. A narrower interval that excludes that peak has no hot-PC attribution. Bracket transport start, a Part switch, a note start and each USB mode as separate phases.

## SAVE TO NEW

Use disposable copies of both projects. Keep Kits, its edit pool, Scenes and Songbook installed and give each recognizable edits, including a high-numbered arrangement. Keep two project FX mappings. First save a clean copy. Then repeat with dirty edits and a separate control save of those edits. Include unrelated long names, hundreds of unrelated entries and nested samples. Reload both projects before copying them out for comparison. Repeat on a full test volume, with a failed write and across USB Disk Mode. Verify that every original still reloads.

```sh
python3 scripts/octatrack-emulator/project_files.py BEFORE ORIGINAL_AFTER --saved NEW_AFTER
python3 scripts/octatrack-emulator/project_files.py BEFORE ORIGINAL_AFTER --saved NEW_AFTER --expected CONTROL
python3 scripts/octatrack-emulator/project_files.py BEFORE ORIGINAL_AFTER --failed
```

This is a read-only comparison. It checks work and stored copies, Songbook arrangements 9–128 and the FX and machine mapping lines separately from other project settings. The failed-save check covers the original only. Test files model loss and truncation. Actual card errors, USB Disk Mode and reload persistence require a unit. Each owner remains responsible for its files.
