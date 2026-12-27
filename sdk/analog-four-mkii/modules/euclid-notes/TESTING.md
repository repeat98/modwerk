# Scale Loom testing

## A4B2 · 0.2.4-experimental on the merged Modwerk base

The web builder links the unchanged Scale Loom package with the source-built Modwerk A4 base (`b687298c927868a11f16eb6a627b46d0d03d45fa90f31c270a11abd3256f3d09`). The site-built A4B2 image has SHA-256 `fe3d7ec78a48486eb1f3ee1cb4d997d32d9789e83b9fb0c113279fa0a3fc62a3`. Its decoded main image matches the command-line link, and the builder preserves the SL18 storage lock.

The exact site-built image passed the native analog-emu tests for generation, pitch reroll, Undo, repeatability, other-track isolation and the playback, recording, manual-edit and pattern-change guards. The combined build reserves 58,784 of 131,072 shared bytes. Scale Loom adds 15,312 bytes to the linked base, including overhead, and uses 48 bytes of project storage.

Ran `npm run test:procedure -- euclid-notes --no-unit --package <local A4B2.syx>` against the merged base. Software checks passed and the procedure recorded the image hash. The procedure has no A4 hardware transport, scripted emulator rehearsal, soak or CPU cost step. The separate emulator checks are recorded above.

The author reported that the exact combined A4B2 image worked on their Analog Four MKII on OS 1.56 after being asked to verify Generate, pitch reroll, Undo and project save and reload. The author gave an overall result without separate observations for each action. The author also tested A4B1, the site-built base-only image. The reports below apply to earlier module builds.

## SL16 · 0.2.4-experimental

Image SHA-256 `6a9173aaee865610b34e1b6168d8138684433b1cd08d760a04563176dfa8be7f`. Package SHA-256 `a2c83c9286ee94f80ac8dd1ac2ea26146d5a0fbd426d130b635fd8a6fe941ba0`. Source SHA-256 `0e5f4a94457ddc5931845c72bc3d78ee9df59dca6c3ac60153cea669f6d68d05`. The module uses 15,285 bytes of shared mod memory and 48 bytes of project storage.

The host suite verified SCALE-only pitch reroll, preservation of the velocity random stream and HOLD/JUMP behavior. On exact SL16, a second clockwise J turn rewrote only the native pitch bytes for the generated hits. Trig positions, velocities, gates, rests and all other track bytes were preserved. Reroll also respected HOLD 2 and JUMP 4 with the last-to-first interval, while keeping the original rhythm after HITS was changed.

Clockwise J refused to reroll during play or recording, in FIXED mode, after a stock note edit, after adding a stock parameter lock, and after a pattern change. Counterclockwise J still removed the rerolled generation. The existing generation and Undo suite passed. Cold boot restored all four track settings from a copy of the previous emulator card.

On November 28 the developer reported that Generate/reroll and Undo appeared to work on their A4 MKII. After a stock manual length edit to the first trig, turning J displayed CLEAR NOTES or NO UNDO. The developer also reported difficulty using Reset. The exact SL16 emulator reproduced both J messages after changing only the first native gate. Clockwise D on VARY displayed RESET and changed the generator LEN from 3/4 to 1/2 without changing any native trigs, including the edited gate. After stock Clear Track, Generate wrote four new half-step gates. Knob D behavior on physical hardware remains unconfirmed.

On November 28, module author dylthom reported successful project save and reload on their Analog Four MKII running SL16 after the requested two-track check of generated notes and per-track settings. This is author-reported hardware evidence. The report did not list the exact control values or separately describe the reboot step.

The release recipe uses the SDK’s standard ColdFire target. The source-only module export SHA-256 is `36ecb6bd5fb25daa63a1dbffd059be0815d8b1d1f128c0288a5c7bcdc54c173d`. The SDK export and the private package both linked to a byte-identical SL16 image; the build flags and source fingerprint changed while the hardware-tested firmware image stayed identical.

### Test procedure for SL18 on November 28

Ran `npm run test:procedure -- euclid-notes --no-unit --package <local SL18.syx>` against the combined A4 site preview and Scale Loom package pins. SL18 SHA-256 `002d2a2e9d37b2e624cd6ec0a32e032968ae495e2cf1704b37224ac4fa502470`. The first run, on SL16 against main before the package pins, stopped at the browser builder check.

| Procedure step | Result |
| --- | --- |
| 1. Software checks | Passed. The doctor confirmed the OS 1.56 site package pin. |
| 2. Beside every other module | Not run by the procedure. Its cross-module check is Octatrack-only. The site builder linked Scale Loom with the published A4 core. |
| 3. Name the build | Passed. The procedure recorded the exact SL18 image hash. |
| 4. DSP cost model | Not run. The DSP cycle scan is Octatrack-only. |
| 5. Emulator rehearsal | Not run by the procedure. The separate Analog Four emulator run passed the native generation and Undo suite and read the prior project. |
| 6, 7, 10. Read, scripted test, restore | Not run by the procedure. It has no A4 USB adapter. |
| 8, 9. Soak and CPU cost | Not run. The procedure has no A4 soak or on-unit CPU measurement. |
| 11. Agent by hand | Not run on hardware in this procedure. UI captures and checks were made in the emulator. |
| 12. Submitter's stage | The author reported that SL18 worked on their hardware. The author did not enumerate individual checks. |

