"""QUICK FILL TRIG CONDITION -- in GRID RECORDING, TRIG + PAGE locks the held
trigs' condition: FILL, then NOT FILL, then none, shown in stock's MICRO TIMING.

The Octatrack port of the Analog Rytm MKII module's FILL gesture. No stock code
is patched: the module reads the base's key event (runtime.json: module_key)
and takes PAGE only while a trig is held in GRID RECORDING and stock would give
PAGE to its pattern-page handler. It writes the condition bits stock's MICRO
TIMING editor writes (0x4002da60), ends as stock's lock editor does (the held
trigs stay), and opens MICRO TIMING through stock's TRIG + LEFT/RIGHT handler
0x400435c4. No DSP code, no setting.
"""

import os

from remix.schema import Category, Gate, Kind, Linked, Module, Proof

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))

MODULE = Module(
    name="quick-fill-trig-condition",
    key="QUICK FILL TRIG CONDITION",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="npp1993",
    author_url="https://github.com/npp1993",
    proof=Proof.UNTESTED,
    proof_note="Host gate; ot_emu runs; one agent-driven MKII USB trial (QF01, dev twin ad5835d6).",
    doc="TRIG + PAGE in GRID RECORDING cycles the held trigs' condition: FILL, NOT FILL, none.",
    linked=(
        Linked("quickfill", os.path.join(_HERE, "quick_fill_core.s")),
    ),
    gates=(Gate("modules/quick-fill-trig-condition/verify.py", remix_arg=False),),
)
