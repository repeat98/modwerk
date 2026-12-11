# Analog Rytm MKII base: #1719's release checks on base-next's release build — 28 November 2026

The release checks the owner asked for on #1934, after the review fixes: run on the release packages `base/analog-rytm-mkii-next` records at a68bdc22c (voices `abe7e90f`, plain `d2751bb5`, send-bus `1967218c`), linked with public catalogue modules from the user's own OS 1.74 file (`scripts/link-image.mjs`). Nathaniel Pavel's Analog Rytm MKII, one unit (the owner dropped the second, 26 November 2026). The agent read the unit over the link every release base answers (`rytm_link.py ident`, `load`, `mods`, `log`); the YES presses, the save and the power cycles were the user's.

| Check | Build | Result |
|---|---|---|
| a full set past the old 128 KiB end, flashed | PR11: voices base with 15 modules (Analog BD, Audio In Routing, Improved Compressor, Control In Actions, Filter Hz, Improved AMP, Improved FLTR, Improved Machine Browser, Live Rec Retrig Fix, Quick Trig Conditions, Improved Modulation, Improved SMPL, Improved Configs, Temp Save, Loop Sync), set `c1b1af36`, 151,968 bytes of `.run` | pass: flashed as a stock upgrade with YES; label PR11, the set identity as linked, load 43.8 %, pool empty, log START and BASE |
| the plain variant | PP11: plain base alone, set `7b38a4fe`, 51,972 bytes | pass, from RAM: the set identity as linked, load 38.6 %, pool empty, log START, the screen refused (a release base) |
| the send-bus variant | PS11: send-bus base with Chorus, set `0d66aa02`, 76,384 bytes | pass, flashed (two RAM boots from a #2399 development base did not land; flashing did): label PS11, load 40.2 %, pool empty, log START and BASE, the screen refused |
| a save, then power off with the set running | PR11 | pass: SAVE PROJECT AS to an empty slot (D4RA), then off and on: PR11 again, the same set, load 47.3 %, a new log (START, BASE) |
| an OS upgrade from the Modwerk base to stock and back | PR11 → stock 1.74 → PR11 | pass: stock installed with YES and answered no link (as stock); PR11 sent back with YES: the same set, load 45.7 % |
| a long run on that flashed build | PR11, a pattern playing (10 minutes, the user's choice) | pass: two five-minute load records, mean 73.6 % and 76.8 %, the dearest block 94.9 % and 92.1 %, playing throughout; no HOT or FREEZE incident (only START and BASE); still PR11 at the end |
| +Drive save-as and format | | the save-as above; the format not run (it erases the drive; the user's call) |

**Not run:** the +Drive format; a run longer than 10 minutes; a second unit (dropped by the owner).
