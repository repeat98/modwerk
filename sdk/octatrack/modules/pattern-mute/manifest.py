"""PATTERN MUTE -- a second mute layer per pattern beside stock's project-wide mutes, as on the Digitakt II.

Double-tap FUNC to switch what FUNC + TRACK edits: GLOBAL (stock's own mute, untouched) or PATTERN (this module: the
playing pattern only). No stock site is patched and no stock mute word is rewritten. A pattern-muted audio track is
silenced through the base's hooks (runtime.json): ev_voice_bind drops the fresh voice a trig would start, and
ev_trig_muted tells a machine module which tracks to skip. FUNC + TRACK in the PATTERN layer and the layer switch come
through module_key; the layer view is drawn in module_draw while FUNC is held. The table is kept in the module's own
file in the project folder (patmute.work / patmute.strd), through the base's project hooks.

Logic in pattern_mute.c (host-tested by verify.py); generate.py compiles it into pattern_mute_core.s. Not run on a
unit yet. Idea: octabam's pattern-mute (Sam Banks), after the Digitakt II's mute mode; no octabam code is used.
"""
import os

from remix.schema import Category, Gate, Kind, Linked, Module, Proof

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))

MODULE = Module(
    name="pattern-mute",
    key="PATTERN MUTE",
    kind=Kind.CF_PATCH,
    category=Category.FIXES,
    author="repeat98",
    author_url="https://github.com/repeat98",
    proof=Proof.UNTESTED,
    proof_note="Host gate on pattern_mute.c only. Not run on a unit or in the emulator.",
    doc="Double-tap FUNC for a PATTERN mute layer: FUNC + TRACK then mutes a track in the playing pattern only.",
    linked=(Linked("pmute", os.path.join(_HERE, "pattern_mute_core.s")),),
    gates=(Gate("modules/pattern-mute/verify.py", remix_arg=False),),
)
