"""GLITCHBOX -- an original glitch effect for FX2 of any track.

The track's mono sum goes into a capture ring in the FX2 slot's buffer. At each slice (TIME at the project's
tempo) ACT decides whether the slice glitches; a glitch fills it with RPT repeats from the ring as CHOP, STUT or
ARPG (TYPE, page 2), each with four variations (VAR, page 2). SHAP sets the repeats' fades, MIX how far a glitch replaces the track (dry between glitches up to 96, the glitches alone at 127), the
blend with the dry track. Timing follows the tempo word only: slices are free-running at the tempo, not locked
to the pattern's steps or swing (issue #2491 asks the owner for a step clock for effects).

verify.py holds engine.asm to reference.py's model bit for bit in dsp_host. Earlier builds ran in short RAM trials on the
author's unit, and the test procedure passed there on package 9dec7880 (TESTING.md).
"""
import importlib.util
import pathlib

from remix.schema import (Category, Claims, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

# Under its own name: every module's manifest loads in one process, and another may have a reference.py too.
_spec = importlib.util.spec_from_file_location("glitchbox_ref", pathlib.Path(__file__).with_name("reference.py"))
_ref = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ref)

P, S, W = Formatter.PLAIN, Formatter.STEPPED, Formatter.WIDE_STEPPED

MODULE = Module(
    name="glitchbox",
    key="GLITCHBOX",
    kind=Kind.DSP_EFFECT,
    doc="Glitch effect on FX2: CHOP, STUT, ARPG slices of the track at the tempo.",
    category=Category.TRACK, author="jrs1717", author_url="https://github.com/jrs1717",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against reference.py in dsp_host; test procedure steps 1-11 on the author's MKII (1ae4be59) and the author's Keep, Part reload and power cycle",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"GLCH",
        fullname=b"GLITCHBOX",
        build_tag=False,
    ),

    params=(
        Param(b"TIME", 2, 6, active=True, formatter=W, labels=_ref.TIME_LABELS,
              doc="slice length at the tempo, 1/64 to 1/2; glitches start on it and last it, in chunks of 179 ms at most"),
        Param(b"ACT", 64, 128, active=True, formatter=P,
              doc="the share of slices that glitch: 0 none, 127 about 70 %"),
        Param(b"SHAP", 32, 128, active=True, formatter=P,
              doc="each repeat's fade: 1/64 of it at 0, rising evenly to a full swell"),
        Param(b"RPT", 3, 8, active=True, formatter=W, labels=tuple(str(i) for i in range(1, 9)),
              doc="repeats within a glitched slice: 1 plays it once, 8 rolls eighths of it"),
        Param(b"MIX", 64, 128, active=True, formatter=P,
              doc="how far a glitch takes over: 96 replaces the track at each repeat's peak; 127 the glitches alone"),
        Param(b"TAIL", 64, 128, active=True, formatter=P,
              doc="after a glitch its last repeat echoes on and fades: 0 none, 127 about 3 s"),
        Param(b"TYPE", 0, 3, active=True, formatter=S, labels=_ref.TYPE_NAMES,
              doc="CHOP reorders pieces, STUT ratchets faster and faster, ARPG steps through pitches"),
        Param(b"DIRT", 0, 128, active=True, formatter=P,
              doc="grit on the glitch: sample-rate reduction, harder crush and clipping drive; 0 clean"),
        Param(b"VAR", 0, 4, active=True, formatter=S, labels=_ref.VAR_NAMES,
              doc="variation A-D: plain, then pitched wide, gated or minor, reversed or two-octave leaps, crushed hard"),
        Param(b"WIDE", 0, 128, active=True, formatter=P,
              doc="ping-pong: repeats alternate left and right this far; with RAND anywhere in it"),
        Param(b"RAND", 0, 128, active=True, formatter=P,
              doc="chaos: random repeat counts, pitches, reversals and places; 0 as set"),
        Param(b"DGRD", 0, 128, active=True, formatter=P,
              doc="degrade: a tail grows dirtier as it fades; 0 a clean fade"),
    ),
    mode_slot=6,

    dsp=DspSection(
        asm="modules/glitchbox/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    # 15,870 words from the FX2 slot's base, ending at +$3DFD: Sidechain Compressor's key window stays free.
    claims=Claims(stock_instance_buffer=True, buffer_words=_ref.R),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/glitchbox/verify.py", remix_arg=False),),
    # the shortest slices, a glitch every slice, eight repeats, the crushed variation, full wet
    dear={"TIME": 0, "ACT": 127, "SHAP": 127, "RPT": 7, "MIX": 127, "TAIL": 127, "TYPE": 0, "DIRT": 127, "VAR": 3,
          "WIDE": 127, "RAND": 127, "DGRD": 127},
)
