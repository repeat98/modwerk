# Octatrack stability and timing trials

The base contains the stock fixes and LFO reload from [Sam Banks' Octabam at 513012d](https://github.com/sambanks/octabam/tree/513012d360f90f28fce428c719ab65cc6372f9db). See [the MIT notice](../../sdk/machines/octatrack/elekloader/stock-fixes/LICENSE.octabam). The relevant changes are [arranger capacity](https://github.com/sambanks/octabam/pull/1265), [Part publication](https://github.com/sambanks/octabam/pull/1498), [timer cancellation](https://github.com/sambanks/octabam/pull/1518) and [LFO reload](https://github.com/sambanks/octabam/pull/1511). The [lost-clock check](https://github.com/sambanks/octabam/pull/1523) is from `ed57b9c5`. Modwerk reads the last clock byte's time before the timer, so that a byte arriving between the two reads cannot pause playback. The delay scan tries four zero words together and falls back to the existing inclusive ±2,048 test from the first nonzero group. It leaves the quiet period, transfer wait and Tape Echo entry alone.

## Reproduce locally

Use Node 24, the repository toolchain, Unicorn with ColdFire support and the DSP host tools. Keep every output outside Git. Set `STOCK` to your OS 1.40C file, `RAW` to its original MAIN section, `BUILD` to a new private directory, `OT_EMU` to the ot_emu executable and `DSPBIN` to the directory holding `dsp_asm` and `dsp_host`.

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

The base incorporates [sample advance and slide rest](https://github.com/sambanks/octabam/pull/1517) at `e56480b6` and [lock skip and LFO rest](https://github.com/sambanks/octabam/pull/1508) at `1eb9a511`. Both changes are from Sam Banks under the MIT licence above.

To reproduce the comparison, set `PREV` to a private bound build from [92a91fa](https://github.com/repeat98/modwerk/commit/92a91fa625214a4921c49124c3085ce733ff6e2e). Build it with the same OS, layout and toolchain as `BUILD`. Set `NATIVE` to the [Octabam checkout](https://github.com/sambanks/octabam/tree/f7d7290663135ff8bc4ea18aa45d2854a7b332c1) with its native emulator libraries built in `out/emu`. The two builds run in separate processes because the port shares its EMAC state across machines.

```sh
python3 -B scripts/octatrack-emulator/verify-timing.py "$NATIVE" "$PREV" "$BUILD"
```

All 3,800 comparisons passed. These are counts of emulated ColdFire instructions between the same entry and exit addresses, including jumps. The table shows a fixed seed for each case. Instruction costs vary on the processor. A whole-frame measurement on hardware is still needed. The LFO and scene rows are from 24 December, against the same source without the detours.

| Work in the measured region | Previous beta | New beta |
| --- | ---: | ---: |
| 16 samples at 1×, forward or reverse | 150 | 20 |
| Eight tracks without slides | 1,898 | 386 |
| Four tracks with slides | 1,898 | 1,186 |
| Eight tracks with slides | 1,898 | 1,986 |
| Empty restore mask and lock record | 751 | 65 |
| Full restore mask and all 32 locks set | 1,328 | 1,341 |
| No scene locks | 2,272 | 288 |
| Scene locks on four tracks | 2,355 | 1,439 |
| Scene locks on all eight tracks | 2,379 | 2,539 |
| 24 live-mode LFOs at zero depth | 2,727 | 1,797 |
| 12 of 24 at zero depth, one in five EXP or iEXP | 2,766 | 2,449 |
| All 24 active | 2,766 | 2,862 |
| All 24 at zero depth with HOLD | 2,723 | 3,191 |
| All 24 at zero depth with EXP and iEXP | 2,985 | 3,153 |
| All 24 at zero depth with a depth subscriber | 2,871 | 1,852 |

- Sample advance combines equal 32-bit step and period when the remainder is in range. The tests cover forward and reverse, position wrap, unequal rates, high words, fractional remainders and nonpositive counts.
- Slides skip only a completely empty 32-byte record. Locks check restore and apply separately. The comparison includes registers, status flags and the affected memory for samples, slides and locks.
- Scene rest skips the blend between scene A and B for a track that neither scene locks. The comparison covers random locks, each scene mute, values of either sign, 8 KB of working memory and the stack. With a scene muted stock takes another path and nothing changes.
- The LFO phase, restart and fractional advance still run. At depth zero the output scratch may differ until the next live evaluation. The test runs the image's own TRIG modes for 12 frames at depth zero and 12 with the depth raised. It compares destinations, phase and fraction in every frame and the output once the depth is up. RND, EXP, iEXP, module waves such as Deja Vu's, HOLD and contributed destinations keep all their calls: EXP and iEXP decay their own last output, so a skipped call plays a wrong value until the next trig. If WAVE or TRIG changes while an LFO rests at depth zero, EXP, iEXP and HOLD can start from an older output than stock's until the next trig or, for EXP and iEXP, the next cycle. With a registered depth handler only track 1's LFO 3 keeps its call at depth zero, once a frame. FM Synth counts its clock there. The subscriber fixture exercises the dispatcher with an empty callback entry. The shortcut rejoins after the entire Modwerk destination hook.
- On the bound 0.8.11 build the container fell from 851,356 to 845,756 of 851,712 bytes. Free space grew from 356 to 5,956 bytes after adding the six detours. The boot decoder is unchanged. The native and browser packers produced identical images and agreed on 128 synthetic streams, including offsets around 3,328 and 65,536.

## What to check on MKI and MKII

- Compare the two builds at 1×, pitched and reversed on eight tracks. Measure frame time and listen for glitches first on an empty pattern, then with slides and locks on every step. Clear the locks and check the Part values return.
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
