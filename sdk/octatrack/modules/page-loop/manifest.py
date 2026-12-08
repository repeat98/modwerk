"""PAGE LOOP -- loop one 16-step page of one track while you edit, in time.

In GRID RECORDING, hold PAGE and tap trig 1..4: the current track (audio
or MIDI) loops that page while every other track plays the full pattern.
The same combo again ends it, as does a pattern or bank change; the track
is then exactly where it would have been, because the firmware's own
position counter never stopped. A toast says LOOP PAGE n / LOOP OFF.

Hteah's module from Hteah/ot-mods (MIT), as octabam carries it at
ad1523f2 (pull request preparation and gate by 8thmyth); the original
manifest is upstream/modules/page-loop/manifest.py.

What Modwerk changed: the key comes through the base's module_key event
(runtime.json, pl_key) instead of octabam's repoint of the PAGE held
layer's key rows (SymbolRef 0x400beef4 -> PL_KEYS). The six detours have
no base hook (no step hook in the base yet) and stay module sites, each
guarded by the stock bytes' address, length and SHA-256 (the bytes
upstream's manifest names; verify.py checks they agree):
  0x400a3d72 / 0x400a3e8c  the tick's step + 1 (audio / MIDI)
  0x400a3d90 / 0x400a3eb0  the tick's wrap at the track's length
  0x4009bcb6 / 0x4009bde6  transport start / resync sets the steps
The looped track's play step 0x800064d0[t] holds its page's step while a
shadow keeps the true position. PLAY MODES maps the same play step, so the
two are declared a conflict.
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
    author="Hteah",
    author_url="https://github.com/Hteah",
    proof=Proof.UNTESTED,
    proof_note="Modwerk draft, not run on a unit yet. Upstream (reported): octabam's "
               "verify_page_loop passed under the ColdFire port (MKI), with the key on octabam's "
               "layer repoint, not on module_key.",
    doc="GRID REC: PAGE + trig 1-4 loops that page of the current track, in time; "
        "again to stop.",
    linked=(Linked("pl", os.path.join(_HERE, "pageloop.s"), dram=True),),
    detours=(
        Detour(0x400a3d72,
               stock_guard(0x400a3d72, 8, "6d59a4eb10055edd11bce71451ef70e1bea82d09d82e9ef9c396dcb0ef2534cb"),
               "pl", "pl_inc_a", "audio step + 1: the looped track steps through its page", pad_to=8),
        Detour(0x400a3d90,
               stock_guard(0x400a3d90, 6, "8f54586b4c49f76f3a3b30fdd5048551bcebf5590e7be4650cc39d6d68ec3293"),
               "pl", "pl_wrap_a", "audio wrap at the track's length: the page's first step"),
        Detour(0x400a3e8c,
               stock_guard(0x400a3e8c, 8, "939cc479527f43a28617fc1eeaf979eff327082d5329fbc56470a7f6dfee073a"),
               "pl", "pl_inc_m", "MIDI step + 1: the looped track steps through its page", pad_to=8),
        Detour(0x400a3eb0,
               stock_guard(0x400a3eb0, 10, "1ffb2b82be53b0d4e31e2bc12f2cbfa574139f6ea60015d052292af5d85e6ce8"),
               "pl", "pl_wrap_m", "MIDI wrap at the track's length: the page's first step", pad_to=10),
        Detour(0x4009bcb6,
               stock_guard(0x4009bcb6, 8, "9092ac3815871d4ecac499b55082d9f63992f563bf34199ca37b2e30fd15fabf"),
               "pl", "pl_start_a", "transport start / resync set the audio steps: map the looped one", pad_to=8),
        Detour(0x4009bde6,
               stock_guard(0x4009bde6, 6, "8c9e6b6981363f0222bbb312731284b597a77d8430a02466d60631d2a7af49ca"),
               "pl", "pl_start_m", "transport start / resync set the MIDI steps: map the looped one"),
    ),
    gates=(Gate("modules/page-loop/verify.py", remix_arg=False),),
)
