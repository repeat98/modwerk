# Octatrack 0.8.7 with 77 modules, 16 December 2026

On an Octatrack MKII running OS 1.40C, the stopped 77-module set previously held an audio frame in [one of three trials on each of 0.8.6 and 0.8.7](2026-12-16-octatrack-base-0-8-7.md). The revised loader stages changes under the loader lock. During an idle transition it masks the audio interrupt only to apply the changed event words and resting sites and to refresh the tables. The timing window remains 80–190 µs. No change to the frame guard, USB deadlines or startup screen.

## Finding the delay

Two private development builds recorded the outermost time with interrupts masked, in 132 MHz counts. Both ran the same 77 packages for 30 seconds with the transport stopped on the same saved Part. Both reached 31 distinct effect numbers with the same assignments. Between seconds one and two, 39 modules were resting after the fourth transition.

| Timing build | Resting site work | Cache | Event rows | Tables | Sleep state | Whole transition |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline `9fdba11b`, boot 1331 | 32.65 µs | 1.63 µs | 39.63 µs | 17.05 µs | 19.45 µs | 111.11 µs |
| Prototype `fb09ee4f`, boot 1332 | 9.54 µs | 1.55 µs | 2.08 µs | 16.79 µs | 18.30 µs | 48.96 µs |

The site column includes the baseline scan. The parts exclude some instrumentation overhead. The longest mask observed across each trial including Undo was 111.11 and 73.83 µs respectively. A long mask can delay a frame only if the interrupt arrives during it. The baseline recorded a single 92.92 µs late entry during the interval containing publication 32 (MIDI Scenes), outside the measured idle transition. This bounds the time of that incident without identifying the responsible code or module. The prototype recorded no hold. Startup had already counted 131 waits and zero entries above the window on the baseline, 9 waits and 151 above on the prototype.

The prototype preceded a correction to rollback. A host test forced a failed replacement of a sleeping module. Restoring awake code beside the old sleeping rows failed the test. The loader now restores both the previous code state and the previous rows. Other new cases lose a write on sleep and wake, and let 39 of 77 subscribers leave and rejoin two rows. Only the two terminators change in that arrangement. The loader and site-event host suites passed. A separate local run varied the idle subset over 2,048 cycles for 77 subscribers with nine priorities, including all asleep and all awake. It checked the ordered rows, terminators, lock state and final free pool under AddressSanitizer and UndefinedBehaviorSanitizer. The largest update in that run changed 108 words.

## Development build without probes

The MKII ran OS 1.40C with development build `04ff9c35` on boot 1333, built from the changes in `ccb872be9`. The pre-trial reading contained 55 startup waits and zero above the window. Counters below start after that reading. During the three sampled trials all 77 modules were live and the same 31 effect numbers were distinct. Each Undo restored the inventory and full starting set digest. No held frame, entry above the window or skipped track render occurred.

| 30 s run | Max delay during publication | During trial | During Undo | Peak frame use | Log |
| --- | ---: | ---: | ---: | ---: | --- |
| Per phase | 32.41 µs | 25.81 µs | 36.26 µs | 52.6% | Clear |
| Also per change | 32.87 µs | 11.43 µs | 46.53 µs | 52.8% | CPU at least 90% for 1 s |
| Also each second | 33.33 µs | 11.90 µs | 65.56 µs | 52.5% | Clear |

Transfer and verification stayed below 4 µs. The CPU warning comes from a separate meter. Read both the held-frame and skipped-render counters. Either can change independently.

Three more runs used the unmodified step 7 command without additional sampling. The highest entry delays across each complete run were 35.3, 38.3 and 32.1 µs. All three reached the trial, ran for 30 seconds and rolled back to normal with an empty inventory (generations 8, 10 and 12). No wait, skipped render or entry beyond the window appeared. The final set identity matched the initial digest. These six trials establish what happened while stopped. They cannot rule out a rare delay or a problem during playback.

