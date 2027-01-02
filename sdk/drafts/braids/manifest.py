"""BRAIDS: the Braids macro oscillator (Emilie Gillet, MIT) as a track machine."""
from remix.schema import Category, Kind, Linked, Module, Proof

MODULE = Module(
    name="braids",
    key="BRAIDS",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="A Force Truly Evil",
    author_url="https://github.com/AForceTrulyEvil",
    proof=Proof.RENDER,
    proof_note="Emulator build; the private version was tried on one MKI.",
    doc="Track machine: the Braids macro oscillator, 47 models.",
    linked=(
            Linked("braids_core", "modules/braids/braids_core.s", cpu="5475", dram=True),
            Linked("braids_res", "modules/braids/braids_res.s", cpu="5475", dram=True),
            Linked("braids_ana", "modules/braids/braids_ana.s", cpu="5475", dram=True),
            Linked("braids_dig", "modules/braids/braids_dig.s", cpu="5475", dram=True),
            Linked("braids_mac", "modules/braids/braids_mac.s", cpu="5475", dram=True),
            Linked("braids_rnd", "modules/braids/braids_rnd.s", cpu="5475", dram=True),
            Linked("braids_glue", "modules/braids/braids_glue.s", cpu="5475", dram=True),
    ),
)
