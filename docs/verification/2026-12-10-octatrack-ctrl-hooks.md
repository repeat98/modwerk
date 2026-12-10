# Octatrack CTRL SETUP and MIDI-send hooks, 10 December 2026

The base adds seven guarded, site-specific take hooks for the CTRL1 and CTRL2 SETUP encoder, text and press callbacks,
and the shared MIDI value emitter. Incoming CC receive and the NRPN subscriber are not part of this change.

## Build

- Base 0.8.6 identity: `2444ff3080ddee251d1283b02aae1b4cc655b2de7d830814ecabf117fa572ac6`.
- `octatrack-base.elemod` SHA-256: `eb696b1672b0d5d0aba749867180633a9a73fe0d9d7efad88676d5504600ec7d`.
- Packed container: 851,516 of 851,712 bytes; 196 bytes free. MAIN: 1,365,991 of 1,572,864 bytes.
- The generated browser and native builds matched, and the flash-safety checks passed. This is not a boot or hardware test.

## Host checks

- `npm run test:procedure -- --base --no-unit --no-emulator`: host steps 1-4 passed (SDK checks, compatibility,
  build identification and DSP cost model). Emulator and unit steps were not run.
- `npm run test -- scripts/usb-audio-recipes.test.mjs`: 8 tests passed.
- `npm run modules:compat`: 77 active modules and 2,926 pairs, no problems.
- `node scripts/python.mjs -B sdk/machines/octatrack/events.py --check`: passed.
- Stock branch scan against the local OS 1.40C: 292 code sites checked, no branches into a site's interior.
- `node scripts/base-size.mjs --check`: passed; 196 container bytes free.
- `node scripts/base-bound.mjs`: all 5 base-bound packages name identity `2444ff30`.

## Unit attempt

On 10 December, the developer's Octatrack MKII, OS 1.40C, started a development twin of these sources from RAM:
base identity `8958c65d6492f34c`, without the release base's controller trust rows. The first starting-Part read
failed because the SAVE action ran while the post-boot WAITING FOR MODWERK screen still held the panel. After a
second RAM boot and a wait, the A01 Part 1 read and save passed.

`npm run test:procedure -- --base --share /tmp/modwerk-share.sock --no-emulator --scene 'A01, Part 1, stopped'`:
host steps 1-4 and unit read passed. Step 7 failed: the 69-package set was refused at verify with
`RUNTIME_CONFLICT`; the exact cause is not yet known. No modules were installed, and step 10 confirmed A01 Part 1
working and saved copies still matched and the inventory was empty. Steps 8, 9, 11 and 12 and the hook edge cases
were not run. The development twin is not the release package `2444ff30`; its boot does not qualify it.

The unit was RAM-booted back to its starting base `ddb56b72d1ac0b60`. Its status was normal and its module
inventory was empty, as before. No flash or Keep was performed.

## Refusal diagnosis

On the same MKII, the empty-row twin `8958c65d6492f34c` refused Ring SC alone with `RUNTIME_CONFLICT`; the other
three packages in its four-package subset ran and rolled back. The controller board closes when its trust-row count is
zero and then refuses a key-bus reader. A second RAM-only twin, `7ced7e07270656de4d06241c7b2da200c49b092aedbeee5d498975ff9fd55875`,
with two controller rows generated for its own link, admitted Ring SC for ten seconds and rolled it back. This twin
does not have the Analog BD trust row and is not the release base.

On that second twin the original 69-package set passed verification but publication did not finish before its
deadline. A fresh connection recovered to normal with an empty inventory; the cause of the publication timeout remains
unknown. The starting Part still matched its saved copy. The unit was RAM-booted back to `ddb56b72d1ac0b60`, normal
with an empty inventory. No flash or Keep was performed. The full procedure and edge cases remain outstanding.

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| CTRL1/CTRL2 encoder callbacks fall through to stock with no subscriber | Each page has a new take hook at its callback entry | On the unit, turn each setup knob with no module installed and compare the stock CC value | not run: step 7 failed |
| CTRL1/CTRL2 value text and press callbacks fall through to stock | Separate draw and press sites must preserve their own stock behavior | On the unit, inspect both pages' labels and press each knob with no module installed | not run: step 7 failed |
| Shared value emitter remains correct for knob, LFO, p-lock and scene changes | One hook covers all four send paths | On the unit, exercise each source on an ordinary CC slot and inspect MIDI output | not run: step 7 failed |
| Install, replace, remove and Undo; refused set, full pool and expired trial | The generated base package and event table changed | Run the base procedure's loader cases on the unit | set refused at verify; no modules installed; other cases not run |
| DSP FULL, both cores, receiver window, pipeline stalls and 85% admission boundary | New event dispatch must remain safe under load | Run the base procedure's DSP/load cases on the unit | not run: step 7 failed |
| USB unplug mid-transfer, rollback and reconnect | The generated base package changed | Run the base procedure's USB cases on the unit | not run: step 7 failed |
| Boot, restore and RAM boot back to the flashed base | The generated base identity changed | Run the base procedure's boot/restore cases on the unit | development twin boot and return to starting base passed; remaining cases not run |
| Largest module set and Undo | Base-bound packages were relinked to the new identity | Install and Undo the procedure's largest set on the unit | failed: set refused with `RUNTIME_CONFLICT`; no modules installed |
