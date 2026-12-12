"""SHIMMERBOX -- an original shimmer reverb for FX2 of any track: a pitch shifter in a reverb's feedback.

The track's mono sum, taken to half rate (22.05 kHz), waits in a pre-delay (PDLY), passes four diffusers and enters
a figure-of-eight tank: two halves, each a slowly modulated allpass (MOD), a delay, a damping low-pass (TONE), the
decay gain (DCY), a second allpass and a delay into the other half. SIZE scales the tank. On its way from the left
half to the right, SHIM sends part of the tank through a delay-line pitch shifter (INTV: an octave or a fifth up or
down, two octaves, or two voices at once; GLIT from a smooth long grain to a grainy short one; LOW thins it), so
every pass climbs (or falls) another interval and the tail rises into a shimmer. WIDE spreads the wet, MIX blends it
with the dry track, and FRZE holds the tail. On an FX1-sized slot it passes the track dry.

verify.py holds engine.asm (written by gen_engine.py) to reference.py's model bit for bit in dsp_host. Not yet run on
a unit.
"""
import importlib.util
import pathlib

from remix.schema import (Category, Claims, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

# Under its own name: every module's manifest loads in one process, and another may have a reference.py too.
_spec = importlib.util.spec_from_file_location("shimmerbox_ref", pathlib.Path(__file__).with_name("reference.py"))
_ref = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ref)

P, W = Formatter.PLAIN, Formatter.WIDE_STEPPED
D = dict(zip(_ref.KNOBS, _ref.DEFAULTS))

MODULE = Module(
    name="shimmerbox",
    key="SHIMMERBOX",
    kind=Kind.DSP_EFFECT,
    doc="Shimmer reverb on FX2: a lush tank whose tail climbs by octaves or fifths, with freeze.",
    category=Category.TRACK, author="jrs1717", author_url="https://github.com/jrs1717",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against reference.py in dsp_host; not yet run on a unit",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"SHIM",
        fullname=b"SHIMMERBOX",
        build_tag=False,
    ),
    mode_slot=6,

    params=(
        Param(b"SIZE", D["SIZE"], 128, active=True, formatter=P,
              doc="room size: the tank's lines from 0.3 of their length to whole; glides when turned"),
        Param(b"DCY", D["DCY"], 128, active=True, formatter=P,
              doc="decay: from about a second to a near-endless tail at 127 (it always fades; FRZE holds it)"),
        Param(b"SHIM", D["SHIM"], 128, active=True, formatter=P,
              doc="shimmer: how much of each pass is pitch-shifted by INTV; 0 a plain reverb"),
        Param(b"TONE", D["TONE"], 128, active=True, formatter=P,
              doc="the tail's damping: dark at 0, bright at 127"),
        Param(b"PDLY", D["PDLY"], 128, active=True, formatter=P,
              doc="pre-delay before the reverb: 0 to 150 ms"),
        Param(b"MIX", D["MIX"], 128, active=True, formatter=P,
              doc="dry/wet: the dry whole up to 64, the wet whole from 64; 127 the wet alone"),
        Param(b"INTV", D["INTV"], 8, active=True, formatter=W, labels=_ref.INTV_NAMES,
              doc="the shimmer's interval: an octave up, a fifth up, both, two octaves up, an octave down, a fifth "
                  "down, two octaves down, or an octave up and down"),
        Param(b"MOD", D["MOD"], 128, active=True, formatter=P,
              doc="slow modulation of the tank, for a lusher, less metallic tail; 0 still"),
        Param(b"LOW", D["LOW"], 128, active=True, formatter=P,
              doc="low cut on the shimmer: from 40 Hz at 0 to about 2.5 kHz at 127, so falling intervals stay clear"),
        Param(b"GLIT", D["GLIT"], 128, active=True, formatter=P,
              doc="the shifter's grain: smooth and long (70 ms) at 0, grainy and short (12 ms) at 127; a change "
                  "fades the shimmer briefly"),
        Param(b"WIDE", D["WIDE"], 128, active=True, formatter=P,
              doc="stereo width of the wet: mono at 0, wide at 127"),
        Param(b"FRZE", D["FRZE"], 128, active=True, formatter=P,
              doc="freeze: 64 and above holds the tail as it is (input and shimmer muted); below 64 off"),
    ),

    dsp=DspSection(
        asm="modules/shimmerbox/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    # One 15,870-word ring from the FX2 slot's base: every delay line, the pre-delay and the shifter's line. It ends
    # before +$3DFE, so Sidechain Compressor's key window stays free.
    claims=Claims(stock_instance_buffer=True, buffer_words=_ref.N),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/shimmerbox/verify.py", remix_arg=False),),
    # The samples run both voices whatever INTV says, so every setting costs the same in the loop; these are the
    # dearest call (GLIT swapping its window) and the most extreme sound.
    dear={k: v for k, v in zip(_ref.KNOBS, _ref.DEAREST)},
)
