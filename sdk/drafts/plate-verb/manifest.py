"""PLATE VERB -- one reverb for FX2: ROOM, PLATE and HALL, after Dattorro's 1997 plate tank.

An allocator reader on FX2 (its own 16K slot, used as a 15,870-word ring so the slot's last 514 words,
Sidechain Compressor's key window on T3 and T7, stay untouched). Four input allpasses, two cross-fed tank
halves with a modulated allpass each, damping, decay, seven output taps a side. MODE sets the range SIZE and
DECAY move over; PRE is a pre-delay up to 46 ms; GATE is a desk-style gate on the wet. engine.asm is written
by generate.py; verify.py is its render gate.
"""
from remix.schema import (Category, Claims, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, ModeView, Module, Param, YBase)

P, S = Formatter.PLAIN, Formatter.STEPPED

MODULE = Module(
    name="plate-verb",
    key="PLATE VERB",
    kind=Kind.DSP_EFFECT,
    doc="A plate reverb tank with ROOM, PLATE and HALL ranges, a pre-delay and a desk-style gate.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.RENDER, proof_note="verify.py renders in dsp_host; not run on a unit",

    menu=MenuEntry(
        fx2_id=0x1b,                  # a preferred free non-stock id; the base gives its own at install
        donor_desc=0x400d58b8,        # DARK REV; every drawn slot is written below
        abbr=b"PLTV",
        fullname=b"Plate Verb",
        build_tag=False,
    ),

    params=(
        Param(b"SIZE", 90, 128, active=True, formatter=P,
              doc="Tank size inside the MODE's range; moves glide, about 0.7 s across the range"),
        Param(b"DECAY", 96, 128, active=True, formatter=P,
              doc="Tail length: tank feedback over the MODE's range (ROOM 0.20-0.85, PLATE 0.35-0.93, HALL 0.50-0.98)"),
        Param(b"DAMP", 30, 128, active=True, formatter=P,
              doc="High-frequency loss in the tank: 0 bright, 127 dark"),
        Param(b"PRE", 8, 128, active=True, formatter=P,
              doc="Pre-delay, 16 samples (0.36 ms) a step: 0 to 46 ms"),
        Param(b"GATE", 0, 128, active=True, formatter=P,
              doc="0 off; else holds the wet 5.8 ms a step after the input falls quiet, then closes it in about 320 ms"),
        Param(b"MIX", 40, 128, active=True, formatter=P,
              doc="Dry/wet: 0 exact dry, 127 wet only"),
        Param(b"MODE", 1, 3, active=True, formatter=S, labels=("ROOM", "PLATE", "HALL"),
              doc="The range SIZE and DECAY cover: ROOM small and short, PLATE medium, HALL large and long"),
        Param(), Param(), Param(), Param(), Param(),
    ),
    mode_slot=6,
    mode_views=(
        ModeView(0, defaults={0: 64, 1: 60, 2: 50, 3: 0, 4: 0, 5: 30}),
        ModeView(1, defaults={0: 90, 1: 96, 2: 30, 3: 8, 4: 0, 5: 40}),
        ModeView(2, defaults={0: 110, 1: 96, 2: 60, 3: 24, 4: 0, 5: 45}),
    ),

    dsp=DspSection(
        asm="modules/plate-verb/engine.asm",
        # BYTE-LOAD-BEARING: the donor region is packed in this order.
        priority=35,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    claims=Claims(stock_instance_buffer=True, buffer_words=15870),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/plate-verb/verify.py", remix_arg=False),),
    # The sample loop's work is the same at every setting; HALL at full size with the gate on runs every branch.
    dear={"SIZE": 127, "DECAY": 127, "DAMP": 127, "PRE": 127, "GATE": 127, "MIX": 127, "MODE": 2},
)