| Case | Risk | Exercise | Observation |
| --- | --- | --- | --- |
| Number reservations | Two effects can prefer the same number | Three solo trials, both orders of each pair and all six together | Ten passes with Undo, no new incident. |
| [#2990](https://github.com/repeat98/modwerk/issues/2990) | Smaller sets omit changes in the reported order | All 14 packages including Analog BD bound to the development build | 5.748 s to trial, eight distinct effect numbers, full digest restored. Different project from the report. |
| Original set | Numbers of unused effects can move | Return by RAM boot to 0.8.5 `ddb56b72` and compare against boot 1330 | Boot 1334. All eight live and saved modules in order, same full digest, no missing entries, USB settled. Midiverb I/II moved from 30 to 10. The other seven numbers matched. All were reported free. |

The saved Part and working copy matched on C05 before and after the development trials. The 0.8.5 release does not expose that Part readback. The tests used no Keep, flash, project save or recovery on the instrument. Patterns 1–4 of the selected bank had no trigs. A [follow-up on C05](2026-12-16-octatrack-module-load.md) measured individual playback load and two module updates. The [later qualification](2026-12-16-octatrack-qualification.md) covers the soak, current 76-package set and release-image trials. Sound remains untested.

## Emulator check

The standard command exceeded the emulator's verification deadline. With a longer private timeout, verification took about 43 s on the first rehearsal. That run restored the inventory and digest, but its starting card status was still initializing. On a fresh disposable card, wait for `selftest(false).saved` to leave zero before taking the baseline. The repeat started and ended in state 2 (no saved set). The 30 s trial on an emulated MKII with both DSPs showed all 77 modules installed. Undo returned to normal, generation 2, with the original inventory, card counts and digest. The standard emulator deadline remains a limitation. Only the MKII runs above establish hardware timing.

## Reproducing the result

- Use the 77 packages in order from step 7 of the base procedure, 68 frame costs, 854,656 bytes. The SHA-256 after the 80-byte set header was `e1608d48781f24ffb517dc63c97d6c626bbf87cc571c4a2e0c654c414b2390b9` on all builds. The header includes the target base. On `04ff9c35` the full set SHA-256 was `b2895e46b9ee99cf8f1cb482bb4bff82134c1fbf11cdf749c65e89a0271cf85b`.
- After confirming a clean, stopped Part, read the boot counters, measure an idle interval, then repeat `node scripts/device.mjs set "$packages" --seconds 30 --split` via the shared link. Check the log and the late and guard counters before and after each trial. Compare the inventory, set digest and saved Part after Undo. Keep the first two seconds in view even after publication has finished.
- Two release builds had identical binaries and USB Audio packages. Native and browser binaries matched. The release container uses 850,148 of 851,712 bytes. MAIN uses 1,364,674 bytes. Compared with `0b67fe1a`, the linked zero-initialized section grew by 20,748 bytes, with 2,839,832 bytes of RAM still free.
- The Octatrack source fingerprint, five bound packages, isolated Docker rebuild and 149 targeted tests passed. Procedure steps 1–4 passed with 1,215 SDK cases run, 64 skips and all 3,570 pairs among 85 modules checked.

| Build | SHA-256 |
| --- | --- |
| Baseline probe MAIN | `0eb0bedc9bb37da4ed17592f81de35339a535aac4530cce7004d76b73099ca2d` |
| Prototype probe MAIN | `384be77630687c0d4379440da87de2afb40fe98a37319ff2f20a146dbd0a892c` |
| Development identity | `04ff9c35e2fcd8e282d2803408f0c4c49aab740555a8af253a378196cb4bd0b7` |
| Development MAIN | `79c35633797f8fca41cad1de8bf3ec7691ed1a6d2ada80b5b786c8525e2f3922` |
| Release identity | `34f819c183bcb9deb68e3e77f3b2529ccee413d7df051969bc8808ec9e8d4d6c` |
| Release .bin | `96b6a12fb5f7b63a6d9b56e0f61455f01196452aad8bf4b4d8b629f501dcda91` |
