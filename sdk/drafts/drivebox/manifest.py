"""DRIVEBOX -- an original heavy distortion for FX1 or FX2 of any track.

Four voicings of one distortion, picked by MODE: CRNCH (a single stage into a hard knee, bright and aggressive), SAW
(an upper-mid push into a soft stage and a hard clip, the lows and highs lifted after), METAL (a tight low cut into a
soft stage and a hard clip, a full EQ after) and TUBE (a biased soft stage with even harmonics, which SAG squashes and
blooms with the level). GAIN drives it; LOW, MID and HIGH shape it around MIDF; TIGHT cuts the lows before the drive;
GATE silences the hiss between notes; PRES lifts the bite; LEVL sets the level and MIX blends it with the dry track.
Buffer-free: no delay line, no allocator.

verify.py holds engine.asm (written by gen_engine.py) to reference.py's model bit for bit in dsp_host. Not yet run
on a unit.
"""
import importlib.util
import pathlib

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind, MenuEntry, Module,
                          Param, YBase)

# Under its own name: every module's manifest loads in one process, and another may have a reference.py too.
_spec = importlib.util.spec_from_file_location("drivebox_ref", pathlib.Path(__file__).with_name("reference.py"))
_ref = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ref)

P, S = Formatter.PLAIN, Formatter.STEPPED
D = dict(zip(_ref.KNOBS, _ref.DEFAULTS))

MODULE = Module(
    name="drivebox",
    key="DRIVEBOX",
    kind=Kind.DSP_EFFECT,
    doc="Heavy distortion on FX1 or FX2: four voicings (CRNCH, SAW, METAL, TUBE), a three-band EQ, tight, gate and sag.",
    category=Category.TRACK, author="jrs1717", author_url="https://github.com/jrs1717",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against reference.py in dsp_host; not yet run on a unit",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"DRIV",
        fullname=b"DRIVEBOX",
        build_tag=False,
    ),
    mode_slot=6,

    params=(
        Param(b"GAIN", D["GAIN"], 128, active=True, formatter=P,
              doc="drive: how hard the stages are pushed; 0 a light crunch, 127 saturated"),
        Param(b"LOW", D["LOW"], 128, active=True, formatter=P,
              doc="the lows after the drive: 64 the voicing's own, 0 none, 127 about +12 dB"),
        Param(b"MID", D["MID"], 128, active=True, formatter=P,
              doc="the mids around MIDF: 64 the voicing's own, 0 scooped out, 127 about +12 dB"),
        Param(b"HIGH", D["HIGH"], 128, active=True, formatter=P,
              doc="the highs after the drive: 64 the voicing's own, 0 none, 127 about +12 dB"),
        Param(b"LEVL", D["LEVL"], 128, active=True, formatter=P,
              doc="output level: 64 about the dry track's, 127 about +12 dB"),
        Param(b"MIX", D["MIX"], 128, active=True, formatter=P,
              doc="dry/distorted blend; 127 the distortion alone"),
        Param(b"MODE", D["MODE"], 4, active=True, formatter=S, labels=_ref.MODE_NAMES,
              doc="the voicing: CRNCH (classic hard clip), SAW (chainsaw mids), METAL (high gain, full EQ), TUBE (warm, sags)"),
        Param(b"MIDF", D["MIDF"], 128, active=True, formatter=P,
              doc="the mid band's centre, 200 Hz to 3 kHz; LOW and HIGH sit below and above it"),
        Param(b"TIGHT", D["TIGHT"], 128, active=True, formatter=P,
              doc="cuts the lows before the drive, 20 Hz to 900 Hz: tighter, less flubby distortion"),
        Param(b"GATE", D["GATE"], 128, active=True, formatter=P,
              doc="noise gate: silences the distortion's hiss between notes; 0 off"),
        Param(b"PRES", D["PRES"], 128, active=True, formatter=P,
              doc="presence: lifts the highs and opens the cabinet roll-off for more bite"),
        Param(b"SAG", D["SAG"], 128, active=True, formatter=P,
              doc="squash and bloom: loud notes drive less and (one-stage voicings) shift the bias, like a tube amp"),
    ),

    dsp=DspSection(
        asm="modules/drivebox/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/drivebox/verify.py", remix_arg=False),),
    dear={k: v for k, v in zip(_ref.KNOBS, _ref.DEAREST)},
)
