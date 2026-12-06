# PERL · testing (draft, 5 December 2026)

This draft is the Sprint 10 candidate of a private prototype. `python3 -B test_host.py` runs the controller test and the audio reference. Emulator captures, recordings and images built from stock firmware stay on the author's computer: only their SHA-256 and JSON receipts are here.

Every line below says what was observed and where. Nothing in this draft has PASS_HARDWARE.

**Version 0.2.0-experimental (this draft) is not tested on a unit.** Its code ran only in the emulator and on the host bench as listed. The hardware listening below was on an earlier private image (revision `40c10d68e`).

## Results

| Level | Test and result |
|---|---|
| PASS_HOST | C11 with UndefinedBehaviorSanitizer: 1, 2, 30, 60 and 120 s, three curves, extremes, monotonicity, reversals, out-of-range input, eight states and isolation. A 416-byte bench on the host. The test clock counts samples and does not read BPM. |
| PASS_HOST | RMS response at minimum resonance: LP 10 Hz 0.924492 and 5 kHz 0.0000449; HP 100 Hz 0.0000108 and 20 kHz 0.907180. At maximum resonance 0.518887 / 0.0000224 and 0.0000053 / 0.524674. Floating-point TPT reference. |
| PASS_DSP | Gain: 262,144 signed words checked, 10 P words, 114 instructions per 16 stereo frames. VOL LINEAR on its own: 35 P words, 7 X words per track, observed peak 422 instructions per 16 stereo frames. A reversal of a 120 s command at frame 3,200,048. |
| PASS_DSP | Filter and mix: 30 + 17 P words, 1,094 instructions per 16 stereo frames per track; 5 state words per channel, 5 coefficients per block. Six mode/type combinations compared with an integer oracle on impulse, noise, silence and reversals. |
| PASS_DSP | PERL VOL's output fed into stock SPRING REV on both ROMs A/B. Input zero after 44,100 frames; tail peak 8,743 Q23 units on both cores. The series link is made by the bench. |
| PASS_EMULATOR | Native ColdFire run of the controller test on stock MAIN, reply 0x5045524c, 4,842-byte fixture. Covers eight tracks, reversal, SETUP controls and exclusion conditions. |
| PASS_EMULATOR | Current Modwerk base and core-ot with the UI linked in. Gestures replayed on the panel bus: F sets FADE, SCENE gives XVOL back, FUNC+AMP and a press on F open PERL SETUP, C changes mode, NO returns to the panel. Images rebuilt from UART output (kept private). |
| BLOCKED | One test from the gesture to the project's PCM, a composable pre-FX insert and the command transport to both DSPs. The stock parameter copy is rewritten every frame and has no verified independent gain contract. |
| NOT_TESTED | Full stock/inactive-module null test during playback, Part/pattern changes and START SILENT, project save/reopen, retrigger with Flex and Static, STOP/restart, other machine types, simultaneous FX and automation. MIDI and master exclusions are tested in the controller. |
| NOT_TESTED | Worst case with four active tracks per core, hardware cycles, allocatable physical memory, command latency and listening to reversals on the unit. |

## Hardware reference

The hardware revision in the manifest is the Sprint 09.1 reference, `40c10d68e`. On boot 94 (4 Dec 2026) the author heard HP OUT/IN, T5 staying independent, an audible change with LP RES 3 and a small step during LP IN. The cold rollback matched the preflight byte for byte. The Sprint 10 MAIN (SHA-256 `32e0b6ead0b25f42365fe0054a2af14944dec8d80a31729769981d1df990f006`) needs its own physical qualification; its tests count as development only.

## Reproducing

Open `sdk/drafts/perl`. You need the ColdFire toolchain, the upstream tools (`npm run upstream:tools`), a stock 1.40C SysEx you own, and an ot_emu MKII binary. Output folders for UI tests must be new.

