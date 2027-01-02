"""RENAME MIDI PARAMETERS -- names of up to four characters for CC1-CC10 on MIDI CONTROL 1 and 2.

Hold CUE and click a knob: stock's name editor opens on it. A name belongs to the MIDI track and the knob for the whole
project, whatever CC number the knob sends, and is kept in ccnames.work in the project folder.

Five stock sites are patched. First, the main page's push of a MIDI knob's label (0x4004e474, six bytes; label.s). Midi Mode 2
(sdk/drafts/midi-cc-slots) patches the same six bytes, so both need a shared base hook there before either is listed.
Second, the operand of the one call of the copy routine in stock's card job 40 (0x400849cc): the module posts that job
with its own record to write its file at once, and every other record gets stock's copy.
The last three are the calls of stock's COPY, PASTE and UNDO MIDI TRACK in its key handlers: the names go along.
Keys, turns and the project's saves and loads come through the base's hooks (runtime.json). rename_midi.c is the logic
(host-tested by verify.py); generate.py compiles it into rename_midi_core.s. No DSP code.
"""
import os

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Proof, SymbolRef
from remix.stock_guard import stock_guard

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))
LABEL = 0x4004e474
TRACK_COPY = 0x4005f448  # operands of the jsr in stock's copy and paste key handlers
TRACK_PASTE = 0x4005ead4
TRACK_UNDO = 0x4005ea8e
JOB_COPY = 0x400849ce  # the operand of job 40's `jsr 0x40016388`

MODULE = Module(
    name="rename-midi-parameters",
    key="RENAME MIDI PARAMETERS",
    kind=Kind.CF_PATCH,
    category=Category.TRACK,
    author="GnocchiBalboa",
    author_url="https://github.com/GnocchiBalboa",
    proof=Proof.UNTESTED,
    proof_note="Host gate on rename_midi.c, and tried on one MKI (TESTING.md). Not qualified.",
    doc="Hold CUE and click a knob on MIDI CONTROL 1 or 2 to name CC1-CC10, per MIDI track.",
    linked=(Linked("rmpcore", os.path.join(_HERE, "rename_midi_core.s")),
            Linked("rmplabel", os.path.join(_HERE, "label.s"))),
    detours=(Detour(LABEL, stock_guard(LABEL, 6, "b681a09a4a86a78a9ef066dd623205250d7b6d90858f7db330ba6eaa2e75b201"),
                    "rmplabel", "rmp_label_site", "the main page's MIDI knob label: the module's name, else stock's",
                    kind="jmp"),),
    symbol_refs=(SymbolRef(JOB_COPY, 0x40016388, "rmpcore", "rmp_copy",
                           "card job 40's copy: the module's own record writes its file, any other is stock's copy"),
                 SymbolRef(TRACK_COPY, 0x40029730, "rmpcore", "rmp_track_copy", "COPY MIDI TRACK takes the names along"),
                 SymbolRef(TRACK_PASTE, 0x4002b62c, "rmpcore", "rmp_track_paste", "PASTE MIDI TRACK brings them"),
                 SymbolRef(TRACK_UNDO, 0x4002b5b4, "rmpcore", "rmp_track_undo", "UNDO MIDI TRACK puts the old ones back")),
    gates=(Gate("modules/rename-midi-parameters/verify.py", remix_arg=False),),
)
