# Digitone II: the development link stack on a unit, 5 December 2026

The development link stack (#1763 link, #1817 keys, #1820 diagnostics, #1821 RAM boot, #1842 loader) on the contributor's Digitone II (@prodbysmolec), OS 1.12, in two sittings on one image: the first without a person at the unit, the second with the developer at the unit for the cases that need a person's YES or NO. It ran on the stack's top head after `base/digitone-ii-next` was merged up through it. This is the session the owner's checklist on #1763 asks for. The earlier records (19 and 20 November) come from builds that still read memory through `mem`. They are kept for their history, but do not qualify this package.

- **Built from:** #1842 at `5a9aa0137`, with `npm run machine:base -- digitone-ii --dev`. The heads then: #1763 `5b4c19ea3`, #1817 `b955b0470`, #1820 `e85be0631`, #1821 `962aed3a4`, #1842 `5a9aa0137`.
- **Package:** the development package `a158dc917c68d70c61d895085da9f6451dafa6c54ee198a27a50dd061a641583` (HELLO base `44f3088784d0a8e7…`, `.run` and `.bss` as built, 18 sites).
- **Image:** linked by Elekloader 0.11.0's patcher to `.syx` `436b2afe93075f937142da2face861bc140b7611729f3e868c1f95afbdabfb1b` (main OS CRC `f0aebc69`) and flashed over USB; the developer pressed YES.
- **The last head builds the same package.** #1842's head `4ef2c9abd` rebuilt `a158dc917c68d70c61d895085da9f6451dafa6c54ee198a27a50dd061a641583` on 5 December. Since `5a9aa0137` only `LINK.md`, the host tool `dn2_link.py` and its test `test_dn2_link.py` changed, then this record and `GOAL.md`: nothing that goes into the base.
- **Test module:** `examples/corner_dot.c`, built with `sdk/runtime/loader/build.py` (module `aee18e5a`, package `ace8db2d…`).
- **Who did what:** the agent sent every request from the host. The developer flashed the image (YES), power-cycled the unit and pressed the keys at UPGRADE OS NOW?. Where a row needs a person at the unit, it says so.

## The fixed steps

The steps of [the test procedure](../TEST_PROCEDURE.md), in its order. The runner has no Digitone II steps yet: `npm run test:procedure -- --base digitone-ii --plan` marks steps 2 to 10 not run, with "Digitone II has no USB link the procedure drives yet". So the steps a tool exists for ran by hand.

| # | Step | Run | What |
| --- | --- | --- | --- |
| 1 | Software checks | run | `npm run check -- --base upstream/base/digitone-ii-next` on each head of the stack, with `sdk:check`, before each push |
| 2 | Beside every other module | not run | `modules:compat` compares the Octatrack's modules only. The base ran alone, with the loader's test module beside it in step 7's place |
| 3 | Name the build | run, by hand | the package and `.syx` above, built from `5a9aa0137`. The runner would want `--package` or `--stock` with `--elemod` |
| 4 | DSP cost model | not run | the cycle scan models the Octatrack's DSP only |
| 5 | Emulator rehearsal | not run | there is no Digitone II emulator rehearsal |
| 6 | Read the unit | run, by hand | `dn2_link.py ident` at the start: `boot 0` (the flashed OS), live set `44f30887…`, no module live |
| 7 | Scripted unit pass | not run as a step | there are no Digitone II cases for the runner. Each PR's own cases ran by hand instead (below) |
| 8 | Soak | not run | there is no soak for the Digitone II. The nearest is the host that sends without reading, 60 s with the pattern playing (below) |
| 9 | Cost on the unit | not run | there is no price tool for the Digitone II. The only load figures are the UI ticks and frame counter read during the floods (below) |
| 10 | Put back | run, by hand | after the RAM boots, a power cycle brought the flashed base back (`boot 0`, its own HELLO); the loader's removal left no module live; the person's YES at the last prompt flashed the same image again, and the base came back armed |
| 11 | Agent by hand | run | screenshots over the link (`screen --png`) of each prompt and page the rows name. Audio: the unit's USB audio during a control flood and during a RAM boot, later the same day (below) |
| 12 | Submitter's own stage | run | the developer flashed, power-cycled, pressed YES and NO at the prompts and saw the unit freeze during the large flood. Listening: chords on this package with Voice Spread sounded good to the developer (below) |

## Run without a person at the unit

| PR | Check | Result |
| --- | --- | --- |
| #1763 | `screen 128` right after boot, before any part 0 | status 4 |
| #1763 | `ident`; `screen --png` | answers; a whole frame, eight parts of one copy |
| #1763 | the old `mem` (0x21) | status 2 |
| #1763 | `screen 64` (not a multiple of 128) | status 4 |
| #1817 | `hold TRK`, then `disarm` | `posted` +1 for the press, +1 for the release, then nothing for 3 s; a key afterwards: status 1, not armed |
| #1820 | `diag --save`, then `parseDeviceLog` | 7,304 bytes, version 2, START read. **The first image paged only 6,148 bytes, and `parseDeviceLog` read nothing.** Fixed in `e85be0631` (LOG pages the whole version 2 image, the records zero). That is why the session runs on this, the second image |
| #1820 | `log` 7304, 7424 (past the end) and 64 (between parts); the last part, 7296 | status 4, 4, 4; 0 |
| #1820 | `freeze 7` with nobody at the panel | a FREEZE incident (10,550 frames). The frame counter went on, 59,297 → 70,152, while the UI ticks moved by 8 |
| #1821 | `ramboot` of the image, four times in a row (three of them from a RAM-booted base) | each `boot 1` with CRC `f0aebc69`, about 30 s each with the upload. `bootdiag`: MWBT and its check word, the marks `4d57001d` and stage 6 (the container copied). On two runs the host tool ended with rtmidi's `InvalidPortError` while it waited after the reset; the RAM boot itself had gone through each time. Fixed in the tool, host only (`19eab8081`) |
| #1821 | a RAM boot whose boot gate fails: the unpacked CRC one bit off | status 0, then `boot 8` (the unpacked image was wrong, so a reset to the flashed OS): the flashed base came back with its own HELLO, and nothing was written |
| #1821 | at UPGRADE OS NOW?, `ramboot` with a container CRC that does not match the staged upload | status 7, and the prompt still waits (screenshot). A correct `ramboot` then answered it from RAM (`boot 1`, about 22 s), with nothing flashed |
| #1821 | the CRC over the full 1.9 MB container | the status 7 reply came after 0.22 s, the OK after 0.39 s. While UPGRADE OS NOW? waits, stock's frame counter already stands still. The sound, measured later on 5 December on a flashed development base that carries this stack and two follow-ups (the reboot, #2685, and the store fix, #2684; its RAM boot code is this stack's): with the pattern playing, the unit's USB audio (inputs 0/1, the main out) recorded on the host had trigs until 3.46 s, and `ramboot` had started the upload, through stock's OS upload path, at 2.9 s. Silence from then until about 30 s, when the unit reset into the RAM-booted OS; the CRC at UPGRADE OS NOW? comes at the end of that silence. Sound again after the RAM boot. So stock stops the sound as soon as an OS upload begins, well before the prompt: nothing plays during the CRC, however long it runs, and the link adds no silence of its own beyond stock's upload |
| #1842 | a trial, rolled back after 5 s | one module live during it, none after |
| #1842 | a trial kept, with `--base` naming the build's `.identity` | kept; `corner_dot`'s 3x3 dot in the screen's corner, which was empty before |
| #1842 | the kept module's removal, kept | none live |
| #1842 | `--base` with another build's identity | refused by the host before anything is sent |
| #1842 | PLAY from the link, then a trial | refused: "unsafe (the unit plays: stop it)" |
| all | a host that sends without reading: 60 s of `ident`, `screen` and `diag` with no input port open, while the pattern played | 67,992 requests, about 1,130 a second. `ident` before: received 132, dropped 0, ticks 2124. After: received 68,126, dropped 60,784, ticks 3947, so 4 answered a tick, and the UI tick kept about 29.4 a second. The frame counter went on, and no incident was logged. `ident` and `screen` answered normally afterwards. **Limit:** macOS's USB MIDI driver keeps draining the endpoint, so this shows the link's load and not USB backpressure, which a Mac host cannot produce |

## With the developer at the unit

The same image, after a power cycle (link armed). Each row's upload is the same `.syx` (`436b2afe…`), so a YES flashes the image already on the unit.

| PR | Check | Result |
| --- | --- | --- |
| #1817 | at UPGRADE OS NOW?, `press YES` and `turn A 3` from the link | status 6 both; `refused` 2, `posted` 0; the prompt still waits (screenshot) |
| #1817 | the person's NO at the prompt | stock restarts (counters back to zero, normal screen, nothing flashed). It did so each time, with and without the link holding a key, so this is stock's answer to NO |
| #1817 | the link holds TRK, the upload, then the person's NO | the same restart; nothing flashed |
| #1817 | the link holds YES through the upload, then `let YES` at the prompt | status 6; `posted` stays 1, `refused` +1; the prompt still waits (screenshot) |
| #1817 | then, at the same prompt with YES still held, `release` | accepted: the YES release is queued (`posted` 2) and taken before stock (`refused` 2); the prompt still waits (screenshot). On 26 November, on a build of #1817 before `5d37e3f2c`, this release started the flash |
| #1817 | then the person's YES | flashed (the same image), the base came back armed |
| #1817 | the link holds TRK, the upload, then the person's YES | flashed, the base came back armed |
| #1817 | after the prompts, `press FUNC`, `press YES`, `hold FUNC` / `let FUNC` on normal screens | accepted, `posted` 6, `refused` 0; with FUNC held the page shows its FUNC labels (screenshot). So YES and FUNC behave normally after the held-back YES release |
| #1820 | `freeze 3` asked every 0.27 s from the moment a person pressed NO on a normal screen | status 5 up to 1.67 s after the press, accepted at 1.93 s: the window is 60 UI ticks, about 2 s, not the 3 s link.c's comment and the guide said (the guide and the tool now say 2 s; link.c's comment follows with its next code change, as it is part of the base's identity) |
| all | a host that queues 3.5 million `ident`/`screen`/`diag` requests in 30 s while the pattern plays | the Mac's MIDI driver delivered all of them (`received` 3,500,597, `dropped` 3,500,578), about 29,000 a second, and the developer saw the unit freeze until they were through: a FREEZE incident of 144,831 frames (96 s). Afterwards the developer said the pattern ran in time again. Audio: not recorded on this run; measured on the 250,000 control instead (two rows down) |
| all | control: 250,000 nine-byte SysEx the link ignores (`MWX`), then 250,000 `ident` requests, the pattern playing | FREEZE 10,069 frames (6.7 s) and 10,207 frames (6.8 s); the link answered again 7.2 s and 6.9 s after the first. So it is stock's MIDI task taking every SysEx before the UI runs, whoever the SysEx is for; the link adds nothing measurable. The first sitting's flood (about 1,130 a second) froze nothing |
| all | audio during a flood, later the same day: the unit's USB audio (inputs 0/1, the main out, 48 kHz) recorded for 22 s, the pattern playing with trigs on steps 1, 5, 9 and 13, and 250,000 nine-byte SysEx the link ignores sent 4 s in. The unit then ran a RAM-booted development base with a store fix (#2684) and Voice Spread; its link is this stack's, the same code | the link answered again 6.4 s after the first. All 37 intervals between trigs were 0.48 to 0.52 s, apart from the pattern's own 1.0 s gap every 8 trigs, the same before, during and after the flood. So the sound and the sequencer go on in time while the UI stands still |

## Listening

The developer listened to four Voice Spread chords on this package linked with Voice Spread (`9ce8ff19`, `.syx` `ef14a48c…`) and said "es hat sich gut angehört" (it sounded good). This stack changes no sound path. Its own sound was not judged apart from that: normal playback during the session, and the flood and RAM boot measurements above.

## Not yet

- **The sound during a loader trial:** not listened to or measured.
- **The 3.5 million flood's own audio:** not recorded. The measurement ran on the 250,000 control.

## Not tested

- The late case at UPGRADE OS NOW? (#1817): a link event stock dispatches after the link gave it up. It is covered by the host test only (`dn2_link_host.c`, a lag before and during the prompt, for a key and a turn).
- A host that stops reading at the USB level (see the first flood's limit above).
- A request over DIN, and long sessions.
