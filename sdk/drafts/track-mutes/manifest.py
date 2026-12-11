from remix.stock_guard import stock_guard
"""TRACK_MUTES -- PROJ > MODWERK > SETTINGS -> TRACK MUTES: OFF (stock T
selects, FUNC+T mutes) or ON (T mutes/unmutes, FUNC+T selects the track).

Default OFF, so installing the module changes nothing until the musician
turns it on. CUE+T stays stock.

The setting is one ot_settings record (events.json): label TRACK MUTES,
choices OFF and ON, apply tm_choose. The base keeps the choice through a
power cycle and applies it again after every change of the installed
modules, so the module grows no PERSONALIZE table, patches no row count
and uses no battery word. 0.1.x grew the PERSONALIZE pointer tables that
Mute Modes also grows; that is gone, so the Mute Modes conflict is dropped.

Stock T1-T8 keys call 0x40040250. FUNC+T is not 0x40040250: the
FUNC-layer keymap sends T1-T8 to 0x40083dfc. FUNC+REC1/REC2 create the
recorder-buffer page unless MIDI_MODE is set (0x40033970 at 0x4002fec8);
with ON that create continues on the MIDI TRACKS page. 0x4005227e is the
UI tick after 0x4001529c: it gathers T and QUICK MUTE chords. 0x40060cfc
is the trig-key dispatcher's tail call: QUICK MUTE latches trig presses.
History of the T and FUNC+T handlers is in TESTING.md.

Play Modes detours 0x40040250 and 0x40060cfc too, so the two cannot share
a set until the base owns the TRACK and trig keys as hooks.

No DSP code, no effect slot, no project bytes: a project saved with the
module loads unchanged on stock.
"""

import os

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Proof

_HERE = os.path.relpath(os.path.dirname(os.path.realpath(__file__)))

TRACK_KEY = 0x40040250
FUNC_TRACK = 0x40083dfc
UI_JSR = 0x4005227e
TRIG_JMP = 0x40060cfc
REC_CREATE = 0x4002fec8

MODULE = Module(
    name="track-mutes",
    key="TRACK MUTES",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="jonathanwardle1992-beep",
    author_url="https://github.com/jonathanwardle1992-beep",
    proof=Proof.UNTESTED,
    proof_note="0.2.0 moves the setting to PROJ > MODWERK > SETTINGS (ot_settings) and ships as a USB package. Not yet run on a unit; the T/FUNC+T handlers are 0.1.33's, whose 0.1.32 card was reported on hardware by one tester.",
    doc="PROJ > MODWERK > SETTINGS -> TRACK MUTES: OFF keeps stock T=select / FUNC+T=mute; ON makes T mute and FUNC+T select.",
    linked=(
        Linked("trackmutes", os.path.join(_HERE, "trackmutes.s")),
    ),
    detours=(
        Detour(
            TRACK_KEY,
            stock_guard(TRACK_KEY, 6, "d6c9f1f60272197a17511f496fc19dd21ddd7df5f1f1ec0cab7a16cad60b0609"),
            "trackmutes",
            "tm_track_key",
            "T1-T8 without FUNC: mute on first down when ON",
            kind="jmp",
        ),
        Detour(
            FUNC_TRACK,
            stock_guard(FUNC_TRACK, 6, "20577862965e35b56da3cc4660ac5df6a325e455467496552d181b68fff15e2d"),
            "trackmutes",
            "tm_func_track",
            "FUNC+T1-T8: select; FUNC+double-tap T: sample list when ON",
            kind="jmp",
        ),
        Detour(
            UI_JSR,
            stock_guard(UI_JSR, 6, "80e3b3bacf0a340cfa364a60bf1e721328e12778ebf4e28c005054d306ca3438"),
            "trackmutes",
            "tm_ui",
            "After 0x4009b290/0x40022c00: apply T and QUICK MUTE chords",
            kind="jmp",
        ),
        Detour(
            TRIG_JMP,
            stock_guard(TRIG_JMP, 6, "24a4ac4652b0df33c702278d799161373e773858168f015ce11c8ae2bd116826"),
            "trackmutes",
            "tm_trig",
            "QUICK MUTE: latch trig 0-15 presses when ON",
            kind="jmp",
        ),
        Detour(
            REC_CREATE,
            stock_guard(REC_CREATE, 6, "afb1e03ec6dcf9b775885009ac3ef7c41009b3b69c2c95a8f9de39127fa6723a"),
            "trackmutes",
            "tm_rec_midi",
            "FUNC+REC1/REC2: still open recorder buffers on the MIDI TRACKS page",
            kind="jmp",
        ),
    ),
    gates=(Gate("modules/track-mutes/verify.py", remix_arg=False),),
)
