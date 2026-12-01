"""DEFROST -- a frozen Echo Freeze Delay fades out on STOP or a Part change instead of playing on.

On STOP, or when the Part changes (another Part, or a pattern of another bank),
every track whose FX2 is the stock DELAY with LOCK on fades its delay VOL to
zero over 3 s, then FB and LOCK go to 0 so the line empties silently. The
track's next trig rebuilds its frame record from the Part, so nothing is saved.
STOP, STOP, STOP stays stock's (it already cuts the echo at once).

No stock code is patched: the module reads the base's UI tick (runtime.json:
module_tick), the transport word and the current bank and Part, and writes
only FX2 bytes of a fading track's DSP frame record. No DSP code, no project
bytes, no setting.
"""

import os

from remix.schema import Category, Gate, Kind, Linked, Module, Proof

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))

MODULE = Module(
    name="defrost",
    key="DEFROST",
    kind=Kind.CF_PATCH,
    category=Category.TRACK,
    author="Andrey-Sidorkin",
    author_url="https://github.com/Andrey-Sidorkin",
    proof=Proof.UNTESTED,
    proof_note="Host gate only; record layout read on an MKI through the developer base.",
    doc="A frozen Echo Freeze Delay fades out over 3 s on STOP or a Part change.",
    linked=(
        Linked("defrost", os.path.join(_HERE, "defrost_core.s")),
    ),
    gates=(Gate("modules/defrost/verify.py", remix_arg=False),),
)
