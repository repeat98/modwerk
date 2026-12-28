# HANDCLAP absent during project load on MKII OS 1.40C

This is a focused RAM test of the HC registry change. Physical power cycling and qualification of the cumulative base remain open.

## Build blocker on base/octatrack-next

The resident DSP build of #3263 at `3315d63f9` stopped in `module-adapters/resident_source.py` before a test image was produced. The same mismatch exists on its upstream parent `63871a94c`. The HC diff changes neither input. The source check remains intact.

```text
ValueError: Resident base source changed; review the private port: dsp.c
```

From the repository root, compare these SHA-256 values on either revision.

| Input under sdk/machines/octatrack | SHA-256 |
| --- | --- |
| Expected for dsp.c in `module-adapters/resident_base_sources.json` | `789de59b8d04105859fd39e6867782cd4d9ebc58f570c5c6e5b3f517ae47ea1e` |
| Actual `elekloader/dsp.c` | `106a7d2106b5b82fe60dcc15783c7a91f916742f7876f6cb8a692ebd5a192d76` |

The base maintainer needs to review the resident DSP patch against the changed source and reconcile the checked inputs. A passing build would enable testing the cumulative base. A physical power cycle also requires an approved base containing HC on the device because the temporary RAM image disappears on power loss.

## Isolated MKII test on 28 December 2026

Applied only the registry and host test diff to the earlier test source 218889cf6. The entire machine_registry.c matched 3315d63f9. The host registry and offline image integrity checks passed.

- Isolated development base 78ee009a32d0932e, image SHA-256 `3e9effbd453fcb4dc54b2ba0e8cb41a1d9ac9d857c4b269f8cc064ec601759b3`.
- Return base 0.8.12, 369c74e1b37b6c3e, image SHA-256 `ea5809f49e86e376071a56629441cce211c7438a9cf4da260d8abd6db8985b7f`.
- HANDCLAP 0.1.2 package 88412c968ded, timed RAM trial only.

Booted the isolated base with MODTEST stopped on A01. The player switched to HCTEST with no modules loaded. MISSING identified HANDCLAP. The working Part held HC version 1 and distinct SRC and SETUP values on T1 and T2. The saved Part held FLEX defaults. Loading HANDCLAP cleared MISSING and left both Part digests and the track data unchanged. This checks project loading and subsequent module availability. It cannot establish what happened before the first read or during cold startup.

The player returned to MODTEST. Both Part 1 digests matched the starting values. A stopped CPU warning reached 99.4% around the project switch. No fault was logged. Rolled back the trial and RAM-booted the return image. All 37 original module IDs, names and layouts matched and all loaded without refusals. Seven effect handles changed. Routing was not auditioned. No project save, module installation or flash.

## Remaining test

The next test on an approved base containing HC should start with a verified saved HANDCLAP Part, compare the working and saved copies across actual power loss and check audio after the set returns.