```sh
export LAB="/path/to/your/lab"            # holds python/ and upstream/
export PY="$LAB/python/bin/python" PYTHONPATH="$LAB/upstream/elekloader"
export ELEKLOADER_CROSS=m68k-elf-
export STOCK="/path/to/OCTATRACK_OS1.40C.syx"
export EMU="/path/to/ot_emu"
export OCTABAM="$LAB/upstream/octabam" DSP56300="/path/to/dsp56300" DSP_HOST="$DSP56300/build/source/dsp_host/dsp_host"
export OUT="$(mktemp -d)" REPO="$(git rev-parse --show-toplevel)"
export MAIN="$OUT/stock.raw"
"$PY" -c 'import os,pathlib; from elekloader import formats; p,d,r=formats.load(os.environ["STOCK"]); pathlib.Path(os.environ["MAIN"]).write_bytes(formats.main_image(p,d))'
cc -std=c11 -O2 -Wall -Wextra -Werror -fsanitize=undefined audio.c perl.c test.c -o "$OUT/test"
"$OUT/test"
sh verify-dsp.sh
"$PY" stock_tail.py "$MAIN"
"$PY" cf_probe.py "$EMU" "$MAIN" --capture "$OUT/setup-T7.png"
"$PY" ui_image.py "$STOCK" "$PYTHONPATH/mods/core-ot" "$OUT/core.raw"
"$PY" capture_panel.py "$EMU" "$OUT/core.raw" "$OUT/panel"
"$PY" audition.py "$OUT/pad.wav"
# Optional stereo PCM16 input at 44100 Hz
"$PY" audition.py "$OUT/stem-perl.wav" --input "/path/to/stem.wav" --mode PERL --hp --duration 30 --reverse-at 12
```

To link against the current Modwerk base, use Node 24 and generate its local index in the checkout:

```sh
(cd "$REPO" && node scripts/module-changelogs.mjs --write)
"$PY" ui_image.py "$STOCK" "$REPO/src/engine/assets/octatrack-base.elemod" "$OUT/modwerk.raw"
"$PY" capture_panel.py "$EMU" "$OUT/modwerk.raw" "$OUT/panel-modwerk"
```

Verified stock: SysEx SHA-256 0a8d2d2b35c2cc78fa338576adc1af0cbc094cef973255103165c73edd87f2b6; MAIN 164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e. The render runs real assembly in the interpreter with control tables prepared on the host. Per-block counts leave out the integration, transfers, other effects and the dispatcher. Whether a click is perceived is still to be heard.

The module check, from the checkout root:

```sh
PATH="$LAB/python/bin:$PATH" npm run module:doctor -- --draft perl
```

The two interaction checks of Sprint 10:

```sh
cc -std=c11 -Wall -Wextra -Werror -I. sprint10/panel_test.c perl.c panel.c -o "$OUT/perl10-panel" && "$OUT/perl10-panel"
cc -std=c11 -Wall -Wextra -Werror -I. sprint10/resolved_lock_demo.c perl.c -o "$OUT/perl10-lock" && "$OUT/perl10-lock"
```

## Linking with the two bases (emulator)

With the **current Modwerk base** (core 1.0.0-modwerk-dev.1) and PERL 0.1, boot, AMP MAIN, SCENE, SETUP and leaving with NO all complete; MAIN SHA-256 12abf08e2ee9421d791a5d6740e74b4cb84c61ef81bff5b2f1634e896289700d. On core-ot 0.3.1 the same sequence passes with MAIN fc6d78f513a5a5d855e0b6d07db412cbee358caefc9d6c0b4033e3e3660182a3. Receipts: `captures/capture.json` and `captures/core-ot.json`. The AMP MAIN and PERL SETUP images stay private (rights in the stock UI not cleared); only their SHA-256 are here. The first attempt on the Modwerk base stopped in the decoder at 0x40110020; using the official packRun after linking fixes it.

