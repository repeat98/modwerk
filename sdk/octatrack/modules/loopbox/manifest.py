"""LOOPBOX -- an original micro-loop effect for FX2 of any track.

The track's mono sum goes into a capture ring in the FX2 slot's buffer. At each slice (TIME at the project's
tempo) ACT decides whether the slice loops; a loop plays the latest audio with three read heads on one window, as
LAYER (heads at different speeds), DUB (sound-on-sound: the live track recorded into the loop as it plays) or SLIDE (two
overlapping heads gliding in pitch), each with four variations (VAR, page 2). SHAP sets the heads' fades, RPT how
many times a loop cycles in a chunk, MIX how far a loop replaces the track (dry between loops up to 96, the loops
alone at 127). Timing follows the tempo word only: slices are free-running at the tempo, not locked to the
pattern's steps or swing.

verify.py holds engine.asm to reference.py's model bit for bit in dsp_host. The test procedure passed on the author's MKII
with 0.1.1; 0.1.2 is not tested on a unit (TESTING.md).
"""
import importlib.util
import pathlib

from remix.schema import (Category, Claims, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

# Under its own name: every module's manifest loads in one process, and another may have a reference.py too.
_spec = importlib.util.spec_from_file_location("loopbox_ref", pathlib.Path(__file__).with_name("reference.py"))
_ref = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ref)

P, S, W = Formatter.PLAIN, Formatter.STEPPED, Formatter.WIDE_STEPPED

MODULE = Module(
    name="loopbox",
    key="LOOPBOX",
    kind=Kind.DSP_EFFECT,
    doc="Micro-loop effect on FX2: LAYER, DUB, SLIDE loops of the track at the tempo.",
    category=Category.TRACK, author="jrs1717", author_url="https://github.com/jrs1717",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against reference.py in dsp_host; 0.1.1's test procedure steps 1-11 on the author's MKII, 0.1.2 not on a unit (TESTING.md)",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"LOOP",
        fullname=b"LOOPBOX",
        build_tag=False,
    ),

    params=(
        Param(b"TIME", 2, 6, active=True, formatter=W, labels=_ref.TIME_LABELS,
              doc="slice length at the tempo, 1/64 to 1/2; loops start on it and last it, in chunks of 179 ms at most"),
        Param(b"ACT", 64, 128, active=True, formatter=P,
              doc="the share of slices that loop: 0 none, 127 about 70 %"),
        Param(b"SHAP", 32, 128, active=True, formatter=P,
              doc="the loops' fades: 1/64 of a loop at 0, rising evenly to a full swell"),
        Param(b"RPT", 1, 8, active=True, formatter=W, labels=tuple(str(i) for i in range(1, 9)),
              doc="how many times a loop cycles in a chunk: 1 the whole chunk once, 8 an eighth of it eight times"),
        Param(b"MIX", 64, 128, active=True, formatter=P,
              doc="how far a loop takes over: 96 replaces the track at the loop's peak; 127 the loops alone"),
        Param(b"TAIL", 64, 128, active=True, formatter=P,
              doc="after a loop its heads loop on and fade: 0 a short release (about 50 ms), 127 about 3 s"),
        Param(b"TYPE", 0, 3, active=True, formatter=S, labels=_ref.TYPE_NAMES,
              doc="LAYER stacks heads at different speeds, DUB records the track into the loop as it plays, SLIDE glides the pitch"),
        Param(b"DIRT", 0, 128, active=True, formatter=P,
              doc="grit on the loops: sample-rate reduction, harder crush and clipping drive; 0 clean"),
        Param(b"VAR", 0, 4, active=True, formatter=S, labels=_ref.VAR_NAMES,
              doc="variation A-D: octaves, fifths, reversed or random layers; 4 or 8 slices, reversed or ratcheted; up, down, apart or random glides"),
        Param(b"WIDE", 0, 128, active=True, formatter=P,
              doc="ping-pong: loops alternate left and right this far; with RAND anywhere in it"),
        Param(b"RAND", 0, 128, active=True, formatter=P,
              doc="chaos: random loop counts, speeds, glide targets and places; 0 as set"),
        Param(b"DGRD", 0, 128, active=True, formatter=P,
              doc="degrade: a tail grows dirtier as it fades; 0 a clean fade"),
    ),
    mode_slot=6,

    dsp=DspSection(
        asm="modules/loopbox/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    # 15,870 words from the FX2 slot's base, ending at +$3DFD: Sidechain Compressor's key window stays free.
    claims=Claims(stock_instance_buffer=True, buffer_words=_ref.R),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/loopbox/verify.py", remix_arg=False),),
    # the shortest slices, a loop every slice, eight cycles, DUB D (head 0 writing the track back into the loop), full wet
    dear={"TIME": 0, "ACT": 127, "SHAP": 127, "RPT": 7, "MIX": 127, "TAIL": 127, "TYPE": 1, "DIRT": 127, "VAR": 3,
          "WIDE": 127, "RAND": 127, "DGRD": 127},
)
