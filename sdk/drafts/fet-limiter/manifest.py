"""FET LIMITER -- a per-track peak limiter for FX1 or FX2, voiced after the 1960s FET studio limiters.

No threshold knob: INPT drives into a fixed threshold that each RAT step sets (4:1, 8:1, 12:1, 20:1, and ALL,
which over-compresses). ATK sets a 800 us to 20 us attack, REL a 1.1 s to 50 ms release with two stages, so a
short peak lets go quickly and held limiting at REL's time. OUT sets the level, MIX blends in the dry track
(0 is an exact passthrough). Good as the last stage on a master track.

A buffer-free insert (no allocator, no bus role, no absolute Y), so it runs on FX1 or FX2 of any track and on
both cores. State lives in its own r7 block, $00-$47, which init clears and fills with its tables every time
the effect is selected. verify.py holds engine.asm to reference.py's model bit for bit in dsp_host; it has
not run on a unit yet. Idea: MaMarko's FET76 for octabam; the design and code are Modwerk's own.
"""

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

P, B, S = Formatter.PLAIN, Formatter.BIPOLAR, Formatter.STEPPED

MODULE = Module(
    name="fet-limiter",
    key="FET LIMITER",
    kind=Kind.DSP_EFFECT,
    doc="FET-style peak limiter: INPT into a fixed threshold, RAT 4/8/12/20/ALL, ATK, REL, OUT, MIX.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact in dsp_host against reference.py; not run on a unit yet",

    menu=MenuEntry(
        # Preferred only: the Modwerk base gives the effect its own id at install.
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"FETL",
        fullname=b"FET Limiter",
        build_tag=False,
    ),

    params=(
        Param(b"INPT", 64, 128, active=True, formatter=B,
              doc="input gain into the fixed threshold, 0.375 dB a step: -24 to +23.6 dB; more is more limiting"),
        Param(b"OUT", 64, 128, active=True, formatter=B,
              doc="output level, 0.375 dB a step: -24 to +23.6 dB"),
        Param(b"ATK", 96, 128, active=True, formatter=P,
              doc="attack: 0 is 800 us, 127 is 20 us"),
        Param(b"REL", 64, 128, active=True, formatter=P,
              doc="release after held limiting: 0 is 1.1 s, 127 is 50 ms; short peaks let go 8 times quicker"),
        Param(b"RAT", 0, 5, active=True, formatter=S, labels=("4:1", "8:1", "12:1", "20:1", "ALL"),
              doc="ratio and its threshold; ALL over-compresses: louder input comes out quieter"),
        Param(b"MIX", 127, 128, active=True, formatter=P,
              doc="dry/limited blend; 0 is the dry track exactly, 127 fully limited"),
        Param(), Param(), Param(), Param(), Param(), Param(),
    ),

    dsp=DspSection(
        asm="modules/fet-limiter/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,         # no absolute Y
        r7_latch_slot=None,
        gate_label=None,
    ),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/fet-limiter/verify.py", remix_arg=False),),
    # Every setting runs the same code; these are the settings perf.py and verify.py call dearest.
    dear={"INPT": 127, "OUT": 64, "ATK": 127, "REL": 127, "RAT": 4, "MIX": 64},
)