The panel uses the stock counter 0x46104cf8, advanced by 16 at 0x4000d92c. The host test checks that catching up time between panel events gives the same values, phase and remainder as advancing sample by sample, for every curve over 120 s. It can also catch up a long gap with 24 iterations per active track.

## The transient AMP record bench (a path PERL does not use)

With the variables above and a local template project, octabam's stock generator builds eight Flex tracks with distinct stereo frequencies. Private musical data and card images are not in the repository.

```sh
export TEMPLATE="/path/to/a/template/project"
"$PY" "$LAB/upstream/octabam/tools/harness/usb_sig_project.py" --source "$TEMPLATE" --out "$OUT/sig"
PYTHONPATH="$LAB/upstream/octabam/tools/emu" "$PY" -c 'from pathlib import Path; import os,emu_card; w=Path(os.environ["OUT"]); p=w/"sig"; a=[str(f)+":"+str(f.relative_to(p)) for f in (p/"AUDIO").rglob("*.wav")]; (w/"sig.img").write_bytes(emu_card.stage_project(p,"PERL","SIGNAL",tree=w/"stage",audio=a)[0])'
for shift in 0 1 2; do
  "$PY" probe_gain.py "$MAIN" "$OUT/probe-$shift.step" --offset 10 --shift "$shift"
  "$EMU" --image "$MAIN" --mkii --card "$OUT/sig.img" --mount --set PERL --project SIGNAL --dsp --frame --sequencer --frames 4500 --internal-clock --step "$(cat "$OUT/probe-$shift.step")" --step "4400:dump:0x427f0100,4=$OUT/counter-$shift.bin" --audio-out "$OUT/scale-$shift" >"$OUT/run-$shift.log" 2>&1
done
"$PY" measure_probe.py "$OUT/scale-0_core0.wav" "$OUT/scale-1_core0.wav"
"$PY" measure_probe.py "$OUT/scale-0_core0.wav" "$OUT/scale-2_core0.wav"
```

**Result on T1.** Stock, the unity control and halving or quartering the +10 word all gave the same non-silent WAV (819,727 frames, eight slots). In a second, instrumented pass, the half-value probes at +6 and +10 ran **4,423 times** by block 4,400 in both cases, and the files were again byte-identical to the baseline (SHA-256 bd30687ae375756f9b51d89143d137975200558095609d3608870d856b4ef6ee). Writing at 0x4000cf4a did not give the requested gain in the captured mix, for the project and write site tried. Data in `evidence/transient-gain.json`; for the other variant use `--offset 6`. An earlier attempt with code appended to the stock MAIN stopped before the project loaded, so the reproducible test loads the probe into the emulator's scratch memory after the load.

## MKII acceptance, after emulator qualification

1. Before building a candidate: prove the AMP → audio path on both cores, show stock equivalence with PERL inactive and measure the maximum load with four tracks per core. Check that an enabled native SETUP descriptor keeps control of F.
2. Identify the installed OS and the firmware to return to, check current backups of the card and projects and the recovery procedure. Agree the controlled test with the unit's owner.
3. Try T1, T5 and a normal T8, then T8 as master and MIDI. Use Flex/Static, a stereo pad, an asymmetric source and long delays/reverbs. Record dry, wet and the stock baseline, also after an unmute.
4. Try 1 and 120 s, reversals, tempo change, SCENE, p-locks, LFOs, Part/pattern changes, retrigger, STOP and reload. Accept only with data, listening and a check of the return to the starting configuration.

## Earlier sprints

Development records, in Italian: [Sprint 02](sprint02/SPRINT02.md) (why the first WAVs were identical; pre-FX PCM gain on both DSPs), [Sprint 03](sprint03/SPRINT03.md) (absolute timing over six boots, ring/ESAI comparison, PCM on eight tracks), [Sprint 04](sprint04/TESTING.md) (resident tests without a slot, queue and F gestures; comparison with stock from boot still open). Their WAV recordings are not in the repository.
