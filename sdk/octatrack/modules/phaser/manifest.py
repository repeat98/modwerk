"""PHASER -- a multi-stage all-pass phaser for FX1 or FX2 of any track.

STGS (page 2, slot 6) picks 4, 6, 8 or 12 first-order all-pass stages on one swept coefficient, so 2, 3, 4 or 6
notches move through the sound. SPD, DEP, FB, CENT and MIX are on page 1; SYNC (page 2, slot 8) sets SPD free in Hz
or to one cycle in 8 bars down to 1/16 at the project's tempo.

A buffer-free insert (no allocator, no bus role, no absolute Y), so it runs on FX1 or FX2 of any track and on both
cores. State lives in its own r7 block, $00-$4f, which init clears every time the effect is selected. verify.py holds
engine.asm to reference.py's model bit for bit in dsp_host. Not tested on a unit yet.
"""

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

P, S, B = Formatter.PLAIN, Formatter.STEPPED, Formatter.BIPOLAR

MODULE = Module(
    name="phaser",
    key="PHASER 4-12",
    kind=Kind.DSP_EFFECT,
    doc="Multi-stage all-pass phaser (4, 6, 8 or 12 stages): SPD, DEP, FB, CENT, MIX, STGS, SYNC.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against reference.py in dsp_host (6 Dec 2026); not run on a unit",

    menu=MenuEntry(
        # Preferred only: the Modwerk base gives the effect its own id at install.
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"PH12",
        fullname=b"Phaser 4-12",   # not stock's PHASER, which stays in the list beside it
        build_tag=False,
    ),

    params=(
        Param(b"SPD", 40, 128, active=True, formatter=P,
              doc="sweep speed: FREE about 0.04 to 7.8 Hz; BEAT one sweep in 8 bars (0) to 1/16 (112-127)"),
        Param(b"DEP", 80, 128, active=True, formatter=P,
              doc="sweep depth around CENT; 0 holds the notches still"),
        Param(b"FB", 64, 128, active=True, formatter=B,
              doc="feedback: right of centre sharpens the notches' peaks, left the other set; centre none"),
        Param(b"CENT", 64, 128, active=True, formatter=P,
              doc="sweep centre, from about 80 Hz (0) to about 10 kHz (127)"),
        Param(b"MIX", 127, 128, active=True, formatter=P,
              doc="0 the dry track; 127 dry and swept equal, the deepest notches"),
        Param(),
        Param(b"STGS", 0, 4, active=True, formatter=S, labels=(" 4 ", " 6 ", " 8 ", " 12 "),
              doc="all-pass stages: 4, 6, 8 or 12 (2, 3, 4 or 6 notches)"),
        Param(),
        Param(b"SYNC", 0, 2, active=True, formatter=S, labels=("FREE", "BEAT"),
              doc="FREE: SPD in Hz; BEAT: SPD picks a note length at the project's tempo"),
        Param(), Param(), Param(),
    ),

    dsp=DspSection(
        asm="modules/phaser/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,         # no absolute Y
        r7_latch_slot=None,
        gate_label=None,
    ),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/phaser/verify.py", remix_arg=False),),
    # 12 stages is the dearest; BEAT adds the tempo read once a call. The rest does not gate work.
    dear={"SPD": 127, "DEP": 127, "FB": 127, "CENT": 127, "MIX": 127, "STGS": 3, "SYNC": 1},
)
