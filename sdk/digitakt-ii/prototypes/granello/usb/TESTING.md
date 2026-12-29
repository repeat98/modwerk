# Granello USB preview checks

Granello 0.1.0-experimental.1 ran as type 7 on Digitakt II OS 1.17 in Digikit. The development base was built from `codex/dt2-shared-machine-slots` at `1201538b4082a9a847d0b678e504cc4d47f09f14` with `MODWERK_DT2_MACHINE_PREVIEW=2`. The running emulator controller identified as CRC32 `5026e204` (158,948 bytes).

The package built twice byte for byte. It is 25,676 bytes with SHA-256 `661a1c51917681c0769478c375d7e193c31cc91a749568d3eff06dc69f4fee64`.

| Check | Result |
| --- | --- |
| Packaged voice through the SHARC emulator | Both source channels, two tracks, forward/zero/reverse scan, source cursor continuity under POS LFO, native retriggers, two SIZE/POS locks and the unlocked fallback. |
| Four real packages on the shared controller loader | Analog Drums, LOOP, ONESHOT XF and Granello each became ready after their own DSP transfer acknowledgement. Undo of the Granello trial reset only its slot. The two-slot loader refused the Granello package. |
| Paired Digikit scan replay | All four native receivers acknowledged. Track 1 selected type 7 and Granello read a 48,000-frame stereo source from the native sample pool. Both channels had signal during forward scan, freeze and reverse. Double STOP silenced both channels. |
| Paired Digikit sequencer replay | Track 1 remained type 7 with all four slots ready. The native player saw four note starts. The last lock held its POS anchor at about frame 1,200 while the LFO added an offset of about 6,490 frames. Both paired replays finished with zero missing audio blocks, DSP halts or non-finite samples. |
| Short sources at high pitch | The packaged voice preserved stereo on one-, two-, three- and seven-frame samples during reverse scan with spray. Sentinel PCM beyond each source did not appear in the rendered audio. |
| Dense playback in the packaged voice fixture | All 16 stereo tracks reached four overlapping grains at minimum SIZE and maximum DENS, with distinct channel ratios. Stopping track 1 left track 16 playing. The peak was 8,838 emulator instructions for one stereo pair and 141,408 summed across all pairs for one 32-frame block. These counts cover the packaged voices in the standalone fixture. The device test still needs to measure headroom with its mixer, other players and USB active. |

Analog Drums came from [stualtik-bit’s module PR](https://github.com/repeat98/modwerk/pull/2728). LOOP came from the shared base checkout. ONESHOT XF came from the local type 10 build.

The paired test uses a private virtual +Drive seeded with the standard Modwerk saved-set index and the exact four packages. Digikit traps on the shared base’s SHARC cache routine. The paired test models that maintenance with a guarded return in Digikit’s coherent memory. The shared firmware and USB package retain their original code. The voice test executes Granello’s actual packaged bytes. The controller test simulates the DSP acknowledgements and tests Undo. Physical USB transport, hardware cache maintenance, DSP headroom and kit recall remain for the instrument test.

The paired replays used the test PCM assigned through the native project. Granello's note counter and sample addresses came from the packaged DSP's own state. The other three packages were present throughout playback. Their individual sound controls were outside this test.

## Build the matching preview

The base PR owns the slot table and sound-chip memory layout. From the shared SDK checkout, build with your local OS 1.17 file and a private output directory. Once a matching preview exists, rebuild only the Granello package for player changes.

```sh
MODWERK_DT2_MACHINE_PREVIEW=2 npm run machine:base -- digitakt-ii \
  --stock "$DT2_STOCK" --dev --out "$PRIVATE/base"
```

Follow the [Granello build instructions](../README.md#native-usb-preview) from the module checkout. Keep the OS, generated base, virtual +Drive, and dumps private.

## Run the four-package controller test

Set `SHARED_DT2_SDK` to the four-slot Modwerk worktree and `PRIVATE` to the folder holding the four packages. Run from the Granello checkout.

```sh
cc -std=c11 -O1 -Wno-return-type -DRUNTIME_POOL_BYTES=0xa0000 \
  -DMODWERK_DT2_SHARED_MACHINE_SLOTS \
  -I"$SHARED_DT2_SDK/sdk/tests" -I"$SHARED_DT2_SDK/sdk/machines/digitakt-ii/include" \
  -I"$SHARED_DT2_SDK/sdk/runtime/loader" -I"$SHARED_DT2_SDK/sdk/runtime/upload" \
  "$SHARED_DT2_SDK/sdk/runtime/loader/loader.c" "$SHARED_DT2_SDK/sdk/runtime/upload/sha256.c" \
  sdk/digitakt-ii/prototypes/granello/test_usb_set.c -o "$PRIVATE/test-usb-set"
"$PRIVATE/test-usb-set" "$PRIVATE/analog-drums.mwrm" "$PRIVATE/elastic.mwrm" \
  "$PRIVATE/oneshot-xfade.mwrm" "$PRIVATE/granello.mwrm"
```

## Paired panel replay

Generate the two scenario files' entries with `python3.12 -B sdk/digitakt-ii/prototypes/granello/usb/panel_scenarios.py`. Use a private Digikit ready snapshot from the shared preview and a virtual +Drive containing the four packages. The scenarios wait for restore before choosing the machine. On this emulator, the guarded cache adapter is `PM 175640 0abe00000000 was 004000000000` in a separate `--dsp-patch` file. The base firmware itself retains the hardware routine.

The relevant coupled-run readbacks are `--peek 'type=*0x80004704+0xd6:1'`, `--dsp-peek 'ready=0x200c0fc0:16:4'` and `--dsp-peek 'granello=0x200f6e00:256'`. For note counters and the full grain state, collect a local `--dump-dsp` and read each slot's memory from the snapshot. Use the same local OS and sample card at boot and replay.
