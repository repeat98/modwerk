# Trig Mute testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Gates (software)

- `verify.py`, 6 December 2026: passed. The six stock guards in `manifest.py` (address, length, SHA-256) match the stock bytes Hteah's manifest names at octabam `ad1523f2`; the sites, symbols and the poke's write are upstream's; octabam's key-row repoint is gone; `runtime.json` subscribes `tmu_key` to `module_key`; `trigmute.s` assembles with `m68k-elf-as -mcpu=5475`, every detour and runtime symbol defined, nothing undefined.
- `npm run module:dev -- trig-mute --build-only`, 6 December 2026: the USB package builds (module 50ec7151, 896 bytes of code and data, 0 bss, 18 relocations, 1 hook (module_key), 6 stock-code sites). Not sent to a unit.
- Upstream, reported, not rerun here: octabam's `verify_trig_mute.py` (8thmyth, kept in `upstream/tools/verify/`) passed under octabam's ColdFire port (MKI) with the key on octabam's layer repoint: mute, unmute, empty step, condition edit, no trig fired, the blink, save/reload and a power cycle from the battery copy.

## On the unit

Not tested. To run on a unit (planned 7 December 2026):

- The gesture: step + FUNC mutes, again unmutes; several steps; an empty step; 7:8 and 8:8 refused; a muted trig does not play and blinks.
- FUNC stays stock's with no step held, in LIVE RECORDING, on a MIDI track and with the trig popup's neighbours (FUNC + other keys).
- The condition in MICRO TIMING: shown and edited as the trig's own while muted.
- Save, reload, and a power cycle with the module kept: does a muted trig stay muted (the base restores modules after stock's power-up check)?
- Remove the module: the muted trig plays again; record what a reload does to it.
- Beside Quick Fill Trig Condition and Mute Modes.

## Stock flows

Not tested.

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template coldfire (docs/MODULE_PERFORMANCE.md). Expected light: the key handler runs on a FUNC press; the step-handler and lock-flash detours add a compare per trig and a loop over the shown page in GRID RECORDING.
