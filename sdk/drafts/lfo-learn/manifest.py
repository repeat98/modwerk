"""LFO Learn -- the first PMTR turn of an LFO at DEP 0 lands on the track's last-turned parameter.

Events only, no stock site of its own: the base's ev_knob_turned tells it which SRC, AMP, FX1 or FX2 parameter was
last turned on each audio track, and ev_lfo_setup_store gives it LFO SETUP's PMTR store when its claims accept the
turn (runtime.json). lfo_learn.c (compiled to lfo_learn.s) decides; unit.s holds the take record and the entry
that stores the learned value as the site does. Host-tested (test_lfo_learn.c, verify.py); emulator and unit
results in TESTING.md. Stock addresses: OS 1.40C.
"""

from remix.schema import Category, Proof, Gate, Kind, Linked, Module

MODULE = Module(
    name="lfo-learn",
    key="LFO LEARN",
    kind=Kind.CF_PATCH,
    doc="The first PMTR turn of an LFO at DEPTH 0 lands on the track's last-turned parameter.",
    category=Category.TRACK, author="funkymog", author_url="https://github.com/funkymog",
    proof=Proof.UNTESTED, proof_note="Host tests of the C core; emulator and hardware results in TESTING.md.",
    linked=(
        Linked("lfo_learn", "modules/lfo-learn/lfo_learn.s", dram=True),
        Linked("lfo_learn_unit", "modules/lfo-learn/unit.s", dram=True),
    ),
    gates=(Gate("modules/lfo-learn/verify.py", remix_arg=False),),
)
