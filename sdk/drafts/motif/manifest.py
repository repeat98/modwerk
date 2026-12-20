"""MOTIF contributes a generator to MIDI NOTE SETUP on the USB base."""
from remix.schema import Category, Gate, Kind, Linked, Module, Proof

MODULE = Module(
    name="motif", key="MOTIF", kind=Kind.CF_PATCH,
    category=Category.MIDI_USB, author="repeat98", author_url="https://github.com/repeat98",
    doc="Generate editable MIDI note trigs on SRC and AMP.",
    proof=Proof.HARDWARE, proof_note="MKII, OS 1.40C, RAM base c958a697 with package f9943b6df0a8, 2026-12-20. See TESTING.md.",
    linked=(Linked("vmidi", "modules/motif/unit.s", dram=True),),
    gates=(Gate("modules/motif/verify.py", remix_arg=False),),
)
