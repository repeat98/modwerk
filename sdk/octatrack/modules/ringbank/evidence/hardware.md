# RINGBANK 0.1.0: hardware report

Functional report by ear, 29 November 2026. Not a measured qualification soak.

- **Unit:** Octatrack MKII, OS 1.40C. Ilia Murzinov at the unit; loads driven over USB from a local Modwerk session.
- **Base:** development twin `43ac2465…` of beta USB base `43ac24652a89f28b` (RAM boot; full base hash recorded for price runs).
- **Package under test:** `public/octatrack-modules/ringbank/0.1.0-experimental.mwrm`, SHA-256 `ce870d044099feae1273a897fdf0c128b379fcd51b4c36fc1212fbcef1cb6748`, 571 DSP program words with `peak_limiter` substitution, 400 modeled cycles, FX1+FX2 slots.
- **Source pin:** `sambanks/octabam` `fb2e276616b2cebef5a38e9b0281566166b82b2c` (`modules/resonator`), Modwerk id `ringbank`, panel **RINGBANK**, FX2 id **0x20**.
- **Tester:** ilia-murzinov. **Duration:** about 300 s accepted trial plus listening after Keep.

| Step | Result |
| --- | --- |
| Install trial with `--accept`, 400 modeled cycles | Accepted; loader refusals 0 |
| Earlier 471-word build without `dsp_packages` subst | LIM did not act on hardware |
| Shipped `ce870d04…` build | Rings and overall level judged good by tester |
| LIM on SETUP page | Intended check: ceiling pulls down when LIM > 0; informal pass on ear |
| `device:price --write` and curve on same base (28 Nov) | 0 % frame; curve 3.4 / 3.4; admission pass (`evidence/cpu-price.json`) |

## Emulator UI vs USB package

Screenshots in `media/` are from the MKII LCD over USB on dev twin `46a4d71d…` (29 Nov 2026). Audio trials used the committed catalog `.mwrm` (`ce870d04…`).

## Frontend MCP (29 November 2026)

On dev twin `46a4d71d…`, package `ce870d04…`: `scripts/verify-module-device.mjs` with share socket `/tmp/modwerk-share.sock` ran the frontend MCP review → trial → undo path; trial and undo both passed, inventory restored empty. Receipt in `TESTING.md` (MCP trial section).

## Not run on hardware

Formal `device:qualify`, Part/project save matrix, power cycle persistence, eight instances per core, parameter locks and LFOs, scripted second instance on the other core, MAIN/CUE USB recording.

**Prior octabam:** Ilia's MKII, remix `resonator`, 19 October 2026 (not this USB package).