Modwerk's site builder loaded the two pinned packages using its shipped service and reproduced the SL18 decoded main image. The linked build reserves 59,448 of 131,072 shared bytes, including core 0.5. Scale Loom adds 15,312 bytes to the core-only footprint, including link overhead, and reserves 48 bytes of project storage.

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| Edit a native gate | Reroll or Undo could discard the edit | Change the first trig's gate and turn J both ways | Passed in the emulator and as reported on the unit |
| Add a native parameter lock | A stock lock can exist separately from the note record | Add a lock to a generated note and turn J both ways | Passed in the emulator. Not run on the unit |
| Switch patterns or use J during playback | An audition action could modify a different or playing pattern | Turn J after pattern changes and during play or record | Passed in the emulator. Not run on the unit |
| Reroll with HOLD and JUMP | A new melody could alter the rhythm or break the loop interval | Compare the native hit fields before and after reroll | Passed in the emulator |
| Save and reload separate track settings | Notes or generator settings could be lost | Save and reload after giving T1 and T2 different settings | Passed as reported on the unit. Cold boot was verified in the emulator |

### Released core comparison for Scale Loom 0.2.4-experimental

The same stock-free Scale Loom export built and passed the full native emulator generation suite with both released A4 cores. Both emulator cold boots read the same test project as SL16 and restored all four per-track generator settings and all six native track records. Both links preserved the SL16 storage lockfile.

- **Core 0.5, SL18.** Elekloader and current Modwerk both linked the unmodified published core. Their decoded main firmware matched byte for byte (SHA-256 `c192fad95de52e1621cff18a9f357035be836fca078684dbe8b0ea8e78cea7d2`). The Elekloader image used for the emulator tests has SHA-256 `002d2a2e9d37b2e624cd6ec0a32e032968ae495e2cf1704b37224ac4fa502470`. The separately packed Modwerk image has SHA-256 `4aecbc81522e84b97ddda780974e22e6f52451116e2bc141bff705013eec3062`. Core 0.5 package SHA-256 `f2473c7fb8de3c16a9113a371cf6e3e50bf87f34792effd0d344d94dda615235`.
- **Core 0.9, SL17.** Elekloader linked an emulator-tested image, SHA-256 `c6faf5646de34ba8dfb48b9a3a33ddccdcf8e713bf32e799999929b31ce7d451`. Current Modwerk rejected the released core package's `std` field, so 0.9 requires a separate linker update for Modwerk.

SL18 is the candidate for an A4 package pin using current Modwerk. The author, dylthom, subsequently reported that the SL18 candidate worked on their Analog Four MKII. This is an author-reported hardware result. The report did not enumerate the checks run on SL18. The earlier per-feature hardware observations apply to SL16, and SL17 was tested in the emulator.

## SL15 · 0.2.3-experimental

Image SHA-256 `1c8663406db51a199f180d1e9cb00ce8f74add91547d49d97ae39e314437f35f`. Package SHA-256 `75afb6bec70e6257d9dad3d1915ca40b3b1f0e1408cd56c41ae89384aed92ee8`. Source SHA-256 `7a7d199277f4934c747cdadcab828fa200f62c010df9e3a9938c8a514b6163e0`. The module uses 14,485 bytes of shared mod memory and 48 bytes of project storage.

Host tests checked every supported scale and JUMP limit across one to 64 pitch groups, including the last-to-first interval. On exact SL15, JUMP 4 kept the four generated C-major pitches within four semitones, including the wrap. Existing generation, rhythm fitting, accents, gates, copy/reset, and track guards passed.

VARY showed J- UNDO after Generate. Turning J counterclockwise removed the four generated trigs and preserved all other steps and tracks. Undo refused during playback or recording and worked after stopping. It refused after a stock held-trig note edit, after adding a real parameter lock without changing the raw track record, and after switching A01 to A02 and back. A lock-only trig created through the stock panel produced CLEAR LOCKS with no writes when Generate was attempted. An edited note track showed CLEAR NOTES. Cold boot from the previous emulator project restored the four saved generator settings. Physical testing is pending.

## SL14 · 0.2.2-experimental

Image SHA-256 `f33524c5b82eb5ca422647e61c5276f25d2a51bf2eb85fc646e180f27c03221f`. Package SHA-256 `f54b1e9da357d37ea5296e63c40d3e0c5b25e64ea46b80f84064267b082693f8`. Source SHA-256 `c5b2a0c87327c703511aba9493018f6d63f8ae6648ddb1e56bea859d80d62e98`. The module uses 12,411 bytes of shared mod memory and 48 bytes of project storage.

The host tests verified that JUMP can draw all valid neighbors, skips the previous pitch when possible, and repeats when no other pitch is reachable. STR moved one point per single detent and two points per detent on batched turns. On exact SL14, the accelerated STR turns produced native velocities 100, 108, 100 and 108, and JUMP 4 produced distinct successive notes in C major within four semitones.

In the exact emulator build, stock Scale Setup shortened T1 to eight steps with HITS 20 and ROT 31 selected. LOOM showed `20>8` and `31>7`. Native generation wrote eight trigs. After restoring 64 steps with the stock menu, generation wrote 20 hits at rotation 31. The other five tracks matched their respective pre-generation records. A cold boot with a copy of the previous emulator project restored the same controls on all four synth tracks. Physical testing is pending.

