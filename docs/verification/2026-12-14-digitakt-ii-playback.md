# Digitakt II playback reading, 14 December 2026

Development package `8ca944992e2cc7b99973647d4dec6a4fbbb5b609e5d19f5cfc93d9661e920797`, built on `88754d8eb906` with the playback change for OS 1.17. Linked separately with `scripts/link-image.mjs` as DP14, SHA-256 `2c2b2b71e5629a437b92ed3b7eefd395a358994b2ee8acede5e5f082fe1d2246`. The running block has CRC32 `40083d99` and 152,400 bytes. The local build has no hardware qualification.

## Test procedure

`npm run test:procedure -- --base digitakt-ii` passed the host stage with 1,167 SDK test cases executed and 91 skips. The first run could not build Selache with the older compiler on PATH. The successful run used the installed Rust 1.98.1 toolchain. The build was linked and hashed separately after the procedure. The 39 focused link and transfer tests include the local Python reader.

| Step | Result |
|---|---|
| Software and image | Host tests passed. The development controller built and the image linked. |
| Compatibility and DSP cost model | The automated large set and DSP prediction steps cover the Octatrack. |
| Emulator | No scripted Digitakt II rehearsal. |
| Unit, Undo, soak, cost, restoration and listening | No Digitakt II MIDI ports available. No image was sent. |

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
|---|---|---|---|
| Older base | A missing transport flag could look like STOP | Short reply and flags 1 and 5 in the host reader | pass |
| Stopped, playing, stopped | A cached flag could stay set | Release link with the production overlays, stubbed transport and USB, three IDENT requests, feature words 3, 7 and 3 | pass |
| Batch sync while reading status | A feature could replace the display flag or shift a field | Check the low bit, version, CRC, size and end of the 23-word reply on the host | pass |
| RECORD armed, PLAY, recording, STOP | The stock state could differ from what the panel shows | Compare `dt2_link.py ident` on DP14 to the panel in each state | not run, no unit |
| Large set, replacement, refusal, removal, Undo and expired trial | Loader state and status share the link | Check the installed set and progress display during each change, then verify the starting inventory | not run, no unit |

The submitter's listening and persistence checks are pending. Nothing was saved or flashed.
