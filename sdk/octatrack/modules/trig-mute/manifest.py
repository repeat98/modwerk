"""TRIG MUTE -- GRID RECORDING: hold a step and press FUNC to mute or unmute
its trig. A muted trig keeps its locks and condition but does not play;
its red LED blinks.

Hteah's module from Hteah/ot-mods (MIT), as octabam carries it at
ad1523f2 (pull request preparation and gate by 8thmyth); the original
manifest is upstream/modules/trig-mute/manifest.py.

The mute is stored in the trig word's condition (bits 6-0): stock uses
0..64, a muted trig holds condition + 65. So the pattern carries it through
save, load, the battery copy, copy and paste with no file or battery RAM of
its own. 7:8 and 8:8 (63, 64) leave no room and cannot be muted. Stock
without TRIG MUTE clamps a condition above 64 to 64 when it loads the
pattern: a muted trig becomes an 8:8 trig and its own condition is lost.

What Modwerk changed: the key comes through the base's module_key event
(runtime.json, tmu_key) instead of octabam's repoint of the trig-held
layer's key rows (0x400bee78 -> TMU_KEYS). The five detours and the poke
have no base hook and stay module sites, each guarded by the stock bytes'
address, length and SHA-256 (the bytes upstream's manifest names; verify.py
checks they agree):
  0x4009d34e  step handler, the condition test: a muted trig fails it
  0x4002ce78  condition label: the trig's own condition
  0x4002daea / 0x4002db72  condition edit (audio): edits the trig's own
              condition, keeps the mute
  0x40034346  lock-flash pass exit: muted trigs' red LEDs blink
  0x4009a858  the pattern check after a load clamps a condition > 64 to 64
              (8:8): it now lets 65..127 through
"""

import os

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Poke, Proof
from remix.stock_guard import stock_guard

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))

MODULE = Module(
    name="trig-mute",
    key="TRIG MUTE",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="Hteah",
    author_url="https://github.com/Hteah",
    proof=Proof.UNTESTED,
    proof_note="Modwerk draft, not built or run on a unit yet. Upstream (reported): octabam's "
               "verify_trig_mute passed under the ColdFire port (MKI), with the key on octabam's "
               "layer repoint, not on module_key.",
    doc="GRID REC: hold a step + FUNC mutes or unmutes its trig (kept with the pattern; "
        "the LED blinks). Without TRIG MUTE, a muted trig plays again, and a load turns it "
        "into an 8:8 trig.",
    linked=(Linked("tmu", os.path.join(_HERE, "trigmute.s"), dram=True),),
    detours=(
        Detour(0x4009d34e,
               stock_guard(0x4009d34e, 6, "47c54e1ff4a402ce74c76a98160a8fdb1f202675c61493ce9b207522c7b2db90"),
               "tmu", "tmu_gate", "step handler: a muted trig fails its condition test"),
        Detour(0x4002ce78,
               stock_guard(0x4002ce78, 10, "7994e22410a5e35dad6c705f6d56a3a1578232d4b21916e22840e31f13ec7025"),
               "tmu", "tmu_lbl", "condition label: show a muted trig's own condition", pad_to=10),
        Detour(0x4002daea,
               stock_guard(0x4002daea, 8, "3b7030fac795c693cc1be48348c23fe31dda9351e38ba57e81a3ed830a1efd46"),
               "tmu", "tmu_rd", "condition edit: read a muted trig's own condition", pad_to=8),
        Detour(0x4002db72,
               stock_guard(0x4002db72, 8, "0ac1901770a64c99846731833c7409f839a0d7b9791dbc339f3868982bda8a0c"),
               "tmu", "tmu_wr", "condition edit: keep the mute on write", pad_to=8),
        Detour(0x40034346,
               stock_guard(0x40034346, 8, "b099a68dd23ecbe9931e6d580860fb0b6bb8d8ee33b8e0f9db42dd1013b57642"),
               "tmu", "tmu_led", "lock-flash pass: blink muted trigs' red LEDs", pad_to=8),
    ),
    pokes=(
        Poke(0x4009a858,
             stock_guard(0x4009a858, 2, "09a96df38e708907d30031a101a89249329ee94c55aba34c1ff971bfce8cafcb"),
             bytes.fromhex("7e7f"),
             "pattern check after a load: conditions up to 127 pass (stock clamps > 64 to 8:8)"),
    ),
    gates=(Gate("modules/trig-mute/verify.py", remix_arg=False),),
)
