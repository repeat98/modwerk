"""SMART RELOAD -- in arranger mode, RELOAD PART brings back the current arranger row's scenes A and B.

Stock's RELOAD PART (FUNC + CUE on the main screen, or RELOAD in the Part menu) copies the saved Part over the working
one, its active scenes with it: in arranger mode the scenes the playing row set are replaced by the Part's saved ones
until the next row. The module steps into the reload at its entry (0x4004aab4; no base hook is there), lets stock
reload, then, only when FUNC + CUE asked for it or the call comes from the Part menu's RELOAD (0x4002dd56), writes
the current row's scenes into the reloaded Part as the arranger's row start (0x4004a100) does. FUNC + CUE counts
also where a module replaces stock's handler (Kits reloads its Kit there): the module finds stock's call for the CUE press (0x40031920) on the stack, reading only. A module's reload by any other way (Kits' lists, Temp Save's undo) stays stock's only. The
message stock then shows says ROW SCENES RELOADED instead of PART n RELOADED when a scene of the row was put back: both callers'
references to the text (0x4005e082, 0x4002dd74) point to the module's own (sr_text). Where another module
answers FUNC + CUE with its own message (Kits), the next UI tick (sr_tick) puts ROW SCENES RELOADED in its place. A "--" side gets the scene the rows above left. Pattern mode, a row of another bank or Part, and a Part with nothing
saved stay stock's reload. OS 1.40C addresses in smart_reload.c and RESEARCH.md; the logic is host-tested by verify.py.
"""

import os

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Proof, SymbolRef
from remix.stock_guard import stock_guard

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))
RELOAD = 0x4004aab4  # stock's RELOAD PART: lea -32(%sp),%sp ; movem.l %d2-%d5/%a2-%a3,(%sp)
TEXT = 0x400b41aa    # stock's PART n RELOADED format, which only its two callers of RELOAD name
TEXT_REFS = (0x4005e082, 0x4002dd74)  # the operand of each caller's pea: FUNC + CUE, the Part menu

MODULE = Module(
    name="smart-reload",
    key="SMART RELOAD",
    kind=Kind.CF_PATCH,
    category=Category.PARTS,  # Parts, Kits and scenes; the site category is scenes
    author="Andrey-Sidorkin",
    author_url="https://github.com/Andrey-Sidorkin",
    proof=Proof.UNTESTED,
    proof_note="0.2.0: host gate (44 checks), ot_emu, and a temporary trial on the developer's MKII (package 1fcd881c, base 80cbb6d4) beside Kits, as the developer reported it. 0.1.0: the developer's MKI, build 0008101dc (base eb667962) beside Arr Rows and Songbook, as the developer reported it.",
    doc="In arranger mode, RELOAD PART brings back the current row's scenes A and B instead of the Part's.",
    linked=(Linked("smart_reload", os.path.join(_HERE, "smart_reload_core.s")),),
    detours=(Detour(RELOAD, stock_guard(RELOAD, 8, "b135c3d26b1fe44c606ada1d8c7b28ee8977c8b535504950904bcaa790480122"),
                    "smart_reload", "sr_reload_entry",
                    "stock's RELOAD PART: the reload, then the arranger row's scenes", kind="jmp", pad_to=8),),
    symbol_refs=tuple(SymbolRef(ref, TEXT, "smart_reload", "sr_text",
                                "the reload's message: ROW SCENES RELOADED when the row's scenes came back, else stock's")
                      for ref in TEXT_REFS),
    gates=(Gate("modules/smart-reload/verify.py", remix_arg=False),),
)
