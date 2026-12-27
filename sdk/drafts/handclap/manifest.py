"""HANDCLAP track machine. The reference voice runs on the host only."""
from remix.schema import Category, Proof, Gate, Kind, Module

MODULE = Module(
    name="handclap", key="HANDCLAP", kind=Kind.CF_PATCH,
    doc="A tunable handclap cluster with a diffuse noise tail.",
    category=Category.MACHINES, author="jason-timm", author_url="https://github.com/jason-timm",
    proof=Proof.UNTESTED, proof_note="Host reference only. No hardware evidence.",
    gates=(Gate("modules/handclap/verify.py", remix_arg=False),),
)
