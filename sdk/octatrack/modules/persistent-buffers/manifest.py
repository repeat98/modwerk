"""PERSISTENT BUFFERS -- recorder buffers survive project save / load.

On PROJECT SAVE, non-empty Flex recorder slots 128-135 are written to
BUFFERS/REC1.wav..REC8.wav under the project. On PROJECT LOAD / RELOAD,
existing files are loaded back into the same slots. On Modwerk the four
octabam STORE detours are replaced by subscriptions to ev_project_store,
ev_banks_loaded, ev_bank_loaded and ev_project_reloaded (events.json).
"""

import os

from remix.schema import Category, Proof, Gate, Kind, Linked, Module

_HERE = os.path.relpath(os.path.dirname(os.path.realpath(__file__)))

MODULE = Module(
    name="persistent-buffers",
    key="PERSISTENT BUFFERS",
    kind=Kind.CF_PATCH,
    category=Category.PARTS,
    author="ilia-murzinov",
    author_url="https://github.com/ilia-murzinov",
    proof=Proof.HARDWARE,
    proof_note="octabam verify_persistent_buffers; author MKII R2–R7 (17–22 Oct 2026). "
               "Modwerk: runtime.json subscriptions to stock project events (no STORE detours). "
               "Link gate in verify.py; Modwerk USB/package exercise pending on beta base.",
    doc="On project save, dump non-empty recorder buffers to BUFFERS/RECn.wav; on load, restore.",
    linked=(Linked("pbuf", os.path.join(_HERE, "pbuf.s"), dram=True),),
    conflicts=(
        (
            "BUFFER SAVER",
            "both write recorder buffers at PROJECT SAVE",
        ),
    ),
    gates=(Gate("modules/persistent-buffers/verify.py", remix_arg=False),),
)