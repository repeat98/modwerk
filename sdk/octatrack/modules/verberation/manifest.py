"""VERBERATION -- rooms, plates, halls and a desk-gated reverb for FX2, by sambanks, built on the reverb
stage of Mutable Instruments Clouds (Emilie Gillet: the algorithm, not code).

Ported from sambanks/octabam modules/verberation at ad1523f2 (upstream/ holds the author's files as they were).
The DSP (verberation.asm) plays upstream's bit for bit; its sample loop is the author's faster one (sambanks/octabam
#1539) and its setup is shorter. It is a Griesinger/Dattorro plate of four input allpasses and a
loop of two halves, each two allpasses and a delay, the delay lengths scaled by 0.9682 and the six tank lines by
a further 0.9, a 14,366-word ring in the FX2 slot's instance buffer.

What Modwerk changed: one module. ROOM, PLATE, HALL and 80S stay TYPE's modes; octabam's alias rows (VERB
PLATE/ROOM/HALL on the stock reverbs' ids) and VERB PARTS are not ported, and no stock reverb id is taken. The
stop kill is the base's ev_tail_kill subscriber (stopkill.s, runtime.json), not kill.s's detour of the stock
site: it marks TYPE's field 127 in the frame's DSP record, and the DSP cuts to dry and clears its tank. The
subscriber names the effect id, so the package is pinned to FX2_ID when it is listed. verify.py is upstream's
gate on the shared dsp_gate harness.
"""
from remix.schema import (BusRole, Category, Claims, DspSection, Formatter, Gate, Harness, Kind, Linked, MenuEntry,
                          ModeView, Module, Param, Proof, YBase)

# The id this effect prefers; stopkill.s names it (VB_ID), so the listing pins the package to it. Not a stock id.
FX2_ID = 0x22

MODULE = Module(
    name="verberation", key="VERBERATION", kind=Kind.HYBRID,
    category=Category.TRACK, author="sambanks", author_url="https://github.com/sambanks",
    proof=Proof.RENDER,
    proof_note="verify.py (dsp_host, against upstream's float model of Clouds' reverb); not run on a unit in Modwerk",
    doc="A plate reverb for rooms to halls, after the reverb stage of Mutable Instruments Clouds (Emilie Gillet; Griesinger topology), with a desk-style gate: time, diffusion, gate, high-pass, low-pass, mix; type, size, predelay, modulation depth and rate, input gain. One FX2 slot per instance.",
    menu=MenuEntry(fx2_id=FX2_ID, donor_desc=0x400d5594,
                   abbr=b"VRBN", fullname=b"Verberation", build_tag=False),
    # Page 1 and the defaults are PLATE's view (TYPE 1), laid out as the stock reverbs are: TIME DIFF GATE over
    # HP LP MIX. Page 2 in slots 6-11: TYPE (slot 6), SIZE, PRE on the top row; MOD, RATE, GAIN below.
    params=(
        Param(b"TIME", 82, active=True, formatter=Formatter.PLAIN, doc="decay: loop gain 0.35 to 0.98"),
        Param(b"DIFF", 100, active=True, formatter=Formatter.PLAIN, doc="diffusion; 100 matches Clouds"),
        Param(b"GATE", 0, active=True, formatter=Formatter.PLAIN,
              doc="0 off; holds the tail 52-784 ms after the input goes quiet, then a desk-gate release"),
        Param(b"HP", 20, active=True, formatter=Formatter.PLAIN,
              doc="high-pass inside the tank: 0 off, up to about 1 kHz at 127 (250 Hz at 64)"),
        Param(b"LP", 90, active=True, formatter=Formatter.PLAIN, doc="damping low-pass: lower is darker; 90 matches Clouds"),
        Param(b"MIX", 35, active=True, formatter=Formatter.PLAIN,
              doc="mix: to 64 the wet rises to full over the dry; past 64 the dry fades out; 0 is exactly dry"),
        Param(b"TYPE", 1, 4, active=True, formatter=Formatter.STEPPED,
              labels=("ROOM", "PLAT", "HALL", "80S"),
              doc="the algorithm: ROOM early reflections, HALL a second swung line, 80S a gate keyed on hits"),
        Param(b"SIZE", 127, count=128, active=True, formatter=Formatter.PLAIN,
              doc="room size: the tank's delays from 20 % (0) to full (127); 127 is the original"),
        Param(b"PRE", 0, count=128, active=True, formatter=Formatter.PLAIN,
              doc="predelay, 0 to 69 ms; past the room SIZE leaves it shortens the long delay a little"),
        Param(b"MOD", 64, count=128, active=True, formatter=Formatter.PLAIN,
              doc="depth of the long delay's modulation: 0 static, 64 the original, 127 about four times it"),
        Param(b"RATE", 64, count=128, active=True, formatter=Formatter.PLAIN,
              doc="speed of both modulation LFOs: 0 frozen, 64 the original, 127 about four times it"),
        Param(b"GAIN", 51, count=128, active=True, formatter=Formatter.PLAIN,
              doc="input gain; 51 matches the original Clouds reverb"),
    ),
    # The voicings TYPE lands on (upstream's, chosen by sambanks from renders, 6 Nov 2026): slots 0 TIME, 1 DIFF,
    # 2 GATE, 3 HP, 4 LP, 5 MIX, 7 SIZE, 8 PRE, 9 MOD, 10 RATE, 11 GAIN.
    mode_slot=6,
    mode_views=(
        ModeView(mode=0,                        # ROOM: small, bright, short
                 defaults={0: 70, 1: 90, 2: 0, 3: 30, 4: 105, 5: 35, 7: 35, 8: 0, 9: 30, 10: 64, 11: 60}),
        ModeView(mode=1,                        # PLATE: the full tank
                 defaults={0: 82, 1: 100, 2: 0, 3: 20, 4: 90, 5: 35, 7: 127, 8: 0, 9: 64, 10: 64, 11: 51}),
        ModeView(mode=2,                        # HALL: long, dark, more and slower modulation
                 defaults={0: 108, 1: 110, 2: 0, 3: 25, 4: 60, 5: 41, 7: 127, 8: 0, 9: 100, 10: 40, 11: 51}),
        ModeView(mode=3,                        # 80S: the desk-gated burst, the hit 15 ms ahead of it
                 defaults={0: 118, 1: 110, 2: 26, 3: 40, 4: 80, 5: 64, 7: 90, 8: 27, 9: 64, 10: 64, 11: 80}),
    ),
    dsp=DspSection(asm="modules/verberation/verberation.asm", priority=11,
                   bus_role=BusRole.NONE, ybase=YBase.NEVER,
                   r7_latch_slot=None, gate_label=None),
    claims=Claims(stock_instance_buffer=True, buffer_words=14366),
    linked=(Linked("verberation", "modules/verberation/stopkill.s", cpu="5475", dram=True),),
    harness=Harness(layout_char="H", is_server=False),
    dear={"TIME": 127, "DIFF": 127, "GATE": 127, "HP": 127, "LP": 127, "MIX": 127},
    gates=(Gate("modules/verberation/verify.py", remix_arg=False),),
)
