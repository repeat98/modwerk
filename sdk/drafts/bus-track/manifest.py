"""BUS: a track machine for T7 that mixes T1-T6, with six sends on T7's AMP page.

machine.c contributes one machine to the base's ot_machines table (sdk/machines/octatrack/HOOKS.md): the chooser row,
T7 only, the pages, and T7's stock AMP values kept while it is BUS and put back when it leaves. The mixer is
post.asm (after the tracks' effects, the goal) or engine.asm (before them). The package carries neither yet, so it is
silent today (NOTES.md).
"""
from remix.schema import Category, Proof, Gate, Kind, Module

MODULE = Module(
    name="bus-track", key="BUS TRACK", kind=Kind.CF_PATCH,
    doc="A track machine for T7: T1-T6 each send a copy of their sound to it, for its FX1 and FX2.",
    category=Category.MACHINES, author="FTMusic", author_url="https://github.com/FTMusic",
    proof=Proof.UNTESTED, proof_note="Draft: page and mixer checked apart in emulators (TESTING.md); no sound yet, no unit.",
    gates=(Gate("modules/bus-track/verify.py", remix_arg=False),),
)
