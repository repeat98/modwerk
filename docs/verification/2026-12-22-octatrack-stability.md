# Octatrack stability and timing trials

The base contains the stock fixes and LFO reload from [Sam Banks' Octabam at 513012d](https://github.com/sambanks/octabam/tree/513012d360f90f28fce428c719ab65cc6372f9db). See [the MIT notice](../../sdk/machines/octatrack/elekloader/stock-fixes/LICENSE.octabam). The relevant changes are [arranger capacity](https://github.com/sambanks/octabam/pull/1265), [Part publication](https://github.com/sambanks/octabam/pull/1498), [timer cancellation](https://github.com/sambanks/octabam/pull/1518) and [LFO reload](https://github.com/sambanks/octabam/pull/1511). The delay scan tries four zero words together and falls back to the existing inclusive ±2,048 test from the first nonzero group. It leaves the quiet period, transfer wait and Tape Echo entry alone.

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

The ColdFire checks unpack the actual linked run. The paste test boots a blank emulated card and calls the linked guard on valid and invalid clips. It compares both the live Part and the source after each call. The two compression policies share the decoder. Only new builds carry the `mw_run_lazy` alias. Their inner section searches 96 previous matches and looks ahead by one byte. Older packages and the outer container keep their original packing. Check the bound pass, including controller rows. The reported slot size excludes the 16-byte outer header.

## What to check on MKI and MKII

- Put a recognizable arrangement on either side of a scratch arrangement. Insert at END and in the middle at 255 and 256 rows, then save and reload all three. Repeat with Arr Rows. The capacity guard alone cannot prove that all 256 rows survive reload.
- Alternate patterns across banks with two different Parts. Check step one, silence overrides and LFO AUTO CHANGE both ways, including designed waves. Repeat with Direct Jump Kyoti. The publication fix covers the stock tick. Direct Jump has a separate path.
- Close tap tempo with FUNC held, reopen it and confirm other popups redraw. Check long quiet delay tails, an opening send and Tape Echo taking over the track.
- Browse a disposable card with nested samples at 259 and 260 bytes including the slash. Use a valid shorter name that matches the prefix of a longer one. The long row must fail without loading the shorter sample. Check preview, load, the current folder and reopening the browser.
- Paste and undo a track, a Part and a FLEX SRC page at a machine limit, with a missing machine, a missing FX, a DSP pick pending and a busy USB stream. On refusal check that the source, destination and undo still work. Repeat while stopped and playing. Compare a load from a project made elsewhere. Keep the existing runtime fallback for loads.

The [paste entry points](https://github.com/sambanks/octabam/pull/1380) feed a scratch Part to `mw_admit_part` in the UI task. The preview never calls the pickers. FM sets a pick flag and Amiga and Grain rewrite defaults there. SYNTIZ and UNGEMACH treat an already signed track as a reselection. The guard counts their FLEX tracks across the proposed Part, with limits of three and one respectively. Keep the limits in `part_admission.h` in sync with the picker tests when adding a capped machine.

For the current Part, the frame check combines the change in machine and effect costs, including the first slot of each effect, and applies the current USB factor. It leaves the live bookings, picker messages and wake state alone. Both active and inactive Parts check the per-track CPU allowance, effect qualification and FX1/FX2 eligibility. The DSP preflight checks per-core voices, shared engines, code words, bank floors and committed or pending slot charges. The live allocator still decides placement and fragmentation. Callers with a queue must compose the pending edits before calling the helper. Kits' internal assignments and module-private queues remain outside the five stock hooks.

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
