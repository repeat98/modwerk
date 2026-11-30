"""LAST SLICE -- silently latch the playback start from the trig selector."""

from remix.schema import Category, Proof, Gate, Kind, Linked, Module

MODULE = Module(
    name="last-slice",
    key="LAST SLICE",
    kind=Kind.CF_PATCH,
    doc="Adds LAST SLICE to the trig-mode selector; trig keys set playback START without sounding.",
    category=Category.TRACK,
    author="yoric303",
    author_url="https://github.com/yoric303",
    proof=Proof.UNTESTED,
    proof_note="Development draft using the Modwerk base key and draw hooks; not tested on hardware.",
    linked=(Linked("last_slice", "modules/last-slice/unit.s", dram=True),),
    gates=(Gate("modules/last-slice/verify.py", remix_arg=False),),
)
