# Private Octatrack emulator adapter

`build.py` copies the native checkout's `rtos.cpp` into a new private build folder and changes only its detoured-idle recognition. Imported Octabam files remain exact. It links against the native checkout's existing emulator archives and records their hashes, the compiled inputs and the resulting emulator in `inputs.json`.

The original emulator marks 128 bytes from a detour entry as idle. Modwerk's `status.s` starts with the displaced stock initialization call, which creates the `p1b` task, then initializes its idle counter before entering the loop. Skipping at that entry suppresses task creation; later borrowed calls return main to the stock park. The ABI 7 investigation measured nine tasks created, ten contexts run and a zero saved stack pointer for the absent task. The runtime loader correctly refused site publication as an unknown task state.

`idle-range.h` recognizes the instructions and backward branches of Modwerk's authored idle loop, excluding both initialization instructions. Unknown detours are stepped normally. This changes the emulator alone: the runtime's unknown-task refusal, qualified tester image and hardware behavior are unchanged.

```sh
export PATH="$HOME/.nvm/versions/node/v24.21.0/bin:/opt/homebrew/bin:$PATH"
lockf -k /tmp/modwerk-check.lock python3 -B scripts/octatrack-emulator/build.py   --native "$HOME/.cache/modwerk-upstream/octabam" --out /private/tmp/my-abi7-emulator
```

Build the source recognizer's synthetic regression with a host C++ compiler:

```sh
c++ -std=c++17 scripts/octatrack-emulator/test-idle-range.cpp -o /private/tmp/my-idle-test
/private/tmp/my-idle-test
```

`verify-stock.py --native NATIVE --adapter ADAPTER --stock PRIVATE-MAIN.raw` builds the native RTOS gate with and without the adapted `rtos.cpp`, requires both to pass, and compares their reports byte for byte. Run it under the same lock. The stock MAIN image stays private.

Use the resulting `ot_emu` with `scripts/verify-octatrack-dsp-loader.mjs`'s `sites` scenario. That scenario verifies the kernel task gate, installed site bytes and relocations, the first code bytes and declared stock copies, then restoration of every site's original bytes after removal. It does not establish audio, task timing, hardware safety, physical reboot persistence or qualification of a new base. Those remain owner review and hardware gates.

For a private TEMPLATE card fixture, `run-sites.sh EMULATOR BUILD NEW-OUT CARD PACKAGE [PACKAGE...]` runs sequential install/remove checks in one boot and removes its temporary card and socket. Run it under the shared lock from the repository root with Node 24. Packages and images containing stock data must stay outside Git; the legacy ABI 6 regression is private.

## Local coverage and test impact

The host contracts run without a stock OS. The registry in `scenarios.mjs` pairs each case with an existing `sdk/.../test_*.py::Class.test_method` and lists the source paths it exercises. Run the first command for a quick local check, including from a pre-commit hook. A skipped case fails. The second command checks the registry, trace format and selection rules.

```sh
node scripts/octatrack-emulator/impact.mjs --contracts
node_modules/.bin/vitest run scripts/octatrack-emulator/
```

