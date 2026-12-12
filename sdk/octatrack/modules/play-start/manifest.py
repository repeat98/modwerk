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

[PLAY]: stock tests 0x460d1aec at 0x4006181a; it is not zero in arranger
mode, and that branch is left to stock (ON and OFF behave alike there). In
pattern mode stock polls SEQ, compares at 0x4006187c, runs the LIVE REC
test at 0x40061882 and pauses with jsr 0x4009f5bc at 0x4006188a. With ON,
paused restarts at 0x4006187c; playing keeps the LIVE REC test (while live
recording, [PLAY] ended the recording and started again from step 1 on the
author's unit, the same ON or OFF) and the pause at 0x4006188a becomes a
restart: stop the sequencer (0x400a10c8), clear TRANSPORT and
continue at 0x40061892, the stock stopped-PLAY start.

No DSP code, no effect slot, no project bytes: a project saved with the
module loads unchanged on stock.
"""

import os

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Proof

_HERE = os.path.relpath(os.path.dirname(os.path.realpath(__file__)))

PLAY_ALT_CMP = 0x4006187c
PLAY_SEQPAUSE_JSR = 0x4006188a

MODULE = Module(
    name="play-start",
    key="PLAY START",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="jonathanwardle1992-beep",
    author_url="https://github.com/jonathanwardle1992-beep",
    proof=Proof.HARDWARE,
    proof_note="0.2.0 build a2b33aed2 (package 372f41b8) ran on the author's MKII, OS 1.40C: flashed base 0.8.5 (Keep, power cycle, USB sync, Undo) and development twin ad5835d6 (test:procedure). Package fc5edb16, without the two arranger-mode detours and with the LIVE REC test kept with ON, ran on the same MKII on 9 December 2026: test:procedure, the [PLAY] timing and the ON/OFF comparison in arranger mode and while live recording on twin ad5835d6; Keep and power cycle on flashed base 0.8.6. USB sync and Undo were not rerun on it.",
    doc="PROJ > MODWERK > SETTINGS -> PLAY START: OFF keeps stock play/pause; ON makes [PLAY] always start from the beginning.",
    linked=(
        Linked("playstart", os.path.join(_HERE, "playstart.s")),
    ),
    detours=(
        Detour(
            PLAY_ALT_CMP,
            stock_guard(PLAY_ALT_CMP, 6, "7bc4acbcd952120b8eb9fe6fb2121f99b5ca60ae4b1f00224d9e9667386ee281"),
            "playstart",
            "ps_alt",
            "[PLAY] pattern mode: with ON, paused restarts; playing keeps the stock LIVE REC test",
        ),
        Detour(
            PLAY_SEQPAUSE_JSR,
            stock_guard(PLAY_SEQPAUSE_JSR, 6, "3e28fad13d0c74f1ed5ea725d3b88d97b943c83dc80c32074b599549667601df"),
            "playstart",
            "ps_seqpause",
            "[PLAY] pattern mode: with ON, the pause becomes a restart",
        ),
    ),
    gates=(Gate("modules/play-start/verify.py", remix_arg=False),),
)
