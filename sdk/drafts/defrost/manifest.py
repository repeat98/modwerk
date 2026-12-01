"""DEFROST -- a frozen Echo Freeze Delay fades out on STOP or a Part change instead of playing on.

On STOP, or when the Part changes (another Part, or a pattern of another bank),
every track whose FX2 is the stock DELAY and can loop forever (LOCK on, or FB
at 127) drops its FB (to 105 at STOP, 122 at a Part change), so the repeats die away like a normal echo tail;
at PLAY (or after 20 s of playing) the track's own FB comes back. SEND and LOCK are
left alone. STOP, STOP, STOP stays stock's (it already cuts the echo at once),
and a Part whose FX2 on that track is another effect cuts it at once too.

No stock code is patched: the module reads the base's UI tick (runtime.json:
module_tick), the transport word and the current bank and Part, and writes
only FB of a fading track: in its live lane, the scene output and both copies
of its DSP frame record. No DSP code, no project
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
    proof_note="Host gate; heard on one MKI over USB (STOP fade, PLAY, Part change in an arrangement), 1 December 2026.",
    doc="A frozen Echo Freeze Delay dies away on STOP or a Part change: FB drops until PLAY.",
    linked=(
        Linked("defrost", os.path.join(_HERE, "defrost_core.s")),
    ),
    gates=(Gate("modules/defrost/verify.py", remix_arg=False),),
)
