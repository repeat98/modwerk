"""FUZZBOX -- an original fuzz insert for FX1 or FX2 of any track, with three voicings of one fuzz.

MODE (page 2, slot 6) picks how it fuzzes: SUST, two cascaded soft-clip stages and a tone that blends a
low-pass into a high-pass with scooped mids; VINT, one biased stage that clips its two halves differently;
CLIP, a band-limited high-gain stage into a hard knee. DIST, TONE, VOL and MIX are on page 1.

A buffer-free insert (no allocator, no bus role, no absolute Y), so it runs on FX1 or FX2 of any track and on
both cores. State lives in its own r7 block, $00-$4f, which init clears every time the effect is selected.
verify.py holds engine.asm to reference.py's model bit for bit in dsp_host (all modes, automation, mode
changes, splits, LFO bits, garbage state, two instances) and checks exact silence and settled tails. On the
author's unit it passed the test procedure and survived a Keep and a power cycle (TESTING.md).
"""

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

P, S = Formatter.PLAIN, Formatter.STEPPED

MODULE = Module(
    name="fuzzbox",
    key="FUZZBOX",
    kind=Kind.DSP_EFFECT,
    doc="Fuzz insert with three voicings (SUST, VINT, CLIP): DIST, TONE, VOL, MIX.",
    category=Category.TRACK, author="jrs1717", author_url="https://github.com/jrs1717",
    proof=Proof.HARDWARE,
    proof_note="the author's Octatrack, OS 1.40C, 30 Nov 2026: test:procedure steps 6-10 on twin 117eb07f "
               "of base ddb56b72, kept on the flashed base through a power cycle; verify.py bit-exact in dsp_host",

    menu=MenuEntry(
        # Preferred only: the Modwerk base gives the effect its own id at install.
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"FUZZ",
        fullname=b"Fuzzbox",
        build_tag=False,
    ),

    params=(
        Param(b"DIST", 64, 128, active=True, formatter=P,
              doc="fuzz amount: input gain into the clipper, per mode"),
        Param(b"TONE", 64, 128, active=True, formatter=P,
              doc="dark to bright; in SUST the middle scoops the mids"),
        Param(b"VOL", 64, 128, active=True, formatter=P,
              doc="fuzz level: 64 about as loud as dry, 127 about 12 dB louder"),
        Param(b"MIX", 127, 128, active=True, formatter=P,
              doc="dry/fuzz blend; 127 is full fuzz"),
        Param(), Param(),
        Param(b"MODE", 0, 3, active=True, formatter=S, labels=("SUST", "VINT", "CLIP"),
              doc="SUST two stages, scooped; VINT biased, warm; CLIP hard, tight"),
        Param(), Param(), Param(), Param(), Param(),
    ),
    mode_slot=6,

    dsp=DspSection(
        asm="modules/fuzzbox/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,         # no absolute Y
        r7_latch_slot=None,
        gate_label=None,
    ),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/fuzzbox/verify.py", remix_arg=False),),
    # SUST is the dearest mode (two stages and the tone blend); MIX does not gate work.
    dear={"DIST": 127, "TONE": 127, "VOL": 127, "MIX": 127, "MODE": 0},
)
