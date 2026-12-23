# Digitakt II 0.3.0 on an isolated USB hub

The [one-display build](2026-12-12-digitakt-ii-usb-effects.md#one-on-device-display-for-the-whole-sync)
is a private candidate. The owner reported one dialog and one progress bar on the instrument for a
whole batch. The computer later identified the installed controller over USB.

## Installed candidate

| Item | Observed |
| --- | --- |
| Instrument | Owner’s Digitakt II, OS 1.17, USB Audio/MIDI, stereo at 48 kHz |
| Candidate image SHA-256 | `e40cbc271e497b5ee867486634b9d1a5589654e75f8a7aef0809cd4a8c5ba073` |
| Base package SHA-256 | `17ba7bc2113d920eeff9f006fff67c3dc7d448b6c9d824df593c6c162c9d7837` |
| Instrument identity | 0.3.0, boot status 0, release controller CRC32 `e7c906c9` over 145,548 bytes, batch display flag set |
| Kept inventory | Generation 160. Chord Arp and FET76 enabled and live. Both reported 16-byte digest prefixes matched. No sound-chip transfers pending or failed. |
| Host routing | Digitakt II alone on a second USB hub and a different USB controller. The external audio interface was off the bus. |

Built again from `33f36920b` after merging main. The image and package matched the two
files from `aaeb42363` byte for byte. The full hashes describe the files on the computer.
The instrument reports the running controller identity. It does not provide a readback
of the complete installed OS.

## USB diagnostic

Before the recording, brief MIDI Start and Stop probes were silent,
including after program 1 on MIDI channel 10. Notes on channel 1 produced stereo audio.
The selected pattern could not be verified on the release controller. No project save,
module install, flash or restart was requested.

### One hour of isolated notes

Between 21:28 and 22:28 CET on 12 December, one USB Audio/MIDI connection
carried the entire test. The host sent note 60 on channel 1 at velocity 20
every two seconds, with a nominal duration of 95 ms. Every two minutes it
also sent CC 1 at 12 and returned it to zero. The recorder ran continuously.
The sequencer stayed stopped.

| Measurement | Result |
| --- | --- |
| Stereo recording | 172,908,544 frames in 3,602.261 s, 48 kHz, 16-bit PCM. No stream warnings. |
| Notes and clock | All 1,800 attacks found. 30 CC pairs sent. Incoming clock averaged 120 BPM. |
| USB link | No reported lost commands or replies. Controller and saved inventory matched at the end. No open trial. |
| Load samples | 942 half-second windows covering 706,500 blocks, sampled about every 3.8 s. Controller peak 64.7%. DSP mean 290,206 cycles, maximum 312,585 of 666,667 cycles. |
| Peaks since boot | Controller 65.6%. DSP 315,181 cycles. These counters include activity before recording. |
| Recording SHA-256 | `429956084d67f3168ac6afe79195712cf5ce74094ca40127b558abfd933d9c56` |

For each command, align to the first stereo frame with either channel above
four counts in magnitude. All 1,800 attacks matched sample for sample in
both channels for 50 ms. In 1.8 s windows, energy stayed within 0.12 dB of
the median on each channel. Where a note contained at least 32 consecutive
silent frames before its last signal above four counts, the corresponding
frames across all other notes peaked at one count or less. Repeated nonzero
32-frame blocks occurred only after 1.1 s at three counts or less.

The median onset interval was 2,000 ms, with a range of 1,917 to 2,088 ms.
The host timestamp preceded the identity query on every fifteenth note.
After fitting the clock rate and a separate offset for those queries,
the largest positive residual was 65.3 ms. This includes host scheduling
and does not measure USB latency in isolation.

**Scope.** The previous USB disconnect did not recur with this hub and
workload. Both changed. This does not isolate a cause or establish sound
quality, worst-case DSP headroom or reliability during pattern changes.
The [four-pattern release run](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md#2-a-long-session)
still needs transport, pattern changes, live controls, two project saves
and reloads and a cold restart. The [earlier development runs](2026-12-12-digitakt-ii-endurance.md)
used different controllers and a different workload.

## Offline checks

The first rehearsal staged the site at `40fbd0b5e` with private 0.3.0 pins. Later checks
covered changes through `d43599c0b`. The regular installer in this revision still targets 0.2.1.
These checks used simulated devices and local services. They sent no firmware.

| Check | Result |
| --- | --- |
| First install and update from 0.2.1 | Local guest build and member download agreed with the private image. The simulated USB guide waited for restart and a matching inventory. |
| Earlier 0.3.0 controller `03e93525` | Preview allowed sync and offered the display update. A production-mode rehearsal required replacement first. Both guides withheld success while the old controller was running, while restore was pending and while seven of eight modules were missing. |
| Interrupted in-use updates | Simulated loss before and after each of 14 package saves, using the [individual package files](2026-12-12-digitakt-ii-endurance.md#package-sha-256). On reconnect all 28 cases offered exactly the remaining updates. No removals. A local module and a disabled module were unchanged. |
| Multi-page inventory | [Regression cases](../../src/engine/elektron/dt2-set-pages.test.ts) reject a changed generation, list size, duplicate ID or short page. A lost page discards the read. An exact multiple of three needs no extra round trip. |
| All 14 packages | [Controller host test](../../sdk/tests/dt2_fx_voices_host.c) at `a7f5595ca` covered 208 insert and 39 send placements with 128 value rotations each. All 31,616 cases passed with address and undefined behavior checks. Removing and restoring the package, editing another insert, clearing the missing choice and restoring the original kit block kept the expected assignments and stored values. |
| Reconnecting during sync | [Simulated MIDI ports](../../src/engine/elektron/dt2-port-events.test.ts) supplied different modules at the same generation. The app refreshed the list and stopped the old trial from sending a ping, Keep or Undo to the replacement port. |
| Cached module downloads | [Package tests](../../src/engine/elektron/dt2-download.test.ts) verified a fresh read on a byte mismatch. A second bad copy stopped the sync before USB. |
| Cancel and retry | [Downloads](../../src/components/Dt2DownloadRetry.test.ts) can stop before USB. [Transfer tests](../../src/engine/elektron/dt2-cancel.test.ts) waited for the pending reply before clearing a staged module. Simulated retries kept earlier saves and sent only the remaining changes. |
| Load history | [Status tests](../../src/components/Dt2LoadHistory.test.ts) cleared the chart and expired readings when the simulated audio window stopped advancing. |
| Incomplete DSP readings | [Simulated replies](../../src/components/Dt2DspCoverage.test.ts) kept the measured peak and withheld the average for partial windows. All 942 readings sampled on the unit contained 750 blocks. The intervals between samples remain unobserved. |
| Hosted installer | Both 0.2.1 and private 0.3.0 reproduced the expected SYX digests in publisher dry runs. Twelve local cases using the real files and simulated responses covered both pins, a missing entry, a stale manifest, changed bytes and the older installer's refusal to downgrade the running unit. |
| Static catalogue | A private Vite production build used fixture registrations and separate files for 14 effects and four other modules. All 18 package digests and 28 linked settings and licence files matched. Page references resolved at the site root and under a subfolder. |
| Release notices | [Local database tests](../../scripts/digitakt-ii-announcements.test.mjs) covered a stale inventory and a new ID. Rehearsing all 18 releases with six accounts produced notices for the beta follower and administrator only, with no public announcements or duplicates. |
| Missing insert and send | [Host kit test](../../sdk/tests/dt2_fx_persistence_host.c) restored both choices and their values after another insert changed. Explicitly clearing a missing choice kept it cleared. Restoring the original kit restored its own choices. |
| Working copy | [Startup test](../../sdk/tests/dt2_fx_startup_host.c) checked field-level edits. [Frame test](../../sdk/tests/dt2_fx_missing_host.c) kept missing effect values away from stock controls during a transfer. |

The full local check at `d43599c0b` passed. Vitest reported 5,890 passes
and 16 skips, then six passes and six skips in the deferred step. The SDK
reported 1,136 cases executed and 84 skips. The SDK test-pair budget was
over its reporting threshold. Three CI-only checks were outside this run.

The initial same-version rehearsal incorrectly expected the production site to grant
preview compatibility. It stopped before sending. The two profiles were then exercised
separately. The production restriction remains in place. These simulations do not
establish hardware recall, lock behavior, sound quality or distribution rights.
