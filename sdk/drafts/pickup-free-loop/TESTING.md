# Pickup Free-Loop testing

Record only observed results with exact build, machine, and test conditions.

## On the unit

- **Host & ColdFire checks (`test_pickup_free_loop.py`):** See command runs on packaged `pickup-free-loop`.
- **Pre-packaging hardware runs on Octatrack MKII (OS 1.40C, same 11-site ColdFire implementation prior to rename from `pickup-tempo`):**
  - Prototype v0.4 (`sha256 ae06f7df3cf1283a854d66c996275a20a812543046bda7e2a24ab76c3cb78005` on base `34fe3dd966ef8c41…`, base 0.8.4):
    - Trial 1 (`180s`, `ticks 496009`, `refusals 0`): `TMPO = OFF` leaves project BPM untouched; `TSTR = OFF` plays raw/unstretched and overdubs cleanly without `P%d DUB ABORTED`.
    - Trial 2 (`180s`, `ticks 581585`, `refusals 0`): Project tempo and nudge behaviour verified.
    - Trial 3 (`180s`, `ticks 145885`, `refusals 0`): `LEN` verified.
    - Trial 4 (`180s`, `ticks 170573`, `refusals 0`): `DIR` / `GAIN` verified.
    - Trial 5 (`180s`, `ticks 239188`, `refusals 0`): `QREC` / `QPL` / `RLEN` / `OP` (`ONE2`, `HOLD`), `PLAY`/`STOP`, and `TMPO = GRAB` stock parity verified.
  - Prototype v0.4.1 (`sha256 7edecf222c229b17bf2e78cef599f61f718c6822356fbd082038a3b7ba45cecd`, changed slot A widget pointer to stock 2-position selector `0x40046F10`):
    - Visual RAM trial (`90s`, `ticks 285880`, `refusals 0`) on base `34fe3dd966ef8c41…`: confirmed `TMPO (GRAB/OFF)` widget rendering.
    - Keep `--accept` (`ticks 300711`, `generation 9`) on base `34fe3dd966ef8c41…`, and Keep `--accept` (`ticks 15599`, `refusals 0`, `generation 3`) on updated base `ddb56b72d1ac0b60…`.
    - Owner confirmed full overnight play session and power-cycle persistence passed.
- **MKI:** Not tested.
- **OP = ONE mode:** Not tested.
- **Formal packaged-build qualification (`npm run test:procedure` and `npm run device:qualify` on `pickup-free-loop`):** Not tested yet.

## Stock flows

Compared on MKII against stock Pickup behaviour (`TMPO = GRAB`, `TSTR = AUTO`):

- Recording, overdub, `PLAY`/`STOP`, `LEN`, `DIR`, `GAIN`, `QREC`, `QPL`, `RLEN`, and `OP` (`ONE2` and `HOLD`) match stock behaviour when `TMPO = GRAB`.
- `OP = ONE`: Not tested.

## Performance

- **Static ColdFire footprint (`pickup_free_loop.s`):** `296` bytes code/data, `0` bytes `.bss`, `0` relocations, `0` hooks, `11` stock-code sites.
- **`device:price` (MKII frame-interrupt delta):** Not measured yet.
