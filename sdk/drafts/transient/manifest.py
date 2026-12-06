"""TRANSIENT -- a transient shaper with no threshold, for FX1 or FX2 of any track.

ATCK raises or softens each onset, SUST lengthens or tightens each tail, by up to 12 dB either way. The
detector follows the louder channel's level in log2 units, so the same setting does the same thing to a quiet
hit and a loud one: a fast follower against two slow references, one that rises with TIME (5-50 ms) and one
that falls slowly. OUT trims the output by +-12 dB and MIX blends the dry signal back in.

A buffer-free insert (no allocator, no bus role, no absolute Y), so it runs on FX1 or FX2 of any track and on
both cores. State lives in its own r7 block, $00-$0f, which init writes every time the effect is selected.
verify.py holds engine.asm to reference.py's model bit for bit in dsp_host. Not yet run on a unit.
"""

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

P, B = Formatter.PLAIN, Formatter.BIPOLAR

MODULE = Module(
    name="transient",
    key="TRANSIENT",
    kind=Kind.DSP_EFFECT,
    doc="Transient shaper with no threshold: ATCK, SUST, TIME, OUT, MIX.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against reference.py in dsp_host; not yet run on a unit",

    menu=MenuEntry(
        # Preferred only: the Modwerk base gives the effect its own id at install.
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"TRNS",
        fullname=b"Transient",
        build_tag=False,
    ),

    params=(
        Param(b"ATCK", 64, 128, active=True, formatter=B,
              doc="onset gain: -12 dB at -64, +12 dB at +63, 0 untouched"),
        Param(b"SUST", 64, 128, active=True, formatter=B,
              doc="tail gain: -12 dB at -64, +12 dB at +63, 0 untouched"),
        Param(b"TIME", 40, 128, active=True, formatter=P,
              doc="how long an onset counts: 5 ms at 0 to 50 ms at 127"),
        Param(b"OUT", 64, 128, active=True, formatter=B,
              doc="output trim, -12 to +12 dB"),
        Param(b"MIX", 127, 128, active=True, formatter=P,
              doc="dry/shaped blend; 127 is fully shaped, 0 exactly dry"),
        Param(),
        Param(), Param(), Param(), Param(), Param(), Param(),
    ),

    dsp=DspSection(
        asm="modules/transient/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,         # no absolute Y
        r7_latch_slot=None,
        gate_label=None,
    ),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/transient/verify.py", remix_arg=False),),
    # The sample loop is branch-free; MIX below 127 runs the whole mix, the rest only moves the gain.
    dear={"ATCK": 127, "SUST": 127, "TIME": 127, "OUT": 127, "MIX": 100},
)
