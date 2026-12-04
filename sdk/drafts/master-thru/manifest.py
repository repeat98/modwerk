"""MASTER THRU -- THRU's controls on T8's PLAYBACK page while T8 is the master.

Prototype, part 1 of 2: the page only. With MASTER TRACK on, stock's page
selector (0x40031e08) gives track 8's PLAYBACK page the empty descriptor
0x400d2e8a, so PLAYBACK shows nothing. One detour at 0x40031e6a returns this
module's page instead: INAB, VOL, PAN, INCD, VOL, PAN, built at run time
from the unit's own FLEX page (unit.s). No other track and no other page
changes. Part 2, the DSP engine that adds the inputs to the master's mix at
the dsp_track_source chain (site 5), waits on base support (issue #2602).

Inferred from OS 1.40C, not yet seen on a unit: that this selector is the
one PLAYBACK uses for the master, and that the page's values reach the DSP
(0x4000d63c converts all eight tracks' live lanes with MASTER TRACK on).
"""

from remix.schema import Category, Proof, Detour, Gate, Kind, Linked, Module
from remix.stock_guard import stock_guard

MODULE = Module(
    name="master-thru",
    key="MASTER THRU",
    kind=Kind.CF_PATCH,
    doc="T8 as the master: THRU's INAB/VOL/PAN and INCD/VOL/PAN on its PLAYBACK page.",
    category=Category.MACHINES, author="takuhito-bit", author_url="https://github.com/takuhito-bit",
    proof=Proof.UNTESTED, proof_note="Prototype: the page only; not yet tried on a unit.",
    linked=(
        Linked("unit", "modules/master-thru/unit.s", dram=True),
    ),
    detours=(
        Detour(0x40031E6A, stock_guard(0x40031e6a, 6, "64885133d7843d50aa58773c2314b3cd8eeacb58d768fe12f3d57c0b0c9af831"),
               "unit", "mt_pb", "the master's PLAYBACK page: this module's instead of stock's empty one", kind="jmp"),
    ),
    gates=(Gate("modules/master-thru/verify.py", remix_arg=False),),
)