For private traces, use a separate Octabam checkout at [d8264fd8](https://github.com/sambanks/octabam/tree/d8264fd8a3636d37dd12964023236817c917f857) with matching native archives in `out/emu`. Leave the shared tools on their pin. Use a fresh output directory. Set `BUILD` to a private 1.40C base build with matching `MAIN.raw`, `proofs.json` and `symbols.json`. Rebuild after source changes. The runner checks the image against its proof and measures the supplied binary. It cannot establish that the binary came from the current checkout.

```sh
lockf -k /tmp/modwerk-check.lock python3 -B scripts/octatrack-emulator/build.py \
  --trace --native "$NATIVE" --out "$OUT"
lockf -k /tmp/modwerk-check.lock node scripts/octatrack-emulator/impact.mjs \
  --build "$BUILD" --emulator "$OUT/ot_emu"
```

Use `--mki` for the older panel. Repeat `--case NAME` to select cases. Each gets a fresh boot with no card or runtime packages.

- `repeat` selects USB configuration 1 again with a disk reply unread. `reselect` selects 0 then 1. `recover` gives the command up as a host does after a timeout. `unread` sends 14 commands and reads none of their replies, then recovers. `reset` resets the bus and enumerates. Each checks slots 4–15, 24 tagged replies after each slot and 40 mixed rounds. These exercise reply ordering even when the target reports no media.
- `frames` captures three 120 ms intervals in DSP lockstep, idle and after MIDI Start and Stop. It records frame counts by interrupt mask, samples every 64 instructions in the busiest frame by masks 5 and 6, reads skip and shed counters, and summarizes MAIN and CUE. These are emulated counts. A MIDI message may leave the transport stopped, and a silent boot cannot test audio recovery.

The default runs every selected case, including proposed skips. A failure on a proposed skip prints `SHADOW MISS` and invalidates the previous pass. With `--reuse`, the first run still boots the emulator. Later USB runs can stop after contracts only on a clean checkout with an exact passing record for that revision, build, symbols, emulator, platform and runner. Frames always run. Missing or damaged records, a dirty tree, `--changed elekloader/ep0.c` or `--symbol usbmidi_rx_setcfg_shim` force emulation. Changed proof inputs and previous exact entry hits help order work across builds. A missing hit never grants a skip.

Keep `~/.cache/modwerk-local/octatrack/impact/` private. Reports include post-boot ColdFire instruction addresses, exact base entries, counters and worst-frame samples. A nearby label is a lead only. There is no source-line coverage or package attribution. The runner waits for a complete phase reply and clean exit. This pilot changes no required checks or hardware evidence.

Credit to Em (@emuyia) and [Octabam's coverage work](https://github.com/sambanks/octabam/pull/1439), [frame profiling](https://github.com/sambanks/octabam/pull/1436) and [xynta's USB report](https://github.com/sambanks/octabam/issues/1307).

## For the test procedure

Step 5 of `npm run test:procedure` starts its own session with this build ([TEST_PROCEDURE.md](../../docs/TEST_PROCEDURE.md)). Build it once: `npm run upstream:tools`, then `make setup-mac` (or `make setup-linux`) and `make emu-cf` in `~/.cache/modwerk-upstream/octabam`, then `build.py` as above into a new folder outside Git. When the shared checkout's built archives are older than its source (`build.py` fails to link on `ot::Machine::sr()`, or its `emu-cf` build fails to compile on `setIoExtension`), build a private one instead: `npm run upstream:tools -- --dir DIR --for octatrack`, then `make setup-mac` (or `make setup-linux`) and `make emu-cf` in `DIR/octabam`, then `build.py --native DIR/octabam` (26 November 2026: the shared checkout's 14 October adapter timed out on every upload to a base 0.8.2 twin; the private build took one). Then set `MODWERK_OT_EMU` to its `ot_emu` and `MODWERK_OT_TWIN` to a development twin's build folder ([OCTATRACK_DRIVING.md](../../docs/OCTATRACK_DRIVING.md)) in your shell profile.

**On macOS the DSP cores run in lockstep.** `ot_emu --dsp-rt` cannot start there: its POSIX shared-memory names (`/ot_emu_win_<pid>_<pointer>`) pass the 31-character limit (`shm_open failed`), and with them shortened the frame interrupt still counted 0 frames. So `npm run device:emulator -- --dsp` leaves `--dsp-rt` out on macOS and frames run (10 December 2026, Intel Mac); `--real-time` or `--lockstep` chooses either mode anywhere.

**With `--dsp-ips` or `--ips`, always pass `--dsp-ratio` too, set to dsp-ips / ips.** `ot_emu` reads the three apart. With `--dsp-ips 3000` alone, frames ran at 340 per 100 ms instead of 275, and two runs stopped for good: a false stall (24 December 2026).
