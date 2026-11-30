# BoomKick testing

Module version 0.1.0-experimental, Digitakt I OS 1.54 (stock file SHA-256 `f78ba80f…3cf6`), Core 2.1 with Machine Pages 1.2. Firmware and linked images stay on the developer's computer; none of it is committed.

## Evidence tier

`author-hardware`: the author, kettricken, played builds BK07 and BK08 on a Digitakt I with OS 1.54 on 2026-11-30.

## 1. Source build

- `node scripts/link-image.mjs` in the pinned toolchain image (`modwerk-source-tools`, GCC 16.2.0), from this folder's `src/`.
- `scripts/gen_tables.py` regenerates `src/boomkick_tables.h` byte for byte.
- No sites: BoomKick contributes its machine (id 11) to `core_machines`, Machine Pages draws its SRC page from its `cm_ui` descriptor and calls its render through `ev_render_voices` (order 20).
- Memory: 5,544 bytes of shared mod RAM (Core 2.1 + Machine Pages 1.2 leave 125,076 bytes; with BoomKick 119,532); no fast SRAM.

## 2. Bench

`bench/bench.py` renders the module's own C engine on a computer at the Digitakt's level. Against the tabled engine of BK06, the polynomial engine of BK07 differs by -58 to -88 dB (at most 10 LSB) on the default sound and on each control at its ends. Turning TGHT through 0 while the kick rings: high-frequency noise -38 dB in BK07, -72 dB in BK08, the same as a sweep that stays above 0.

## 3. Hardware

kettricken, Digitakt I, OS 1.54, 2026-11-30, Core 2.1 + Machine Pages 1.2 + BoomKick, flashed with Transfer.

| Build | .syx SHA-256 |
| --- | --- |
| BK07 | `cef2f50850fef85478a44ce9d17ae45d776e2a9455d424102d692d004b34d6e5` |
| BK08 | `7971baf49a273689449a19ee118dc42b5839b1ea59162161348226a150f0809a` |

Reported by the author on BK07, and BK08:

- BOOMKICK appears in FUNC + SRC with its full name; trigs play it, the keyboard sets its pitch and velocity its force.
- All eight knobs act while the kick rings; knob D does not open the sample list; CLIK above 64 gives a clear click.
- Its level is close to a stock sample's, with no noise at the end of the sound.
- A project survives save, power cycle and reload; p-locks and LFOs (group BOOM) work.
- Load: three BOOMKICK tracks play cleanly at once; from four it starts to lag (author's report, no DSP percentage read).
- BK07: turning TGHT made a digital noise. BK08 fades the filter in and out; the author reports it clean.

Not tested: OS 1.53, and other modules beside BoomKick.
