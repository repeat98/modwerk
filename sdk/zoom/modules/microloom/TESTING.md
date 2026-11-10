# Microloom testing

The listed file, Microloom 2.0.0: `Microlm.ZDL`, 6,058 bytes, SHA-256 `fd6235f686cf548573f09b081ce9a3cbbbdc0c18a6d8994d7b7fdb053f272d13`, effect ID 8/450, header version 2.00; from the release [microlm-2.00](https://github.com/repeat98/ZoomMultistompZDL/releases/tag/microlm-2.00).

## Build

ZoomMultistompZDL at `32f3d6877d892409c6defeeeec57040ad004d31f`, TI C6000 compiler 8.5.0.LTS:

    ZDL_OWN_RUNTIME=1 ZDL_MATERIALIZE_INIT=0 python3 src/custom/microloom/build.py

Leemuzhko's runtime in place of the LineSel/AIR handlers and NoiseGate's `Dll_`, generated ABI attributes, no divide routine, init path off.

## Results (9 November 2026)

| Check | Result |
| --- | --- |
| `build/check_no_stock.py` against the stock blobs | no stock code |
| Ziddle `effect check` | PASS |
| Ziddle `effect render`, a 220 Hz test tone | renders |

The emulator results are not hardware evidence.

## Not tested

- On a pedal (hardware run pending).
- The init path on (`ZDL_MATERIALIZE_INIT=1`) with this runtime.
