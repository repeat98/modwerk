# Analog Rytm MKII base: base-next with main's own core, RAM-booted — 1 December 2026

Main (Modwerk's own Rytm core, #2399, and its firmware builder, #2425) merged into `base/analog-rytm-mkii-next` (#1934) at f5227aa07. The development bases of the three variants (`npm run machine:base -- analog-rytm-mkii --dev`: plain `db5ab87b`, voices `c9ad2dac`, send-bus `75bf1a04`; the release identities are plain `49193681`, voices `17de9cbb`, send-bus `4991c318`) were linked with public catalogue modules from the user's own OS 1.74 file (`scripts/link-image.mjs`) and RAM-booted on Nathaniel Pavel's Analog Rytm MKII from the development base in its flash (RC46, left there). The agent drove the unit over the link (`rytm_link.py ramboot`, `ident`, `load`, `mods`, `log`, `screen`, `mem`, the loader's frames); nobody pressed a key.

| Check | Build | Result |
|---|---|---|
| the plain variant | MD01: plain with Filter Hz and Loop Sync, set `12675e86`, 66,192 bytes of `.run` | pass: booted from RAM, the set identity as linked, load 41.9 % (peak 56.6 %), pool empty, log START, the screen read |
| a full set past the old 128 KiB end | MD02: voices with PR11's 15 modules (Analog BD, Audio In Routing, Improved Compressor, Control In Actions, Filter Hz, Improved AMP, Improved FLTR, Improved Machine Browser, Live Rec Retrig Fix, Loop Sync, Quick Trig Conditions, Improved Modulation, Improved SMPL, Improved Configs, Temp Save), set `0a93f7a7`, 157,604 bytes | pass: booted from RAM, the set identity as linked, load 47.4 % (peak 66.0 %), pool empty, log START |
| the loader's site path | MD02, `elekloader/examples/sited.c` rebuilt from this tree (208 bytes) | pass: on trial `0x400a46f8` read `4eb9 4fb83970`, the stub `addq.l #1,0x4fb839b0; jmp 0x40001444`, the counter 15 → 87 in about a second; Undo put stock's `4eb940001444` back. Six trials undone in a row, 65,152 bytes free after each (one module's 384 bytes waiting for the next switch, as on 28 November); a trial kept, then removed by an empty package under its id: 65,536 free |
| the send-bus variant | MD03: send-bus with Chorus, set `dc07f721`, 81,764 bytes | pass: booted from RAM, the set identity as linked, load 40.1 % (peak 58.2 %), pool empty, log START |

**Not run:** the release identities themselves (a RAM boot runs a development base; the release checks of 28 November ran on the earlier release identities), a flashed build, a save and power cycle, sound by ear, a pattern playing.

## Release bases without the runtime loader, later the same day

Release bases then left the runtime loader out (`sdk/runtime` was GPL-3.0-or-later; development bases kept it; it came back to every release base with the GPL-2.0-or-later relicensing, `changelog/2026-12-01-rytm-release-loader.md`): release identities plain `1d8190fa`, voices `b83aed26`, send-bus `6230ee6a`. A release image RAM-boots from the development base in flash, which hands over to it; the agent read it over the link a release base answers. Nobody pressed a key (a first attempt was refused while the unit reported a person at it; it booted once the user kept hands off).

| Check | Build | Result |
|---|---|---|
| a release base with a full set | RL01: voices `b83aed26` with PR11's 15 modules, set `a44737f8`, 118,676 bytes of `.run` | pass: booted from RAM, the set identity as linked, load 44.1 % (peak 50.7 %), log START; `mods` answered `bad request` (no loader), the screen refused (a release base); a power cycle brings back RC46 |

**Not run:** plain and send-bus release images, a flashed release build, a save and power cycle, a pattern playing, sound by ear.
