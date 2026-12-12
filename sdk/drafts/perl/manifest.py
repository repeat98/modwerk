"""Private PERL catalog declaration. Elekloader builds mod.json via ui_image.py."""
from remix.schema import Category, Gate, Kind, Module, Proof

MODULE = Module(
    name="perl",
    key="PERL",
    kind=Kind.CF_PATCH,
    doc="Per-track performance envelope for long atmospheric stems.",
    category=Category.TRACK,
    author="Endrew",
    author_url="https://github.com/btzz5w8w5d-star",
    proof=Proof.UNTESTED,
    proof_note="ColdFire panel and separate DSP bench; no device qualification. See TESTING.md.",
    gates=(Gate("modules/perl/test_host.py", remix_arg=False),),
)
