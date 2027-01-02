"""MASTER THRU -- the live inputs into the master, from its AMP page.

With MASTER TRACK on, stock's page selector (0x40031e08) gives track 8 an
empty AMP page. One detour (0x40031e7e) returns this module's page instead,
built at run time from the unit's own AMP and THRU pages (unit.s): INAB VOL
PAN over INCD VOL PAN. Those are T8's AMP slots, which reach the DSP every
frame with locks, LFOs and scenes applied; the DSP engine (engine.asm, a
member of the base's dsp_track_source chain, packaged) reads them there and
adds the inputs to the master's mix. Nothing on the ColdFire runs for it.
The master keeps stock's name, MASTER, and its empty PLAYBACK page.
"""

from remix.schema import Category, Proof, Detour, Gate, Kind, Linked, Module
from remix.stock_guard import stock_guard

MODULE = Module(
    name="master-thru",
    key="MASTER THRU",
    kind=Kind.CF_PATCH,
    doc="T8 as the master: THRU's INAB/VOL/PAN and INCD/VOL/PAN on its AMP page.",
    category=Category.MACHINES, author="takuhito-bit", author_url="https://github.com/takuhito-bit",
    proof=Proof.UNTESTED, proof_note="Prototype: the earlier pages tried on an MKI (TESTING.md); this AMP page and the engine not yet.",
    linked=(
        Linked("unit", "modules/master-thru/unit.s", dram=True),
    ),
    detours=(
        Detour(0x40031E7E, stock_guard(0x40031e7e, 6, "64885133d7843d50aa58773c2314b3cd8eeacb58d768fe12f3d57c0b0c9af831"),
               "unit", "mt_amp", "the master's AMP page: INAB VOL PAN / INCD VOL PAN instead of stock's empty page", kind="jmp"),
    ),
    gates=(Gate("modules/master-thru/verify.py", remix_arg=False),),
)