## SL13 · 0.2.1-experimental

Image SHA-256 `5a2a878575f7803457db175ef32d71284819ca7f71e85cc4db69dc6b67cef3b0`. Package SHA-256 `5e641a996aa92ac33c673800298caf51a66dbb05a3ac58f9ffb877fc307639a5`. Source SHA-256 `423cee2b64bc065d561947b41732eb51d95e1d8645df909dee0f57c63782eb88`. The module uses 12,097 bytes of shared mod memory and 48 bytes of project storage.

The host suite and exact SL13 generation probe passed. LOOM shows STEPS in the header and STR under knob B. VARY shows JUMP under knob I in SCALE mode and NOTE in FIXED mode. The host test confirmed that switching pitch modes preserves both values. The emulator wrote eight-point accents, constrained scale pitches to one-semitone jumps, and wrote MIDI 61 in FIXED mode. The stock NOTE page appeared on a single NOTE press from VARY, and two more presses brought LOOM back. Existing native generation and write guard regressions passed.

SL13 reused SL12's byte-identical storage layout. A cold boot on a copy of the disposable card saved in SL12 restored all four synth-track preference records, including STR 17 and JUMP 3 on T1 and MIDI note 61 and 3/4-step gates on T2. Physical testing is pending.

## SL12 · 0.2.0-experimental

Image SHA-256 `3504a0734ddc153c10da73a7818d21fd9679cb60fa720457663647e2f8ab0ab6`. Package SHA-256 `df2dfc8dda938759e5dfb3c4d0d95224879ad3437186b674f4d2ca3273556b52`. Source SHA-256 `597b4577522a3444a2cd1efadfcb78c20ca510016e76a6cf42d62b8b18baa323`. The static module uses 12,211 bytes of shared mod memory and 48 bytes of core project storage.

The host suite and exact SL12 generation probe passed. On SHAPE, STR 8 and ACC 2 produced native velocities 100, 108, 100 and 108. With JUMP 1, successive pitches stayed within one semitone and in the selected scale. The generation probe also checked the native hit layout, other-track isolation, velocity bounds, copy/reset and the write guards.

On a disposable emulator card, stock Save Project As wrote project 003. T1 had HITS 5, ACC 2, STR 17 and JUMP 3. T2 used FIXED MIDI 61 and 3/4-step gates. After resetting T2 without saving, stock Load Project with confirmation restored both tracks' distinct preferences. The emulated power-off handler wrote 4,032 sectors and a valid state slot. A fresh cold boot from that card restored the same controls for all four synth tracks, with defaults on T3 and T4. Physical testing is pending.

## SL11 · 0.1.9-experimental

Image SHA-256 `803ac22397396cbfeb2438defda44158f5adfc58250bce5c97d940ccbc897101`. Package SHA-256 `7d441a1870f26855e2a579060afcc121002f75b076c338aff8f0efe4c79c2593`. Source SHA-256 `2cba5f302c02e89347cd98386c483c2838d089ce06b0f11cec9423b33b190963`. The static module uses 10,857 bytes of shared mod memory.

With ACC and HOLD both set to 2, exact SL11 generated pitch pairs from the chosen scale and velocities 100, 124, 100 and 124. Random velocity stayed within 80–120, with the accents at 120. The other tracks matched their baseline. The renderer test verified marks at steps 1, 17, 33 and 49. The host suite verified copying, resetting and round-tripping the settings and caught an older validation bug that read rotation and length as octave fields. The RAM package compiled and passed the instruction check. Physical testing is pending.

## SL10 · 0.1.8-experimental

Image SHA-256 `e2bd5c4befcdd3bd65f8fbffbc0c5e741fdd3f1b94129f8caedf4af90490965b`. Package SHA-256 `43414901f5972d10fc234f98358a9104489801add0d95a634efa5fcd316ca44a`. Source SHA-256 `48c7b2f6d0bd8aa0514fc5f413cbe9b581fc263f4fc8b55e64c89ed6c33649b2`. The static module uses 10,416 bytes of shared mod memory.

Host checks verified reset defaults while preserving an eight-step destination and keeping the source settings intact. On exact SL10, turning RESET on VARY immediately after generating on T2 preserved all six native track records. After stock Clear Track on T2, Generate produced four unrotated hits with pitches in C major, velocity 100 and half-step gates. The other five tracks were unchanged. Copy, LEN, fixed pitch, HITS/ROT, stock clear and guard regressions passed. The RAM package compiled and passed the instruction check. Physical testing is pending.

## SL09 · 0.1.7-experimental

Image SHA-256 `69ae3e7a5be7213eb5159ec0797d96d0fe2a2b62bdf6fb9c76022de44151b21f`. Package SHA-256 `aa51b46628da30e11fc03d23f9430b40cf95325f06a44f71f09925544f261ab5`. Source SHA-256 `1cb90ead3328e4f956717a2002fd4f7fcab7c4734e1ef40e08fd6eba07d3ba93`. The static module uses 10,302 bytes of shared mod memory.

Host checks verified the destination length clamp and rotation wrap, transfer of fixed pitch and gate length, and separate random streams. On exact SL09, FROM T1 and COPY on VARY showed COPIED on T2 and all six native track records matched their pre-copy values. After clearing T2 through the stock panel, Generate produced five hits rotated by one with MIDI note 61 and 3/4 gates. The other tracks matched their original records. LEN, fixed pitch, HITS/ROT, stock clear and guard regressions also passed. Physical testing is pending.

