"""FLOAT native source draft. Device packaging requires a reviewed base feature."""
from remix.schema import Category, Kind, Module, Proof

MODULE = Module(
    name="float", key="FLOAT", kind=Kind.HYBRID, category=Category.MACHINES,
    author="aleksanderfourfloor", author_url="https://github.com/aleksanderfourfloor",
    doc="Four-voice subtractive synthesizer with two oscillators and a filter per note.",
    proof=Proof.UNTESTED, proof_note="DSP harness and host controller tests only. No hardware test.",
)
