# Granello

Granello turns one stereo sample into a playable texture. A held note can stay over one spot, sweep forward or backward, or jump to a different texture on each sequencer step. The experimental USB package runs on the shared Digitakt II machine preview. The desktop reference renders WAV files, and the SHARC fixtures exercise the player in Digikit.

## SRC controls

| Encoder | Control | Behaviour |
| --- | --- | --- |
| A | TUNE | Transposes the sound inside each grain independently of scan speed. |
| B | SCAN | Sweeps the source forward or backward. The center holds the current position. |
| C | SIZE | Sets the length of newly launched grains. Short grains fragment the sound. Long grains retain more of the recording. Supports parameter locks. |
| D | SAMP | Selects a stereo sample from the project pool on the instrument. The desktop renderer takes a WAV path. |
| E | POS | Sets the starting point at the next trig. Turning it during playback moves the origin for new grains and lets existing grains finish. Supports parameter locks. A POS LFO offsets the current origin. |
| F | DENS | Sets grain launch frequency from spaced pulses to continuous overlap. |
| G | SPRAY | Randomizes new grain origins around the current position. Zero gives repeatable origins. |
| H | LEV | Sets the level of both channels. |

SCAN moves the grain origin forward or backward through the sample. Zero freezes the current position. At an endpoint the scan rests there. On Granello’s main SRC page, a fast turn across zero catches the center detent.

On a compatible Digitakt II, hold FUNC + SRC, release FUNC, choose GRANELLO, and press YES. Set AMP for a sustained note and select a sample. Hold a note, scan until you hear a useful texture, then return SCAN to zero. A retrig starts again from POS. Lock POS to four values on four trigs, then add an unlocked trig to hear the track's base position. Try short SIZE and low DENS for a fragment, or longer, denser grains and a slow POS LFO for a pad.

## Native USB preview

The type 7 package uses the Digitakt II’s native sample buffers, sequencer and mixer. It requires the shared four-slot preview (`MODWERK_DT2_MACHINE_PREVIEW=2`) for OS 1.17. The main SRC page shows signed SCAN on B. C and E take the sequencer’s SIZE and POS locks, and the player reads the resolved POS LFO from the native voice. New grains latch their size and start position. The preview schedules grain starts on 32-frame boundaries and keeps four overlapping grains per stereo track.

Set `SHARED_DT2_SDK` to a separate checkout with the shared base patch and `PRIVATE` to an existing output directory outside both checkouts. For the verified SDK revision and the matching base recipe, see [USB preview checks](usb/TESTING.md). Use Python 3.12, Node 24, and the shared SDK's ColdFire toolchain on your PATH. From the Granello checkout, build the package and run the voice fixture with your local Digikit installation and native SHARC library.

```sh
python3.12 -B sdk/digitakt-ii/prototypes/granello/build_usb.py \
  --sdk "$SHARED_DT2_SDK" --out "$PRIVATE/granello.mwrm"

"$DIGIKIT/.venv/bin/python" -B sdk/digitakt-ii/prototypes/granello/test_usb_voice.py \
  --digikit "$DIGIKIT" --native-lib "$SHARC_NATIVE_LIB" "$PRIVATE/granello.mwrm"
```

SCAN is held in RAM by this prototype. POS is the preview’s verified LFO destination. The [test record](usb/TESTING.md) has the package hash, four-package results and remaining instrument checks.

## Audition on a computer

Run from the Modwerk checkout with Python 3 and a C compiler. Use a mono or stereo 16-, 24-, or 32-bit PCM WAV. The output is a new stereo 16-bit WAV at the source rate.

```sh
python3.12 sdk/digitakt-ii/prototypes/granello/render.py input.wav freeze.wav \
  --seconds 6 --position 0.2 --scan 0.18 --freeze-at 2.5 \
  --size-ms 140 --density 1 --spray 0.08

python3.12 sdk/digitakt-ii/prototypes/granello/render.py input.wav steps.wav \
  --seconds 6 --position 0.35 --locks 0.07,0.28,0.52,0.76,base \
  --step-seconds 1.2 --size-ms 100 --density 1 --lfo-hz 0.16 --lfo-depth 0.04
```

The reference uses four overlapping, windowed grains per voice. Grain lengths are 12–240 ms, pitch spans ±48 semitones, and maximum spray spans ±10% of the sample. Shortening SIZE may temporarily fill all four places with older grains, so an onset can be skipped while those grains finish. Individual grains read forward and reflect at sample boundaries, which keeps the frozen texture near an endpoint. Note-off stops launches and lets the active tails finish. A new trig clears those tails and restarts the scan and launch phase at POS.