## SL08 · 0.1.6-experimental

Image SHA-256 `d008ca525ef24b50086a806daef371e76a8e17bada0cbb77703bbe77616f86ed`. Package SHA-256 `07f0deb4fd0b57c04a160bb2d355817e9f5599d6e1d89ae717c8a9ce2b1d231a`. Source SHA-256 `7915bcfec72001f5e2586a3411f176fefe26ea362df962ad1921fc60d9fd2e50`. The static module uses 10,204 bytes of shared mod memory.

Host checks covered fixed mode, returning to scale mode, retained pitch random state, and reading earlier snapshots. On exact SL08, VARY's E and I encoders selected FIXED and MIDI 61. Generate wrote MIDI 61 to all four native hits, even with C major selected on LOOM. Hit positions, velocity and gates matched the scale-mode reference, and rests and the other tracks stayed intact. LEN, HITS/ROT, stock clear and guard regressions also passed. Physical testing is pending.

## SL07 · 0.1.5-experimental

Image SHA-256 `0acac8cc8ea80033e2d5bec963c037d7b269135c08772ac103538ed3e440fa45`. Package SHA-256 `0ceeeec21bdc654adc6c61ff63bdfa74fd60701d5c146e794e47839e461d6e6e`. Source SHA-256 `3d6a3da62b79f2e7ef7f3f197cc61504e1ad38c717f3483e55b1d6e8046f88d7`. The static module uses 9,899 bytes of shared mod memory.

The host tests verified signed single and multi-detent adjustments and saturation. The SL07 emulator sent one detent each to HITS and ROT, then a batched two-detent turn to each. The track remained untouched during adjustment. Generate wrote nine trigs at rotation five on the 64-step T1 and preserved the other five track records. LEN, normal generation, stock clear and refusal regressions also passed. The physical encoder feel remains untested.

## SL06 · 0.1.4-experimental

Image SHA-256 `04ff1ba8411bbef3806e8e9f3344c9b8d329360b967a674e1296c405965eba65`. Package SHA-256 `402beb572ed7ded8dba4bb6bcaa37d969c66e3663607b8a7db2536895779d737`. Source SHA-256 `f2809df8e423451051514f879d359eac2bdb1fde76952c3d66f1cc5adc5e02b0`. The static module uses 9,835 bytes of shared mod memory.

The host suite checked native gate lengths, the half-step default, the 1/8-step and 8-step limits, and the effect of LEN edits on random state. In the exact SL06 emulator, knob H changed LEN to 3/4 without writing to the track. Generate wrote the same four trig positions, pitches and velocities as the half-step case and used the native three-quarter-step gate code on each hit. The check also verified the rest steps and other track records. The standard generation guards and stock clear cases passed. Physical verification is pending.

## SL05 · 0.1.3-experimental

Image SHA-256 `6b8b32161a7cfecec26d74311e48d53c182b80942006aa35b1b1a91e37f65d75`. Package SHA-256 `9d34b3f298303153219cd4f82854f9367b413254faa1d88d5fa60e037a896e6e`. Source SHA-256 `69c621f29ec38a10c57967a16ce314a5ac85c384d1a05607528a4cdc6f024d0e`. The static module uses 9,624 bytes of shared mod memory.

The host suite and the native `tests/probe_generation.py` passed. The exact SL05 emulator showed GENERATED after writing four trigs. Then stock Clear Track and exiting grid recording produced READY on VARY. The track was empty and the other five records matched their pre-clear values. The playback, recording, lock trig, used track and zero-hit guards passed again. Physical verification is pending.

## SL03 and SL04 · 0.1.2-experimental

SL03 static image SHA-256 `5fe172093f60b7f09fbfc58145dd998ac72dc6ae7b30711dd734e74d647cc635`. Package SHA-256 `896c076de93598dc442bf016cb107ad855cbe59f7466cdfb055ecb1de58f03f7`. Source SHA-256 `25373162fc2653d77325a2c365db91d9e8997c86c641df4dd8eb0d9092204543`, using the source listing method below. The module uses 9,390 bytes and occupies 18,508 bytes with the core and alignment.

Host sanitizer tests covered the controls and confirmed that turning Generate leaves the random state alone until the module validates the action. The native test in `tests/probe_generation.py` ran SL03 on the A4 emulator. Generation on T1 produced four in-scale trigs with the expected lengths and velocities. Rest steps and all five other track records stayed byte-identical. Playback, armed grid recording, a note trig, a lock trig and zero hits all refused generation. Exiting grid recording and retrying produced the same pattern as the first successful attempt on a fresh module.

The firmware-rendered VARY page displayed **GENERATED**, **STOP FIRST**, **EXIT REC**, **TRACK USED**, and **NO HITS**. After switching to T2, T1’s generation message was absent from view. The stock trig setter initializes its note fields when creating the trig. The test caught a pitch regression when fields were written first, so the SL03 and SL04 builds create each hit before setting its fields.

