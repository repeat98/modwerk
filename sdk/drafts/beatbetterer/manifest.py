"""Beatbetterer -- a one-knob loudness enhancer for FX1 or FX2 of any track.

AMT on page 1 blends an original three-band dynamics process into the dry
track; 0 is bit-exact passthrough. MODE on page 2 selects one of four voicings
of that one process: PUNCH, GLOSS, SMOOTH and TIGHT. The DSP does all the work;
the ColdFire only forwards the knob words. State lives in the effect's own r7
block and init clears it, so it needs no allocator, bus or absolute Y memory.

verify.py holds engine.asm to reference.py's model bit for bit in dsp_host
(all modes, automation, splits, LFO bits, dirty state, two instances), checks
exact bypass at AMT 0, exact silence and settled tails. Hardware is not yet
tested.
"""

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

P, S = Formatter.PLAIN, Formatter.STEPPED

MODULE = Module(
    name="beatbetterer",
    key="BEATBETTERER",
    kind=Kind.DSP_EFFECT,
    doc="One-knob three-band loudness enhancer; four MODE voicings, AMT 0 is exact dry.",
    category=Category.TRACK,
    author="mayrakissa",
    author_url="https://github.com/mayrakissa",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact in dsp_host; 364.7 executed DSP instructions/sample worst case; not flashed",

    menu=MenuEntry(
        # Preferred only: the Modwerk base gives the effect its own id at install.
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"BEAT",
        fullname=b"Beatbetterer",
        build_tag=False,
    ),

    params=(
        Param(b"AMT", 0, 128, active=True, formatter=P,
              doc="Loudness blend: 0 is the exact dry signal; 127 is the full effect. Smoothed."),
        Param(), Param(), Param(), Param(), Param(),
        Param(b"MODE", 0, 4, active=True, formatter=S,
              labels=("PUNCH", "GLOSS", "SMOOT", "TIGHT"),
              doc="PUNCH low-heavy; GLOSS airy; SMOOTH mid-forward; TIGHT controlled low end."),
        Param(), Param(), Param(), Param(), Param(),
    ),
    mode_slot=6,

    dsp=DspSection(
        asm="modules/beatbetterer/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/beatbetterer/verify.py", remix_arg=False),),
    # MODE does not gate work; PUNCH is the worst branch and AMT runs the full mix.
    dear={"AMT": 127, "MODE": 0},
)
