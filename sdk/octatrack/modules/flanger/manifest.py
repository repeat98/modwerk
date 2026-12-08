"""FLANGER -- a through-zero flanger for FX1 or FX2 of any track.

One line a channel, read at a fixed reference tap 128 samples back and at a tap that sweeps around it, so
with MAN at 0 the sweep passes through the reference (the through-zero point, where POL NEG cancels the
track). SPD sets the sweep's rate, or SYNC a note value at the project's tempo; DEP its depth; MAN moves its
centre away from zero for a classic flange; FB (signed) feeds the swept tap back; MIX blends it in.

An insert with a 2,048-word buffer from its slot (the base read from the allocator at init, so it runs on
FX1 and FX2 of any track, on both cores) and its state in its own r7 block, $00-$3f, which init clears.
verify.py holds engine.asm to reference.py's model bit for bit in dsp_host; it has not run on a unit yet.
Idea: Sam Banks, the through-zero flanger mode of octabam's MODULATION; the design and code are Modwerk's own.
"""

from remix.schema import (BusRole, Category, Claims, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, Proof, YBase)

P, B, S, W = Formatter.PLAIN, Formatter.BIPOLAR, Formatter.STEPPED, Formatter.WIDE_STEPPED

MODULE = Module(
    name="flanger",
    key="TZ FLANGER",
    kind=Kind.DSP_EFFECT,
    doc="Through-zero flanger: SPD or a tempo-synced SYNC, DEP, signed FB, MAN, MIX, POL.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact in dsp_host against reference.py; not run on a unit yet",

    menu=MenuEntry(
        # Preferred only: the Modwerk base gives the effect its own id at install.
        fx2_id=0x17,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"TZFL",
        fullname=b"TZ FLANGER",  # stock has a FLANGER
        build_tag=False,
    ),

    params=(
        Param(b"SPD", 40, 128, active=True, formatter=P,
              doc="sweep rate with SYNC FREE: 0.03 Hz at 0 to 10 Hz at 127, a cube (0.33 Hz at 40, 1.3 Hz at 64)"),
        Param(b"DEP", 64, 128, active=True, formatter=P,
              doc="sweep depth, up to 2.9 ms either side of MAN's centre, a square law"),
        Param(b"FB", 64, 128, active=True, formatter=B,
              doc="feedback of the swept tap: 64 none, up for positive, down for negative, -0.9 to +0.89"),
        Param(b"MAN", 0, 128, active=True, formatter=P,
              doc="the sweep's centre: 0 is the through-zero point, 127 is 8.6 ms past it"),
        Param(b"", 0),
        Param(b"MIX", 127, 128, active=True, formatter=P,
              doc="how much swept tap: 0 is the track alone (2.9 ms late), 127 half and half"),
        Param(b"SYNC", 0, 9, active=True, formatter=W,
              labels=("FREE", "8BAR", "4BAR", "2BAR", "1BAR", "1/2", "1/4", "1/8", "1/16"),
              doc="FREE: SPD sets the rate; a note value: one sweep cycle that long at the project's tempo"),
        Param(b"", 0),
        Param(b"POL", 0, 2, active=True, formatter=S, labels=("POS", "NEG"),
              doc="the swept tap's polarity: NEG cancels the track at the through-zero point"),
        Param(b"", 0), Param(b"", 0), Param(b"", 0),
    ),

    dsp=DspSection(
        asm="modules/flanger/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,         # no absolute Y: the buffer comes from the allocator
        r7_latch_slot=None,
        gate_label=None,
    ),

    # Two 1,024-word lines out of the 3,072 an FX1 slot gives (an FX2 slot gives 16,384), well short of
    # Sidechain Compressor's key window at +$3DFE.
    claims=Claims(stock_instance_buffer=True, buffer_words=2048),
    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/flanger/verify.py", remix_arg=False),),
    # Every setting runs the same sample code; SYNC on a note value adds the tempo read to the call setup.
    dear={"SPD": 127, "DEP": 127, "FB": 120, "MAN": 127, "MIX": 127, "SYNC": 8, "POL": 1},
)
