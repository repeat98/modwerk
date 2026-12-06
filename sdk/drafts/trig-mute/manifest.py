"""TRIG MUTE -- in GRID RECORDING, hold steps of an audio track and press FUNC to
mute or unmute their trigs.

Modwerk's own implementation. No stock code is patched: the module reads the
base's key event (runtime.json: module_key) and takes FUNC only while a trig
key of the current audio track is held in GRID RECORDING. The mute is kept in
this unit's RAM, per pattern and track of the current bank. Silencing a muted
trig as it plays and blinking its LED need base hooks that do not exist yet
(README, "Needs from the base"): until then the mute is marked but not heard.
No DSP code, no setting.
"""

import os

from remix.schema import Category, Gate, Kind, Linked, Module, Proof

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))

MODULE = Module(
    name="trig-mute",
    key="TRIG MUTE",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="repeat98",
    author_url="https://github.com/repeat98",
    proof=Proof.UNTESTED,
    proof_note="Host gate only (verify.py); not run on a unit or in ot_emu.",
    doc="TRIG + FUNC in GRID RECORDING mutes or unmutes the held trigs (playback needs a base hook).",
    linked=(
        Linked("trigmute", os.path.join(_HERE, "trig_mute_core.s")),
    ),
    gates=(Gate("modules/trig-mute/verify.py", remix_arg=False),),
)
