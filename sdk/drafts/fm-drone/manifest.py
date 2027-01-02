"""FM DRONE -- a drone track machine for the Octatrack. Original engine."""
from remix.schema import Category, Kind, Linked, Module, Proof

MODULE = Module(
    name="fm-drone",
    key="FM DRONE",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="AForceTrulyEvil",
    author_url="https://github.com/AForceTrulyEvil",
    proof=Proof.HARDWARE,
    proof_note="Used and CPU-measured by the author on one MKI (TESTING.md).",
    doc="Track machine: Four detuned FM pairs that beat, drift and grind into a living stereo drone.",
    linked=(
        Linked("fd_eng", "modules/fm-drone/fd_eng.s", cpu="5475", dram=True),
        Linked("fd_tab", "modules/fm-drone/fd_tab.s", cpu="5475", dram=True),
        Linked("fdrone_core", "modules/fm-drone/fdrone_core.s", cpu="5475", dram=True),
    ),
)
