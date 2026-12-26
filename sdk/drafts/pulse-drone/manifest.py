"""PULSE DRONE -- a drone track machine for the Octatrack. Original engine."""
from remix.schema import Category, Kind, Linked, Module, Proof

MODULE = Module(
    name="pulse-drone",
    key="PULSE DRONE",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="AForceTrulyEvil",
    author_url="https://github.com/AForceTrulyEvil",
    proof=Proof.HARDWARE,
    proof_note="Used and CPU-measured by the author on one MKI (TESTING.md).",
    doc="Track machine: Two detuned square waves hammered by a stepped modulator: a drone that does not sit still.",
    linked=(
        Linked("papa_core", "modules/pulse-drone/papa_core.s", cpu="5475", dram=True),
        Linked("pp_eng", "modules/pulse-drone/pp_eng.s", cpu="5475", dram=True),
        Linked("pp_tab", "modules/pulse-drone/pp_tab.s", cpu="5475", dram=True),
    ),
)
