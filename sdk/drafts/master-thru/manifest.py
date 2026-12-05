"""MASTER THRU -- THRU's controls and an input envelope on the master's pages.

Prototype, part 1 of 2: the pages only. With MASTER TRACK on, stock's page
selector (0x40031e08) gives track 8 empty PLAYBACK and AMP pages. Two
detours (0x40031e6a, 0x40031e7e) return this module's pages instead, built
at run time from the unit's own THRU and AMP pages (unit.s): INAB VOL PAN>
and INCD VOL PAN> on PLAYBACK, >ATK HOLD REL for A/B and C/D on AMP. The
master keeps stock's name, MASTER. No other track changes. Seen on an MKI
(TESTING.md).

Part 2, the DSP engine that adds the inputs to the master's mix at the
dsp_track_source chain (site 5) and runs their envelopes, waits on base
support (issue #2602).
"""

from remix.schema import Category, Proof, Detour, Gate, Kind, Linked, Module
from remix.stock_guard import stock_guard

MODULE = Module(
    name="master-thru",
    key="MASTER THRU",
    kind=Kind.CF_PATCH,
    doc="T8 as the master: THRU's INAB/VOL/PAN and INCD/VOL/PAN on its PLAYBACK page.",
    category=Category.MACHINES, author="takuhito-bit", author_url="https://github.com/takuhito-bit",
    proof=Proof.UNTESTED, proof_note="Prototype: the pages only; both pages tried on an MKI (TESTING.md).",
    linked=(
        Linked("unit", "modules/master-thru/unit.s", dram=True),
    ),
    detours=(
        Detour(0x40031E6A, stock_guard(0x40031e6a, 6, "64885133d7843d50aa58773c2314b3cd8eeacb58d768fe12f3d57c0b0c9af831"),
               "unit", "mt_pb", "the master's PLAYBACK page: this module's instead of stock's empty one", kind="jmp"),
        Detour(0x40031E7E, stock_guard(0x40031e7e, 6, "64885133d7843d50aa58773c2314b3cd8eeacb58d768fe12f3d57c0b0c9af831"),
               "unit", "mt_amp", "the master's AMP page: the inputs' two envelopes instead of stock's empty page", kind="jmp"),
    ),
    gates=(Gate("modules/master-thru/verify.py", remix_arg=False),),
)