SL04 RAM-trial image SHA-256 `8fe0d457f531a27823a3d86ac988ccc9195bc8ee6fcfc5c655d9291657de9519`. Runtime package SHA-256 `53755fa931381a00fbbe73ce9458846d3abb6dc3829fe7c915130ce8af40bdec`. A rebuild matched both. The package uses 8,856 bytes of code, data and BSS before alignment. The saved-page startup regression passed with two dirty RAM seeds. Upload and Undo preserved the notes. The 20-hit, rotated D natural minor pattern and bounded random velocity passed independently on T1–T4. Physical testing for SL03 and SL04 is pending.

SL04 also passed save and restart after clearing the track through the stock panel, exiting grid recording and generating again. Both SL04 and stock OS 1.56 reopened the same four trigs with matching pitch, velocity and length. The SL04 restart reported the built-in set and no pending trial. A raw emulator memory clear is adequate for isolating trig writes and leaves stock save bookkeeping stale. The persistence test uses stock Clear Track for that reason.

## 27 November 2026

SL01 is Scale Loom 0.1.1-experimental linked with core-a4 0.2 and Analog Four MKII OS 1.56. Image SHA-256 `3215ed4d9ce5ba03ae4c176987f235da9138060edb7feef25087cec927fd0f18`. Module package SHA-256 `8d87e0dc0cc49d49915a22c83fe953df1017fb604483bc4e4ff5f82aa5445371`. Source SHA-256 `a15f0bf34bb5a4a986138c1e49da480ad6c3ffa4642f87f1c3e7934203e58b50`, the hash of the SHA-256 listing for `build.json` followed by files in `src/` in name order, with module-relative paths. The module uses 9,127 bytes of shared mod memory. The core and module together occupy 18,244 bytes including alignment.

The host sanitizer suite (`tests/run.py`) passed. The existing display bounds assertion caught the rightmost pixel of the GENERATE control label outside the screen. The control renderer now keeps the full label inside the display. Both page renders passed the bounds check after the fix.

In analog-emu, three NOTE presses on T1 reached the LOOM page. Its title and the full GENERATE control on the second page are visible in the SL01 captures. On an empty stopped 64-step T1, generation wrote steps 1, 17, 33 and 49 with C major pitches in MIDI 60–71, velocity 100 and half-step gates. The other five track records were byte-identical. The generation attempt during playback left the cleared T1 empty. Current-build hardware testing and CPU timing are pending. The results below apply to earlier builds.

### SL02 private USB trial

SL02 is the RAM-loaded Scale Loom trial. Image SHA-256 `2ab8de7e1c13eabda968aedeaa9b385d70d66027af8975cd58f2aa25dddd5f1e`. Package SHA-256 `ee46bedf17501e678c7da734ee07e40321ac226f2387766827cc274409d46e01`. A clean local rebuild matched both hashes. The RAM module contains 7,888 bytes of code and data and 712 bytes of BSS. This is separate from the static SL01 measurement above.

The emulator booted the saved-project fixture that reproduced the older EE01 startup fault, with two different dirty-RAM seeds. The active trial displayed LOOM and passed generation, the playback and recording guards for Undo, and a 20-hit D natural minor pattern on each of T1–T4. Reconnect and Undo kept the generated notes. An emulated power-off preserved the new trigs, pitches, velocities and gate lengths under both SL02 and stock OS 1.56. The SL02 restart returned to its built-in set. Physical testing is pending.

## 4 November 2026 — portable implementation

Baseline Modwerk `dc9d8c30`, working branch `module/a4-euclid-notes`. The complete firmware adapter is unimplemented. Private native UI/storage probe packages and images were built and run in the emulator; no complete module image exists and nothing was flashed. Hardware testing: **not run**. These results must not be represented as a native or hardware qualification tier.

Command from the repository root:

```sh
python3 sdk/analog-four-mkii/modules/euclid-notes/tests/run.py \
  --cross /opt/homebrew/bin/m68k-elf- --out /tmp/modwerk-a4-research/checked
```

Host: macOS, Clang, C11 with `-Wall -Wextra -Werror` and AddressSanitizer/UndefinedBehaviorSanitizer. All checks passed:

- All **91,520** valid step/hit/rotation combinations: exact hit count, inactive tail, cyclic inter-hit gaps differing by at most one.
- Every supported scale, all 12 roots and all 66 ordered octave-limit pairs: all generated notes in scale and inside bounds, MIDI 0–127.
- Every integer change percentage 0–100 on a 20/64 rhythm: exact rounded number of changed active notes; inactive notes preserved; pitch and velocity streams independent; singleton velocity range fixed.
- No first-pass reroll, one reroll on a new loop, duplicate position suppression, restart, STOP, HOLD and bypass. Synthetic stock-position inputs only: **not physical timing/swing evidence**.
- Snapshot round trip, identical continued randomness, every truncated length and single-byte corruption rejected without changing prior state.
- All 20 control labels/value formatting, disabled velocity controls, bounded lower/upper knobs, extreme encoder deltas and action direction.
- Two 128×64 pages rendered from the same C display code. Rectangle callback asserts every write stays in bounds. Pixel previews visually reviewed on the host; **not device screenshots**.

## Partial ColdFire memory measurements

GCC **16.2.0**, binutils **2.47**, `-mcpu=54418 -Os -ffreestanding -fno-builtin -fno-common`, no warnings:

| Object | Code/constants | Data | BSS |
|---|---:|---:|---:|
| engine.o | 2,893 B | 0 | 0 |
| ui.o | 2,200 B | 0 | 0 |
| display.o | 960 B | 0 | 0 |
| Total | **6,053 B** | 0 | 0 |

