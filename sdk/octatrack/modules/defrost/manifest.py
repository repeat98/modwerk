"""DEFROST -- a frozen Echo Freeze Delay fades out on STOP or a Part change instead of playing on.

On STOP, every track whose FX2 is the stock DELAY and can loop forever (LOCK on,
or FB at 127) drops its FB to 60 (over 0.3 s), so the repeats die away like a normal echo
tail; its own FB comes back at PLAY or 20 s later. On a Part change (another
Part, or a pattern of another bank) that keeps DELAY on the track it fades the
same way until the track's first trig loads the new Part, or for 4 to 60 s, by TIME and tempo; another effect
there is left alone. SEND and LOCK are left alone; STOP, STOP, STOP stays stock's.

No stock code is patched: the module reads the base's UI tick (runtime.json:
module_tick) and audio frame (which tracks start a voice), the transport and tempo words and the bank and Part playing and loaded on each track, and writes
only FB of a fading track: in its live lane, the scene
output and both copies of its DSP frame record. No DSP code, no project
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
    doc="A frozen Echo Freeze Delay dies away on STOP and on a Part change.",
    linked=(
        Linked("defrost", os.path.join(_HERE, "defrost_core.s")),
    ),
    gates=(Gate("modules/defrost/verify.py", remix_arg=False),),
)
