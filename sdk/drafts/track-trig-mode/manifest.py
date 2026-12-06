"""TRACK TRIG MODE -- each audio track keeps its own trig mode (CHROMATIC,
SLOTS or SLICES); TRACKS, QUICK MUTE and DELAY CONTROL stay global.

No stock code is patched. The module reads the base's UI tick and two project
hooks (runtime.json: module_tick, ev_banks_load, ev_project_new). Once a tick
it compares stock's trig mode word (0x460d16f0), the current track byte
(0x100b14cc) and MIDI mode (0x80000012) with what it saw last, and writes the
trig mode word only on a track change or a step out of a global mode,
then calls stock's trig mode redraw (0x4004581c, no arguments). Inferred
from those words' documented meaning (playmodes INVESTIGATION.md); not yet run
on a unit. No DSP code, no project bytes, no setting.

Idea: Hteah (ot-mods, via octabam's track-trig-mode). Modwerk's own code.
"""

import os

from remix.schema import Category, Gate, Kind, Linked, Module, Proof

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))

MODULE = Module(
    name="track-trig-mode",
    key="TRACK TRIG MODE",
    kind=Kind.CF_PATCH,
    category=Category.FIXES,
    author="repeat98",
    author_url="https://github.com/repeat98",
    proof=Proof.UNTESTED,
    proof_note="Host gate only (verify.py); not run on a unit or the emulator yet.",
    doc="Each audio track keeps its own CHROMATIC, SLOTS or SLICES trig mode; changing track brings it back.",
    linked=(
        Linked("trackmode", os.path.join(_HERE, "track_trig_mode_core.s")),
    ),
    gates=(Gate("modules/track-trig-mode/verify.py", remix_arg=False),),
)
