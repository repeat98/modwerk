"""TEMPO LFO — the project tempo as LFO PMTR destinations TSND (39) and TMPO (40).

USB: runtime.json contributes tm_lfo_pmtr to ot_lfo_pmtr_dest (order 100), two
records in a row (MODWERK_LFO_PMTR_MORE).
Base owns count/formatter/pick/store. after_store: tm_on_store (TSND) swings
PROJECT_BPM24 (0x8000181c) around the setting; tm_on_set_store (TMPO) swings
the setting 0x80000020 and its saved copy. Does not own track speed
(TSPD) and does not claim SPOS / Play Modes remapper sites.

Coordinated map: 30 PROB … 38 TSTR, 39 TSND, 40 TMPO. Catalog PINNED (MOP-257).
"""

import os

from remix.schema import Category, Proof, Gate, Kind, Linked, Module

_HERE = os.path.relpath(os.path.dirname(os.path.realpath(__file__))).replace("\\", "/")

MODULE = Module(
    name="tempo-lfo",
    key="TEMPO",
    kind=Kind.CF_PATCH,
    doc="The project tempo as LFO PMTR destinations TSND (39) and TMPO (40).",
    category=Category.MACHINES,
    author="jonathanwardle1992-beep",
    author_url="https://github.com/jonathanwardle1992-beep",
    proof=Proof.PORT,
    proof_note="MOP-257 catalog pin: Keep mop253/254, measured 624 mop255, "
               "tests.qualification placed under Jon owner-review G. "
               "Contribute TSND=39 → PROJECT_BPM24, TMPO=40 → the tempo setting. "
               "Lea-free / store-free (base-owned).",
    linked=(
        Linked("tempo", f"{_HERE}/unit.s", cpu="5475", dram=True),
    ),
    detours=(),
    gates=(Gate("modules/tempo-lfo/verify.py", remix_arg=False),),
)
