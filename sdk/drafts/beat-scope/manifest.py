"""Beat Scope uses shared runtime callbacks without stock detours."""
from remix.schema import Category, Gate, Kind, Linked, Module, Proof

MODULE = Module(
    name="beat-scope", key="BEAT SCOPE", kind=Kind.CF_PATCH,
    doc="View the selected track against its sequencer grid.",
    category=Category.TRACK, author="louiskoehler", author_url="https://github.com/louiskoehler",
    proof=Proof.UNTESTED, proof_note="Experimental. See TESTING.md for coverage.",
    linked=(Linked("beat_scope", "modules/beat-scope/unit.s", dram=True),),
    gates=(Gate("modules/beat-scope/verify.py", remix_arg=False),),
)
