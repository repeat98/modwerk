"""STACK DRONE -- a drone track machine for the Octatrack. Original engine."""
from remix.schema import Category, Kind, Linked, Module, Proof

MODULE = Module(
    name="stack-drone",
    key="STACK DRONE",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="AForceTrulyEvil",
    author_url="https://github.com/AForceTrulyEvil",
    proof=Proof.HARDWARE,
    proof_note="Used and CPU-measured by the author on one MKI (TESTING.md).",
    doc="Track machine: Up to three layers of detuned saws playing a chord, in wide stereo.",
    linked=(
        Linked("nb_eng", "modules/stack-drone/nb_eng.s", cpu="5475", dram=True),
        Linked("nb_tab", "modules/stack-drone/nb_tab.s", cpu="5475", dram=True),
        Linked("nube_core", "modules/stack-drone/nube_core.s", cpu="5475", dram=True),
    ),
)
