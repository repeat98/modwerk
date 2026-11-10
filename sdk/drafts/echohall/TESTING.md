# Echo Hall testing

## Commands and exact revision

No checks have been run. Record the tested source commit and every command/result after implementation.

## Hardware and audio quality

Test on a real MKI or MKII. There is no minimum duration or track count: record what you actually ran. Exercise parameter extremes, LFO/p-lock/MIDI/scene modulation, mode/Part/bypass changes and the most instances you support; say why any case does not apply. Record tester, date, model, local firmware build SHA-256, native-source SHA-256, workload, duration, results and limitations. Keep emulator evidence separate from hardware results.

## Sound quality

Not run. If the effect processes audio, run npm run fx:audit (aliasing, DC, clipping, idle behaviour) at the dearest settings and paste the table here with the knob values; otherwise write "not tested". Guide: docs/module-guides/effects.md, Sound quality. A deliberately aliasing mode (bit or rate reduction) says so.

## Stock flows

Not run. List the stock flows you compared with and without the module (menus and pages it does not own, button shortcuts, saving and loading, Parts and patterns, scenes, recording, MIDI, USB, timing) and what you saw; a flow you did not run is "not tested". List every deliberate change to a stock flow here and in the README (what, why, what a musician sees, how to turn it off). Guide: docs/module-guides/README.md, Leave stock flows alone.

## Performance

Not run. New modules need evidence/performance.json: worst-case cycles, a benchmark against the closest stock effect (a MIDI module: against the stock image under the same flood) and a stress run. Start from npm run perf:audit -- template dsp, measure, then npm run perf:audit -- check <file> and paste the table here with the commands. Guide: docs/module-guides/README.md, Performance.

## Resources

Unmeasured: publication is blocked. Record worst-case cycles for every processor used, per-instance and maximum configuration, units and real-time budget, including branch/mode changes and modulation. Inventory exact code/state/table/buffer/stack/heap/padding memory by address space, word width, words, bytes and instance/shared scope. Include per-instance, shared and maximum-instance totals; compare against the native allocation/build report. Attach local text reports, never firmware or project/card dumps. Fill tests.qualification only with actual results.

## Hardware

Not yet qualified. Never infer hardware safety from assembly or a green metadata check.

Install and power cycle, 8 November 2026, a second Octatrack MKI (OS 1.40C) flashed by the author with the
Modwerk base `9680e9ac` (image SHA-256 `9ae4d63a…`). Package `7983ae08…` from commit `52163fef`, installed
over USB with Mini Verb 0.2.3, E-Verb 0.1.2 and Mute Modes 0.2.1 (`try --seconds 5 --accept` each, run by
the author). All four were accepted. After the author power-cycled the unit, INVENTORY listed the same
four modules and the card set read "4 modules saved, 4 live". Audio, instances and Part/project
save and reload were not tested on this unit yet.

Card image, 9 November 2026, reported by the author: a native card build from commit `52163fef` with Mini Verb
and Mute Modes (update file SHA-256 `3128cf84…`, version ECHOHALL1) ran Echo Hall on all four FX2 slots of
T1-4 "problemlos" (without problems). Settings, FX1 effects, duration and T5-8 were not reported. On the USB
base the same four were refused (admission, and FX2 block 2 closed to modules).

Earlier listening trials on the author's first MKI (same base) are development history, on earlier builds.

## OT UI capture evidence

Pending: capture the actual location and relevant control pages. Record the local image SHA-256, module version, emulator source/binary identity or hardware model, prerequisites, panel sequence and exact capture commands. Retain only screenshots and metadata; never firmware, memory dumps, cards or private logs. UI captures do not establish audio or hardware qualification.
