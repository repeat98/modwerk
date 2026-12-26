"""MACROS -- a page on which knobs A-F each turn one parameter on several audio tracks.

No stock site is patched: runtime.json subscribes to the base's module_draw,
module_key, module_enc and module_tick. Values go through stock's page-1
writer 0x40054cd8. Assignments: 50 bytes of battery RAM (battery-ram.json).
"""
from remix.schema import Category, Gate, Kind, Module, Proof

MODULE = Module(
    name="macros", key="MACROS", kind=Kind.CF_PATCH, category=Category.TRACK,
    author="aleksanderfourfloor", author_url="https://github.com/aleksanderfourfloor",
    proof=Proof.UNTESTED, proof_note="Host test; timed tests on one MKII, alone and beside 16 modules, Track Solo and Butter Fingers among them.",
    doc="Knobs A-F each turn one parameter on several audio tracks, from one page.",
    gates=(Gate("modules/macros/verify.py", remix_arg=False),),
)