ColdFire pattern struct: 154 B; cursor: 6 B; four active instances: 640 B. Host alignment instead gives 156/8 B. Snapshot: 164 B. Native objects still require C support for compiler-generated structure copies. Largest individual compiler stack frame observed: 248 B in the variation selection routine; **not a measured whole-call-chain or interrupt stack peak**.

Object sum plus four active states is 6,693 B (about 5.1% of the 131,072-B shared area), before adapter/core/support code, alignment and stack. This is not the final module footprint. `resources.memoryBytes` remains null until an actual complete link exists. No cycles, render-interrupt headroom, audio quality or hardware compatibility is claimed.

## Open gates

- OS-specific loop timing, save/reload and complete module integration: not implemented/verified. UI registration and preference write/read passed a separate probe.
- Full native build: deliberately blocked by `src/main.c`.
- Browser package/catalogue: absent.
- Native emulator UI captures reviewed; parameter locks/LFOs, complete stock workflow comparisons and companion compositions: not run.
- Module doctor cannot be green without the native package and required evidence; checks are not relaxed to conceal that.

## Native bridge probes — 4 November 2026

Ran the following against the same stock SHA-256 and emulator revision recorded
below. All twelve stock UI setter probes, four compiled native bridge probes and four native pattern-generation probes passed. Results: `evidence/stock-setters.json`. This is partial native
integration evidence; the full module has not run in the emulator or on hardware.

```sh
python3 sdk/analog-four-mkii/modules/euclid-notes/tests/probe_stock.py \
  --stock firmware/Analog-Four_MKII_OS1.56.syx \
  --emulator /tmp/modwerk-analog-emu \
  --cross /opt/homebrew/bin/m68k-elf- \
  --out /tmp/modwerk-a4-research/native-patterns
```

The harness checks the local firmware hash, keeps firmware-derived artifacts
outside the checkout, and uses stock panel events. It verifies selected track
identity, note/velocity/encoded-length setter arguments, actual writes, and the
absence of other raw track changes during each isolated setter test. Compiled
bridge tests additionally verify note and velocity writes and rejection of
invalid/stale requests. They redirect one call only in the emulator's private
RAM; this is not an installable firmware image or a module's declared hook.

`stock_a4.o`: 594 bytes code, zero data/BSS with the compiler flags above. This
is additional to the earlier partial object total; it is not yet wired into the
module build. The probe itself is test-only and is excluded from module memory.
The extended probe also generated a 20/64 rhythm on each synth track: all trigs, notes, random velocities and default length matched, with all five other raw tracks unchanged. This proves UI-context writes, not audible output, automatic reroll or persistence.

## Emulator environment baseline

Built headless analog-emu at `4177ad4c90626b61f1ebef311664f15496648bab` with Rust 1.99.1. Ran the developer's **stock** OS 1.56 for 3 billion emulated instructions with dtboot, saved a local snapshot and inspected its final PNG: T1 oscillator page, BPM 80.0, pattern A01. No module was loaded. This establishes a working baseline only; it does not qualify Euclid Notes or reproduce analog hardware.

Elekloader research checkout: `9ae9aee85bd37fbad50ee5d007a48f7b0f8e37dc`. All stock firmware, extracted image, emulator snapshot, disassembly and boot PNG remain outside the module source tree.

## Repository checks

Direct shared-schema validation passed. Module doctor now completes: manifest and module rules pass; browser builder remains red because A4 has no pinned package. The board check was unavailable in the network-restricted run (ENOTFOUND). No doctor/check success is claimed. The missing complete native adapter, pinned package and hardware evidence remain open gates.

## Native UI and shared storage probe

`tests/probe_ui.py` built against pinned elekloader revision `f02be99b631f4869133dc014af5b290d372b8a4a`, core-a4 0.2. Source hashes, private image hash and linker output: `evidence/native-ui.json`. All settings/encoder assertions passed, along with per-track isolation and compact preference write/read on two tracks. All six captured screens were visually reviewed; native stock sound-name overlay briefly replaces the title after track selection. FX and GLOBAL remain stock pages. Save/reload, trig-held editing and hardware remain untested.

The probe uses the emulator's verified stock profile, then replaces the linked main image in RAM before the first instruction. It does not modify the emulator or flash hardware. Private images and snapshots stay outside the checkout.

Linked UI-only module: 8,605 B code/constants and 944 B BSS. Core plus probe/alignment: 18,668 B of shared 131,072 B. Compact storage layout: 3,493 of 4,352 B, including header and 129 slots. These are probe budgets, not the full sequencer footprint.

```sh
python3 sdk/analog-four-mkii/modules/euclid-notes/tests/probe_ui.py \
  --stock firmware/Analog-Four_MKII_OS1.56.syx \
  --elekloader /tmp/modwerk-core-a4-pinned \
  --emulator /tmp/modwerk-analog-emu \
  --cross /opt/homebrew/bin/m68k-elf- \
  --out /tmp/modwerk-a4-research/ui-current
```

The host tests additionally pass every lossless preference encoding, invalid-record rejection, all 63 representable length values, and full LEN control traversal. Native track-length setter rejects NORMAL scale mode rather than changing the other tracks; mode conversion is not implemented.

## Stock transport observation

