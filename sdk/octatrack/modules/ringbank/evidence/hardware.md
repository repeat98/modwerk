# RINGBANK 0.1.0: hardware report

Functional report by ear plus scripted procedure, 29–30 November 2026.

- **Unit:** Octatrack MKII, OS 1.40C. Ilia Murzinov at the unit; loads driven over USB from a local Modwerk session.
- **Base:** development twin `46a4d71d…`, config hash `46a4d71dd9654e67cb892c36e2b960c7cae48939b95ac0a87c8dc293fb158007` (RAM boot `rezzonator-dev-083-20261129`).
- **Package under test:** `public/octatrack-modules/ringbank/0.1.0-experimental.mwrm`, SHA-256 `8ee6b57e1fb89aa4e51e5f83b8a12e4e0175131de93f7bec018424d9de184e68`, 571 DSP program words with `peak_limiter` substitution, 400 modeled cycles, FX1+FX2 slots, FX2 preference id **0x20**.
- **Source pin:** `sambanks/octabam` `fb2e276616b2cebef5a38e9b0281566166b82b2c` (`modules/resonator`), Modwerk id `ringbank`, panel **RINGBANK**.
- **Tester:** ilia-murzinov.

| Step | Result |
| --- | --- |
| `device:test` on published `.mwrm` | Pass (procedure step 7) |
| 120 s soak | Pass (procedure step 8) |
| `device:price` curve T1,T3,T6,T7 | Rest 0, first 4.8, each 1.5; admission pass (`evidence/cpu-price.json`, `evidence/frame-cost.json`) |
| Procedure steps 11–12 checklist (30 Nov) | Pass on FX1 and FX2, two instances, Part change |
| Part STORE, reload, power cycle (kept set `8ee6b57e…`) | Pass: RINGBANK and sound intact after reload and after power off/on; no artifacts |
| Submitter (step 12) | Sounds the same as octabam `resonator`; Part reloads clear |
| Earlier 471-word build without `dsp_packages` subst | LIM did not act on hardware |

## Emulator UI vs USB package

Screenshots in `media/` are from the MKII LCD over USB on dev twin `46a4d71d…` (29 Nov 2026); they were replaced on 28 December 2026 (`media/capture.json`). Procedure and price runs used the committed catalog `.mwrm` (`8ee6b57e…`).

## Frontend MCP (29 November 2026)

On dev twin `46a4d71d…`, package `8ee6b57e…`: frontend MCP review → trial → undo passed; inventory restored empty. Receipt in `TESTING.md` (MCP trial section).

## Not run on hardware

`device:qualify --keeps-ok`, eight instances per core, parameter locks and LFOs, stock-only project with saved FX2 id `0x0b`, MAIN/CUE USB recording.

**Prior octabam:** Ilia's MKII, remix `resonator`, 19 October 2026 (behaviour on this package matches that ear check).