The desktop sequence exercises lock values and the fallback explicitly. On the instrument, that timing and fallback must come from the stock sequencer. Grain launches are part of the audio voice and run at the selected density while a note plays.

## Reference checks

```sh
granello_test_dir=$(mktemp -d)
cc -std=c17 -Wall -Wextra -Wpedantic -Werror -O1 \
  -fsanitize=address,undefined -fno-sanitize-recover=all \
  sdk/digitakt-ii/prototypes/granello/granello.c \
  sdk/digitakt-ii/prototypes/granello/test_granello.c \
  -lm -o "$granello_test_dir/test_granello"
"$granello_test_dir/test_granello"
cc -std=c17 -Wall -Wextra -Wpedantic -Werror -O1 \
  -fsanitize=address,undefined -fno-sanitize-recover=all \
  sdk/digitakt-ii/prototypes/granello/granello.c \
  sdk/digitakt-ii/prototypes/granello/voice-adapter.c \
  sdk/digitakt-ii/prototypes/granello/test_voice_adapter.c \
  -lm -o "$granello_test_dir/test_voice_adapter"
"$granello_test_dir/test_voice_adapter"
```

The checks cover stereo and level, signed scan and freeze, independent pitch, POS changes during active grains, lock fallback, reproducible spray, grain size and density changes, short samples, note-off, and block scheduling.

## Voice adapter

[`voice-adapter.c`](voice-adapter.c) keeps one state per track and translates playing events into grain spans. A trig replaces the last trig's locks, so an unlocked parameter uses the track value. POS modulation offsets new grains without changing the saved or locked value. A note release lets grains finish and ignores releases for older trigs. The fixture's hard STOP clears only the addressed track.

Selecting a different sample stops the old voice. The next trig reads the new sample. The adapter can use distinct left and right sample addresses or share one mono source. The pool must keep the submitted samples readable through the block and supply a new generation if it replaces a sample at the same address. Event segments can end between any two frames of a 32-frame block.

