"""PAGE LOOP -- in GRID RECORDING, PAGE held + trig 1-4 loops that 16-step page of the
current track while the other tracks play the whole pattern; the track lands in time.

How: the sequencer's step pass adds one to each track's step byte (0x800064d0 + track)
and clears it at the track's length. Two detours a pass hand those moments to
pageloop.c (pl_step, pl_wrap), which store the page's step for the looped track and
keep its true position for the length compare. The key comes through the base's
module_key event (runtime.json), so no stock key code is patched: the trig press and
release are taken, and stock's own PAGE-used flag (0x460d1754, which PAGE + REC/PLAY/STOP
set) keeps PAGE's release from flipping the page.

Sites read from the owner's original 1.40C and guarded by their stock bytes; no
module or the base patches them. Untested on a unit (TESTING.md).
"""
import os

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Proof
from remix.stock_guard import stock_guard

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))

MODULE = Module(
    name="page-loop",
    key="PAGE LOOP",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.UNTESTED,
    proof_note="Host gate (verify.py); not run on a unit or the emulator yet.",
    doc="PAGE + trig 1-4 in GRID RECORDING loops one page of the current track, in time.",
    linked=(Linked("pageloop", os.path.join(_HERE, "pageloop_unit.s"), cpu="5475", dram=True),),
    detours=(
        Detour(0x400a3d72, stock_guard(0x400a3d72, 6, "98ac9b0b1fad1c8c55f7b672ec72eac135e80dcd1b7718688c72e8e6e0ca6c72"),
               "pageloop", "pl_audio_step", "audio step pass: the looped track's page step", kind="jmp"),
        Detour(0x400a3d90, stock_guard(0x400a3d90, 6, "8f54586b4c49f76f3a3b30fdd5048551bcebf5590e7be4650cc39d6d68ec3293"),
               "pageloop", "pl_audio_wrap", "audio track at its length: the page's first step", kind="jmp"),
        Detour(0x400a3e8c, stock_guard(0x400a3e8c, 6, "6ea39b4bcac687774d02d2a96f049d156bfed743a13b8f1c077b0716420e28a5"),
               "pageloop", "pl_midi_step", "MIDI step pass: the looped track's page step", kind="jmp"),
        Detour(0x400a3eb0, stock_guard(0x400a3eb0, 10, "1ffb2b82be53b0d4e31e2bc12f2cbfa574139f6ea60015d052292af5d85e6ce8"),
               "pageloop", "pl_midi_wrap", "MIDI track at its length: the page's first step", kind="jmp", pad_to=10),
    ),
    gates=(Gate("modules/page-loop/verify.py", remix_arg=False),),
)
