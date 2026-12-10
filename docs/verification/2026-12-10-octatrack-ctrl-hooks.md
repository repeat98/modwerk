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

Not tested on a unit: the developer MCP could not initialize because another session owned its workspace; no device
commands were issued. The exact build remains unqualified.

## Edge cases

| Case | Why this change makes it a risk | How run | Result |
| --- | --- | --- | --- |
| CTRL1/CTRL2 encoder callbacks fall through to stock with no subscriber | Each page has a new take hook at its callback entry | On the unit, turn each setup knob with no module installed and compare the stock CC value | not run: unit unavailable |
| CTRL1/CTRL2 value text and press callbacks fall through to stock | Separate draw and press sites must preserve their own stock behavior | On the unit, inspect both pages' labels and press each knob with no module installed | not run: unit unavailable |
| Shared value emitter remains correct for knob, LFO, p-lock and scene changes | One hook covers all four send paths | On the unit, exercise each source on an ordinary CC slot and inspect MIDI output | not run: unit unavailable |
| Install, replace, remove and Undo; refused set, full pool and expired trial | The generated base package and event table changed | Run the base procedure's loader cases on the unit | not run: unit unavailable |
| DSP FULL, both cores, receiver window, pipeline stalls and 85% admission boundary | New event dispatch must remain safe under load | Run the base procedure's DSP/load cases on the unit | not run: unit unavailable |
| USB unplug mid-transfer, rollback and reconnect | The generated base package changed | Run the base procedure's USB cases on the unit | not run: unit unavailable |
| Boot, restore and RAM boot back to the flashed base | The generated base identity changed | Run the base procedure's boot/restore cases on the unit | not run: unit unavailable |
| Largest module set and Undo | Base-bound packages were relinked to the new identity | Install and Undo the procedure's largest set on the unit | not run: unit unavailable |