`tests/probe_transport.py` ran stock PLAY at 3.1G, STOP at 7G and PLAY at 8G through a 15G final emulator clock. The candidate dispatch produced 292 calls each for tracks 1/3/4/FX/CV and 147 for track 2. Ordinary wraps were 63→0; restart instead jumped 40→0 on the normal-speed tracks and 52→0 on track 2. The observer delegates to the original function through a trampoline derived locally from the supplied firmware. No stock instruction bytes are stored in the repository.

This confirms that treating every step-zero event as a completed loop is incorrect. It does not yet qualify transport edge detection: restart exactly at the last step, continue, pattern changes, other lengths and swing remain open. The probe records bounded call arguments and performs no note writes in the sequencer task.

## Minimal manual implementation

The reduced native package compiles successfully against pinned core-a4 0.2: 8,111 B run code/constants, 948 B BSS, no imports. The production entry now binds the core-managed views and reads existing stock length. Only GENERATE calls the pattern writer, guarded by stopped transport and all 128 flag bytes being zero. No compact storage fields or sequencing hooks are requested. Prior UI/automatic-mode tests describe the earlier prototype and require replacement for this reduced interface. This package has not yet been run as an integrated emulator image or on hardware.

## Integrated minimal emulator test — 4 November 2026

`tests/probe_minimal.py` built production sources with pinned core-a4 0.2 and ran the linked image. The first run found fixed velocity incorrectly taking the random buffer; apply_a4.c now explicitly selects VEL when V-RND is off. The corrected build passed: four hits at steps 0/16/32/48 of the stock 64-step track, C major notes in MIDI 60–71, velocity 100, half-step gates, and all five other raw tracks unchanged. Occupied-track, repeated-generation and running-transport attempts preserved pattern data. Confirmation/refusal screenshots were visually reviewed.

The empty-track setup zeroed flag bytes in emulator RAM; stock track-clearing UI was not tested. Native saving, random-velocity mode in the integrated build, audible analog output and hardware remain untested. Evidence is in evidence/minimal.json. Module code/constants 8,123 B, BSS 948 B; linked core plus module/alignment 18,188 B of 131,072 B (13.88%).

## Expanded minimal tests

The expanded integrated emulator run passed on all four synth tracks: eleven hits, rotation three, C major within −3/+2 octaves, random velocities within 80–120, and five other raw tracks unchanged per test. The eleven-hit control input uses seven detents from the default four; oversized emulator encoder events are not used as a control-accuracy assertion. The earlier fixed-velocity and occupied/running guards also passed in the same run. Source/image hashes and per-track results are in evidence/minimal-expanded.json.

Host sanitizer, scale/rhythm, snapshot/codec and reduced-interface checks passed. Module doctor completes: manifest and module rules pass, browser builder fails for missing pinned A4 package, board lookup is unavailable in the restricted network run. Native save/reload and power-cycle persistence remain unverified; the stock shortcut experiment did not establish saving. A hardware test checklist is in HARDWARE-TEST.md; no unit was used. Browser packaging requires the owner-reviewed A4 package/catalog support described in vendor/elekloader/README.md, separately from this module release.

## Stock quick-save/reload

`tests/probe_reload.py` passed against the integrated minimal build: YES+PTN saved the generated pattern, a deliberate raw note mutation changed it, and NO+PTN restored all six raw tracks byte-for-byte. This is stock pattern quick-save/reload, not project reload or power-cycle evidence. The earlier FUNC+YES attempt used the wrong shortcut for this instrument. The shortcut was checked against Elektron's Analog Four MKII OS 1.55 manual; behavior was tested on local OS 1.56.

Stock Clear Track (grid recording, FUNC+PLAY) leaves default accent flags on cleared steps. The empty-track guard was corrected to reject note/lock trig bits rather than any flag byte. The integrated regression now includes stock clear and regeneration. That new exact build's test result must be recorded separately before hardware testing.

The corrected empty-track guard passed the expanded integrated suite, including stock clear/regeneration, on the image recorded in evidence/minimal-expanded.json. Stock-regenerated confirmation screenshot was visually reviewed. No hardware installation has occurred.

## Emulator cold boot persistence

The exact corrected minimal image in evidence/power-cycle.json was powered off through the emulator power-fail input. The OS handler finished after 13M instructions, wrote 4,032 sectors and produced valid state slot 0x7a000. A fresh machine attached that saved private card, loaded the same linked main image before instruction zero, and cold-booted for 3.5G instructions. All six raw tracks matched the generated pre-shutdown state byte-for-byte (zero changed bytes). Initial parameter placeholders were observed after cold boot; pressing OSC1 and running another 2G instructions displayed normal oscillator controls, visually reviewed. This establishes emulator working-state recovery; explicit project-file save/load and real hardware power-cycle behavior remain distinct, untested paths. No firmware, card or snapshots are committed.

## Explicit project save/load

`tests/probe_project.py` passed on the corrected integrated build: GLOBAL > PROJECT > SAVE PROJECT AS saved to empty private emulator slot 003. After deliberately changing a generated pitch, LOAD PROJECT of that slot restored all six raw tracks byte-for-byte. This is project-file save/load evidence, distinct from quick-save and power-fail recovery. No personal project or hardware storage was accessed. The input generated snapshot and linked image are the same corrected build used by the expanded suite.

## Stock UI compatibility

