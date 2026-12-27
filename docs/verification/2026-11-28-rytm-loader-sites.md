# Analog Rytm MKII: a runtime module with a stock-code site on a unit — 28 November 2026

The fixes from the owner's review of #1934 (5d50e612a): the glue's paused query fits sixteen tasks, and `patchable` keeps a module off the base's own sites. Before them, the loader refused every switch that involved a site and never reclaimed a trial's pool memory.

- **Build:** SR10, the voices development base from `base/analog-rytm-mkii-next` at a0bf62e86 (5d50e612a's fixes, then Improved Modulation 0.8.0, #2412) with the combo set the unit runs (twenty modules), set `a83c0610`, 253,928 bytes, flashed as a stock OS upgrade with YES on the unit. Nathaniel Pavel's Analog Rytm MKII, OS 1.74. Run by the agent over the link (`rytm_link.py`), unit queue held.
- **Module:** `elekloader/examples/sited.c` with `sited.sites.json` (built with `sdk/machines/model-cycles/tools/build_sites.py`, 208 bytes). Its one site replaces the UI loop's `jsr 0x40001444` at `0x400a46f8` with a jump to a stub that counts and jumps on to the same callee.
- **Trial:** the loader took it (phase trial). `0x400a46f8` then read `4eb9 4fb9bfb0`, a `jsr` into the pool's uncached alias. The stub read `addq.l #1,0x4fb9bff0; jmp 0x40001444`. The counter went from 16 to 87 in about a second, and the module's block on the screen moved from x=37 to x=43 in 1.5 s.
- **Undo:** the site read stock's `4eb940001444` again, phase normal. A trial interrupted by the agent's script lapsed back the same way after ten seconds.
- **Repeated trials:** five trials in a row, each undone. Free pool after every Undo: 65,152 bytes (one module's 384 bytes waiting for the next switch). It no longer drops trial after trial, so the pool is reclaimed.
- **Keep and removal:** a trial kept (generation 37) listed the module live with its site running. Removing it (an empty package under its id, kept) returned the pool to 65,536 bytes.
- **Not run:** a site in a module that also brings hooks or DSP code, and the plain and send-bus variants (voices only).
