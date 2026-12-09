from remix.stock_guard import stock_guard
"""PLAY_START -- PROJ > MODWERK > SETTINGS -> PLAY START: OFF (stock
play/pause) or ON ([PLAY] always starts the sequencer from the beginning
and never pauses).

Default OFF, so installing the module changes nothing until the musician
turns it on. STOP, MIDI START/CONTINUE/STOP, and [REC]+[PLAY] stay stock.

The setting is one ot_settings record (events.json): label PLAY START,
choices OFF and ON, apply ps_apply. The base keeps the choice through a
power cycle and applies it again after every change of the installed
modules, so the module grows no PERSONALIZE table, patches no row count,
pokes no ANDY restore length and uses no battery word (0x800000e0 is gone).
Nothing it touches is shared with Mute Modes, so the conflict is dropped.

[PLAY]: stock tests 0x460d1aec at 0x4006181a. When it is not zero the
handler loads TRANSPORT at 0x40061822 and pauses with jsr 0x4009f784 at
0x40061848. When it is zero (the unit the 0.1.9 card ran on) it polls SEQ,
compares at 0x4006187c and pauses with jsr 0x4009f5bc at 0x4006188a. With
ON, each of the four sites stops the sequencer (0x400a10c8), clears
TRANSPORT and continues at 0x40061892, the stock stopped-PLAY start.

No DSP code, no effect slot, no project bytes: a project saved with the
module loads unchanged on stock.
"""

import os

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Proof

_HERE = os.path.relpath(os.path.dirname(os.path.realpath(__file__)))

PLAY_STATE_LOAD = 0x40061822
PLAY_PAUSE_JSR = 0x40061848
PLAY_ALT_CMP = 0x4006187c
PLAY_SEQPAUSE_JSR = 0x4006188a

MODULE = Module(
    name="play-start",
    key="PLAY START",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="jonathanwardle1992-beep",
    author_url="https://github.com/jonathanwardle1992-beep",
    proof=Proof.UNTESTED,
    proof_note="Settings record not yet run on a unit or in ot_emu. The 0.1.9 card (PERSONALIZE build) restarted from step 1 on a unit with 0x460d1aec == 0; the same four detours are kept.",
    doc="PROJ > MODWERK > SETTINGS -> PLAY START: OFF keeps stock play/pause; ON makes [PLAY] always start from the beginning.",
    linked=(
        Linked("playstart", os.path.join(_HERE, "playstart.s")),
    ),
    detours=(
        Detour(
            PLAY_STATE_LOAD,
            stock_guard(PLAY_STATE_LOAD, 6, "030bad78a2e80cb7a308438ef961832c22203d0af66c3bab24845253473ab91c"),
            "playstart",
            "ps_gate",
            "[PLAY] 1aec!=0: when PLAY START is ON, playing or paused starts from the beginning",
        ),
        Detour(
            PLAY_PAUSE_JSR,
            stock_guard(PLAY_PAUSE_JSR, 6, "343d2481a9a601d9465f975937d51a99a916cc3a4183bf09dbfbc55fb5ab70d3"),
            "playstart",
            "ps_pause",
            "[PLAY] 1aec!=0: replace pause jsr",
        ),
        Detour(
            PLAY_ALT_CMP,
            stock_guard(PLAY_ALT_CMP, 6, "7bc4acbcd952120b8eb9fe6fb2121f99b5ca60ae4b1f00224d9e9667386ee281"),
            "playstart",
            "ps_alt",
            "[PLAY] 1aec==0: SEQ playing or paused starts from the beginning",
        ),
        Detour(
            PLAY_SEQPAUSE_JSR,
            stock_guard(PLAY_SEQPAUSE_JSR, 6, "3e28fad13d0c74f1ed5ea725d3b88d97b943c83dc80c32074b599549667601df"),
            "playstart",
            "ps_seqpause",
            "[PLAY] 1aec==0: replace seqpause jsr",
        ),
    ),
    gates=(Gate("modules/play-start/verify.py", remix_arg=False),),
)