The corrected minimal build passed tests/probe_compatibility.py. FX and CV NOTE cycling plus encoder turns preserved all four synth tracks. GLOBAL-menu encoder turns preserved all six tracks. A held-trig encoder event on the custom generator page preserved pattern data; cycling back to native NOTE allowed ordinary held-trig pitch editing, changing only the first pitch byte. FX, CV, GLOBAL and native held-trig screens were visually reviewed. These are emulator results, not hardware qualification.

The full integrated minimal suite passed again under the real package id euclid-notes and version 0.1.0-experimental. The exact linked image and source hashes are recorded in evidence/minimal-final-package.json. The source is unchanged from the earlier stock save/reload, project and compatibility checks; package identity differs. No hardware installation has occurred.

## Initial developer hardware report

The developer approved installation of EU01 / Euclid Notes 0.1.0-experimental, SHA-256 d01c04da4d07f998c4235f8e2b95308dd183d29d1e430888eb03494b97112e7e, reported transferring it to their Analog Four MKII (previously stock 1.56), then reported “It worked so far” after receiving usage instructions. This is an initial user report only: exact boot/page/generation/audio observations have not yet been separately confirmed. Full hardware qualification, persistence and recovery remain open. No testing-complete approval or push authorization is inferred.

The developer then explicitly confirmed hearing four notes and matching trig positions 1/5/9/13 for a requested 16-step test with HITS 4, ROT 0, C major, octave bounds 0/0, fixed velocity 100 and V-RND off. This is user-reported hardware behavior on the approved EU01 build; individual pitch/velocity values were not independently read from the unit.

The developer confirmed the second hardware test: 20 trigs across 64 steps with wider pitches and varying velocities after requesting C major, octave bounds −3/+2, V-RND on and bounds 80–120. Exact per-note scale membership, octave endpoints and velocity numbers remain unmeasured on hardware; this confirms the described visible/audible result, not exhaustive field validation.

The developer confirmed hardware protection/reload checks: generating again on the occupied stopped track showed TRACK USED without changing notes; after YES+PTN save and stock clear, attempting generation during playback showed STOP FIRST without adding notes; stopping and NO+PTN restored the saved 20-note pattern. These are user-reported results on EU01. Project reload after restart, other-track isolation and stock recovery/removal are not yet hardware-confirmed.

The developer confirmed hardware project/restart persistence: saved the disposable test project through SAVE PROJECT AS, powered off/on, recovered the 20-note pattern with correct playback, and could still reach EUCLID through NOTE. Generator settings are session-only and their restoration was not requested. This is user-reported hardware evidence; no direct device dump or capture was obtained.

The developer confirmed hardware track isolation: retained the first synth track's 20-note pattern, generated a separate four-note/16-step pattern on another empty synth track, then returned and found the first pattern unchanged. This is a user-reported two-track isolation result, not exhaustive verification of every track pair.

### Correction: hardware track-isolation report is unresolved

The developer corrected the prior confirmation: the original pattern was on T4, the second generation on T3. Returning to T4 showed missing note-trig indicators and default EUCLID settings, although the pattern continued playing. The earlier two-track isolation pass is superseded and must not be used as qualification. It is not yet established whether native trig data changed or the custom page/stock LED presentation is misleading. Generator settings resetting after a power cycle is expected, but the time of the reported reset relative to restart is not yet known. Do not push/release or mark hardware qualification complete until reproduced and resolved.

## Track-switch defect investigation — 5 November 2026

The developer clarified that trigs also do not appear on stock NOTE/grid pages and there was no intervening power cycle during the reported switch. A sequential emulator reproduction started from a generated T4, selected/generated on T3, and returned to T4: zero T4 raw-track bytes changed at either stage, and the original eleven trigs remained at steps 4/10/16/22/28/34/39/45/51/57/63. T4 random-velocity and octave-related session state remained visible on return. This does not resolve the hardware report. A current test-project SysEx dump is needed to distinguish persisted track data from presentation or edit/playback-context mismatch. No release or hardware pass is inferred.

### Hardware report withdrawn by developer

The developer subsequently clarified: “Nevermind. I was looking at the wrong track. Move on”. The apparent missing-trig/settings-loss defect is withdrawn as a track-identification mistake, not a firmware defect. The earlier unresolved designation is closed by that clarification; no code fix was made or claimed. Previously confirmed generation, protection, pattern/project persistence and two-track isolation observations remain user-reported hardware evidence. Stock FX/CV/menu compatibility is emulator-confirmed; no exhaustive hardware compatibility or removal/recovery test is claimed.

## Additional developer hardware compatibility confirmation — 5 November 2026

The developer explicitly reported being able to edit individual generated notes using stock controls, and confirmed that the generator pages do not appear on FX or CV. These are user-reported hardware passes on the approved EU01 build. OSC1/GLOBAL operation and stock removal/recovery have not yet been separately hardware-confirmed. No new firmware was installed for these checks.

The developer also explicitly confirmed that OSC1 and GLOBAL open and work normally on EU01. The planned functional hardware checks are therefore developer-reported passes: basic and wide-range generation, random velocity variation, protections, stock clear/pattern reload, saved project/restart, track isolation, native individual note editing, FX/CV exclusion and stock OSC1/GLOBAL access. The mistaken track-loss report was withdrawn. This does not establish measured timing/stack headroom, exhaustive compatibility, or hardware stock removal/recovery.