The SHARC fixture checks the resulting audio for four locked positions and a fifth unlocked trig, STOP halfway through a block, a switch to a mono sample and a second track playing through those changes. The test supplies the sample and event data. The live emulator fixture follows track 1’s native notes and parameter frames. The [USB player](#native-usb-preview) also connects the native sample pool and mixer.

The [Digitakt II SRC mapping](dt2-src.h) uses C's continuous SAMPLE slot 27 for SIZE and E's slot 31 for POS. [The decoder](dt2-src.c) reads the full-resolution frame values for each track, maps them to 12–240 ms and the normalized sample position, and computes the signed POS LFO offset from the same frame’s outgoing DSP position. The scheduler applies the offset to new grains and lets existing grains finish. The stand-in used for the native frame capture still supplies stock PLAY on B.

## Native parameter lock and LFO check

The [ColdFire emulator fixture](test_dt2_frame.py) uses the existing development SAMPLE test machine with Granello's C/E labels. It drives the actual panel and sequencer on OS 1.17, with a read-only subscriber to `ev_frame_params` and a separate read of the packet sent to the DSP. Sampling 144 frames per replay showed the base values, the step 5 lock, a return to the base on the next unlocked trig, and the step 13 lock in that order. The base's frame hook code is unchanged in the fixture.

| Trig | SIZE/POS in `ev_frame_params` (hex) | POS in the DSP packet with LFO enabled (hex) |
| --- | --- | --- |
| Unlocked | `0c00` / `0458` | `0000`–`2be1` |
| Step 5 | `2f00` / `3070` | `33f6`–`55b5` |
| Step 13 | `0400` / `0248` | `0000`–`29d4` |

With LFO depth zero, the DSP packet matched both values from the hook. With the LFO assigned to POS, the values in the hook stayed the same and POS varied in the outgoing packet. The emulator player test feeds the measured step 5 anchor and its outgoing POS through the Digitakt II decoder into the SHARC player. With the optional capture, it replays all 16 observed step 5 POS values. Changing that offset leaves the active grain alone and moves the next grain along the running scan. That recording can be replayed independently of the ColdFire emulator.

```sh
source ~/.modwerk/dev-env.zsh
python3.12 -B sdk/digitakt-ii/prototypes/granello/test_dt2_frame.py \
  --stock "$DT2_STOCK" --panel-drive "$DT2_PANEL_DRIVE" \
  --card "$DT2_TEST_CARD" --out /private/tmp/granello-frame-check
```

Use the Digikit `panel_drive` build and an emulator card with a sample assigned. The script keeps the firmware and emulator captures in the private output directory. Pass `--frame-results /private/tmp/granello-frame-check/lfo-pos.json` to the sound-chip test below to replay the recorded step.

## Live Digitakt II emulator

`test_dt2_live.py` installs the Granello stand-in in a private development image. It uses the actual encoder events, the native sequencer’s note loop, and the same frame’s SIZE/POS hook and outgoing POS. Digikit streams those frames to the Granello scheduler and stereo SHARC kernel during the run. The renderer uses stereo test PCM on track 1. The separate USB package above binds the stock sample pool and mixer.

Use local OS 1.17, a Digikit card with a sample on track 1, and an existing Digikit build with the panel runner and native libraries. The test compiles a private SSI-enabled copy of Digikit’s script example with the existing Rust toolchain. A previously built SSI-enabled runner can be given with `--cf-script`.

```sh
source ~/.modwerk/dev-env.zsh
"$DIGIKIT/.venv/bin/python" -B sdk/digitakt-ii/prototypes/granello/test_dt2_live.py \
  --stock "$DT2_STOCK" --card "$DT2_TEST_CARD" --panel-drive "$DT2_PANEL_DRIVE" \
  --digikit "$DIGIKIT" --native-lib "$SHARC_NATIVE_LIB" --out /private/tmp/granello-live-check
```

The check plays a held note, turns B forward, crosses the center to freeze, then turns it backward. It plays four native trigs and verifies the sequence of base values, locks and fallback. The same incoming frames also feed a reference voice with zero POS modulation. The test compares new grain origins and stereo output, and checks that every continuing grain retains its cursor. The output folder holds the mailbox history, emulator state and private candidate image.

The OS 1.17 run consumed 10,045 consecutive native frames. Four sequencer trigs produced the base SIZE/POS, the step 5 lock, a return to base, and the step 13 lock. On step 5, 882 distinct outgoing POS values passed through the live player with a fixed anchor. The launch origins followed those values and the sounding grains continued from their previous cursors.

## Sound-chip kernel

[`grain-kernel.sharc`](grain-kernel.sharc) accumulates windowed reads from the packed PCM16 format, interpolates the pitch cursor and normalizes overlapping gains. The whole and fractional parts of the cursor are separate so a long sample keeps its fractional pitch resolution. The routines assemble at a caller-supplied address and work on a 32-frame stereo block. Both channels keep their own sample and output buffers and share cursor calculation, window weights and normalization.

Run the fixture with Node 24, a C compiler and the Python environment of a Digikit checkout with its native SHARC emulator library. It uses synthetic samples in a bare core.

```sh
"$DIGIKIT/.venv/bin/python" -B sdk/digitakt-ii/prototypes/granello/test_sharc.py \
  --digikit "$DIGIKIT" --native-lib "$SHARC_NATIVE_LIB"
```

The fixture assembled and ran at two addresses. Across 105 stereo blocks, the SHARC output matched the C reference within `0.00000069` of full scale, including reverse scan, freeze, position changes, release and tails. The busiest block took 7,265 emulator instructions for both channels, down from 12,638 for the previous two mono passes on the same fixture. A separate stress case with four full grains reading across packed words on every frame took 7,863 instructions. These counts cover the mixing routines. The native USB preview includes those bindings. The instrument’s load and playback still need measurement.

## Digitakt II voice entry

[`voice-entry.sharc`](voice-entry.sharc) accepts the documented calling convention for the Digitakt II's per-voice renderer. The fixture submits the C adapter's grain plan for each track. The first call for either side mixes both channels and returns the side requested by the caller. The other side uses the cached mix, even if a different track's call intervenes. Each cache key includes the audio block and the plan revision, so STOP, a replacement plan, and a new block can invalidate old audio.

```sh
"$DIGIKIT/.venv/bin/python" -B sdk/digitakt-ii/prototypes/granello/test_voice_entry.py \
  --digikit "$DIGIKIT" --native-lib "$SHARC_NATIVE_LIB"
```

The fixture checks the call and return registers, both stereo outputs, a mid-block STOP, sample replacement, unrelated tracks, stale plans, and the bounds of the output buffers. In the split-block test, the first side took 8,286 emulator instructions with mixing and the second took 288 using the cache. These measurements cover the fixture. The [USB preview checks](usb/TESTING.md) exercise the native scheduler and playback in the shared slot.
