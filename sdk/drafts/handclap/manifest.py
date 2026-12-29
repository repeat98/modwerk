"""HANDCLAP track machine. USB machine built with the C runtime loader."""
from remix.schema import Category, Proof, Gate, Kind, Module

MODULE = Module(
    name="handclap", key="HANDCLAP", kind=Kind.CF_PATCH,
    doc="A tunable handclap cluster with a diffuse noise tail.",
    category=Category.MACHINES, author="jason-timm", author_url="https://github.com/jason-timm",
    proof=Proof.UNTESTED, proof_note="Host playback tested. Hardware qualification pending.",
    gates=(Gate("modules/handclap/verify.py", remix_arg=False),),
)
