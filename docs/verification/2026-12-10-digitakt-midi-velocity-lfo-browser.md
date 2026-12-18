# MIDI Velocity LFO browser-package and capture preparation

PR: https://github.com/repeat98/modwerk/pull/2861 (draft). Module: Digitakt mk1 MIDI Velocity LFO 0.1.0-experimental, OS 1.54. This record covers software only; developer hardware feedback is intentionally not recorded yet.

## Package and catalogue

- Source/package commit: `498441974574f080fc317e7c21e1cc0f96aeee9d`; unchanged runtime source: `798f9a888bb2759899bafd41da3b21d44c1752ce`.
- Authored source-only export: `sdk/imports/packages/midi-velocity-lfo/midi-velocity-lfo-0.1.0-experimental-os1.54.elemod`, SHA-256 `c7afd8ac550e8fc55a64c6358f47ca6d05c5056378a1608eeb135d87bf3fd7a8`.
- `package-elemod-recipe.mjs --check` reproduces the package from the fresh local GNU source build. Runtime sections, symbols, imports/exports, resources and all seven patch recipes agree with the tested MV04 recipe. No stock code, firmware, extracted tables or materialized image enters Git.
- `npm run elekloader:update -- --overlay sdk/imports/elekloader-midi-velocity-lfo-2026-12-10.json` fetches the committed export through its canonical repository pin and passes hash, licence and vendor checks. The upstream lock is unchanged.
- All 50 `src/engine/elekloader/digi-build.test.ts` cases pass, including the OS 1.54 package pin. Fresh isolated compilation in CI remains separate from the local installed GNU-toolchain build.

## Actual browser builds

Calling `build()` from `src/engine/elektron/firmware-build.ts` with the pinned catalogue files and the developer's stock OS 1.54 passes stock identity, patch/overlap, container, non-MAIN preservation and decoded-MAIN checks.

| Private software build | Selection | Image SHA-256 |
| --- | --- | --- |
| VD01 | Core 4.4 + Velocity LFO | `018ad88fefdcaed76cc2f0a10db9762b51803d7316be09b0c948f4a44f16ee83` |
| VD02 | Core 4.4 + MIDI Retrig 2.0.1 + Velocity LFO | `8eccc7554477d1b4ee0b54e8f4e2d6fed1feabc1804dac4ec5586c5e5811d8a4` |

Both images pass fresh `probe_panel.py` runs on pinned digiemu: both chooser rows, both compact labels, other-track isolation and stock audio LFO. No MIDI Retrig code was changed. No physical instrument was accessed by this preparation.

**Build-path finding:** `link-image.mjs` uses the compatibility linker's older default DDR profile, unlike the actual browser builder. Its catalogue-only output reproduces earlier MV04 exactly, but the browser's image differs. The existing 16-case static matrix explicitly aligned profiles and remains valid only on that basis. This PR changes no shared linker, check or workflow. Earlier MV04/VR01 full-image or hardware qualification cannot be transferred to VD01/VD02. Broader MIDI, transport, persistence and hardware work must name the actual build it tests.

## Tutorial and captures

The module now has a six-step player tutorial and five native monochrome LCD captures: LFO.T ON, chooser, VEL REL, VEL ABS and NONE bypass. All five images were opened and reviewed. `media/capture.json` binds the actual browser-built VD01 image, source/package pins, catalogue, emulator, native panel plan and PNG hashes. Read-only destination checks require 41/42/0 and seven unchanged companion tracks.

Captures run under network/credential-denying `sandbox-exec`, pinned digiemu `c1b5735835923e328f8b4950d6ba927875e5b669`, patched Unicorn 2.1.4, firmware-native drawing and 128 MiB DDR. A host-only adapter binds/asserts the disposable card namespace and matching DDR; it never injects guest parameters. Only whole rendered frames at 6× integer scale are published. Rejected plan attempts remain private. Capture rights, page coverage and first-release acceptance still require reviewer confirmation; no screen establishes audible output or hardware qualification.

## Validation and remaining gate

`modules:generate` and the direct `requireModwerkDocumentation` validator pass (complete README, matching tutorial steps, PNG pixels and capture identities/hashes). The browser pin line in `module:doctor` is green. Its publication-rules line and `npm run check -- --base upstream/main --rerun-failed` stop at **unmeasured audio/CPU load**, not the previous missing package/documentation gate. Prepare, licences, machine profiles and changelog/document limits pass; later check stages do not run.

`npm run test:procedure -- midi-velocity-lfo --no-unit --no-emulator --package /private/browser-VD01.syx --out /private/procedure-VD01` (018ad88f) also stops at step 1 on that publication gate. Steps 2–12 do not run and no physical device is accessed. No check, test, gate or workflow was changed. The PR remains a draft pending the full qualification record and reviewer approval.
