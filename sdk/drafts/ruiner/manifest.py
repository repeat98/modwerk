"""Ruiner -- an original wavefold distortion insert for FX1/FX2.

Development draft. Audio behavior and hardware operation are not verified.
"""

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

MODULE = Module(
    name="ruiner",
    key="RUINER",
    kind=Kind.DSP_EFFECT,
    doc="Wavefold distortion insert with rectify, sub and phase width controls.",
    category=Category.TRACK, author="mayrakissa", author_url="https://github.com/mayrakissa",
    proof=Proof.UNTESTED, proof_note="Development draft; no hardware or render verification yet.",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV
        abbr=b"RUIN",
        fullname=b"Ruiner",
        build_tag=False,
    ),

    params=(
        # Page 1
        Param(b"BLEND", 64, active=True, formatter=Formatter.PLAIN,
              doc="dry/wet mix: 0 dry, 64 half, 127 wet"),
        Param(b"FOLD", 0, active=True, formatter=Formatter.PLAIN,
              doc="wavefold amount: 0 off, 127 strongest fold"),
        Param(b"DRIVE", 0, active=True, formatter=Formatter.PLAIN,
              doc="saturation drive before fold: 0 clean, 127 hardest"),
        Param(b"BAND", 64, active=True, formatter=Formatter.BIPOLAR,
              doc="drive focus around center: -64 low, 0 center, +63 high"),
        Param(b"OCTV", 0, active=True, formatter=Formatter.PLAIN,
              doc="full-wave rectify mix: 0 off, 127 full rectify"),
        Param(b"SUB", 0, active=True, formatter=Formatter.PLAIN,
              doc="sub-octave layer level: 0 off, 127 loudest"),
        # Page 2 (even slot = mode/routing)
        Param(b"ROUTE", 0, count=3, active=True, formatter=Formatter.STEPPED,
              labels=("UND", "CRS", "OVR"),
              doc="signal flow: UND fold then drive, CRS cross, OVR drive over fold"),
        Param(b"PHASE", 0, active=True, formatter=Formatter.PLAIN,
              doc="stereo phase width: 0 mono/stable, 127 widest"),
        Param(b"SMASH", 0, active=True, formatter=Formatter.PLAIN,
              doc="extra drive stage: 0 off, 127 maximum smash"),
        Param(b"NCH", 0, count=3, active=True, formatter=Formatter.STEPPED,
              labels=("OFF", "NCH", "TRK"),
              doc="notch filter mode: OFF none, NCH fixed notch, TRK tracking notch"),
        Param(b"TONE", 64, active=True, formatter=Formatter.BIPOLAR,
              doc="output tilt: -64 dark, 0 flat, +63 bright"),
        Param(b"OUT", 64, active=True, formatter=Formatter.PLAIN,
              doc="output level: 0 silent, 64 unity, 127 hot"),
    ),

    dsp=DspSection(
        asm="modules/ruiner/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),

    harness=Harness(layout_char=None, is_server=False),
    gates=(Gate("modules/ruiner/verify.py", remix_arg=False),),
    dear={"BLEND": 127, "FOLD": 127, "DRIVE": 127, "BAND": 127, "OCTV": 127, "SUB": 127,
          "ROUTE": 2, "PHASE": 127, "SMASH": 127, "NCH": 2, "TONE": 127, "OUT": 127},
)
