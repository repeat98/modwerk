"""SCREEN OFF -- hold UP and tap NO to black the panel until the same chord.

The Modwerk base delivers every key, tick and composed frame (runtime.json).
On an MKII one detour (gate.s) keeps the page just drawn from the panel
while it is black, so the front buffer, and a picture over USB, still show
it; stock's own screensaver is held off meanwhile (screen_off.c). On an MKI
the composed frame is cleared instead. Audio, the sequencer, MIDI and the
lamps are untouched. UP alone and NO alone stay stock.

The host gate runs screen_off.c. TESTING.md says what ran on a unit.
"""
from pathlib import Path
import os
from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Proof
from remix.stock_guard import stock_guard

HERE = Path(os.path.relpath(Path(__file__).resolve().parent))
MODULE = Module(
    name="screen-off",
    key="SCREEN OFF",
    kind=Kind.CF_PATCH,
    category=Category.FIXES,
    author="jonathanwardle1992-beep",
    author_url="https://github.com/jonathanwardle1992-beep",
    proof=Proof.UNTESTED,
    proof_note="Host gate and emulator. The author reports the chord on a MKII.",
    doc="Hold UP and tap NO to black the screen until the same chord. Other keys keep working.",
    linked=(Linked("so_core", str(HERE / "core.s"), dram=True),
            Linked("so_gate", str(HERE / "gate.s"), dram=True)),
    detours=(
        Detour(0x40013CB4, stock_guard(0x40013cb4, 6, "5a584d5d5daccde1ff3ff62ee873d7264072c23413ec6187f4f8efb61a0d2f31"),
               "so_gate", "so_gate", "composer, before its changed blocks go to the panel: skip them while it is black"),
    ),
    gates=(Gate("modules/screen-off/verify.py", remix_arg=False),),
)
