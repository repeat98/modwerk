"""GRAINBOX -- an original granular texture effect for FX2 of any track.

The track's mono sum goes into a capture ring in the FX2 slot's buffer. At each slice (TIME at the project's
tempo) ACT decides whether the slice plays as grains: three read heads take grains of SHAP's length from the recent
audio, as CLOUD (a wash sprayed over RPT grain lengths), ORBIT (a window sweeping slowly back and forth, for drones)
or SPARK (RPT plucked onsets a slice), each with four variations (VAR, page 2). MIX sets how far the grains replace
the track, TAIL how long a texture lingers, TONE how dark it is, FDBK how much of it feeds back (127 freezes it). Timing follows the tempo word only: slices are free-running at the
tempo, not locked to the pattern's steps or swing.

verify.py holds engine.asm to reference.py's model bit for bit in dsp_host. Not yet run on a unit.
"""
import importlib.util
import pathlib

from remix.schema import (Category, Claims, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

# Under its own name: every module's manifest loads in one process, and another may have a reference.py too.
_spec = importlib.util.spec_from_file_location("grainbox_ref", pathlib.Path(__file__).with_name("reference.py"))
_ref = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ref)

P, S, W = Formatter.PLAIN, Formatter.STEPPED, Formatter.WIDE_STEPPED

MODULE = Module(
    name="grainbox",
    key="GRAINBOX",
    kind=Kind.DSP_EFFECT,
    doc="Granular texture effect on FX2: CLOUD, ORBIT, SPARK grains of the track at the tempo.",
    category=Category.TRACK, author="jrs1717", author_url="https://github.com/jrs1717",
    proof=Proof.RENDER,
    proof_note="0.1.0's test:procedure steps 1-11 on the author's MKII (package 192662ab) and the author's Keep, Part reload and power cycle; verify.py bit-exact against reference.py in dsp_host; 0.1.1 not on a unit",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"GRAN",
        fullname=b"GRAINBOX",
        build_tag=False,
    ),

    params=(
        Param(b"TIME", 2, 6, active=True, formatter=W, labels=_ref.TIME_LABELS,
              doc="the grid at the tempo, 1/64 to 1/2: textures start on it and last a slice; SPARK's onsets divide it"),
        Param(b"ACT", 64, 128, active=True, formatter=P,
              doc="the share of slices that play as grains: 0 none, 127 every slice"),
        Param(b"SHAP", 32, 128, active=True, formatter=P,
              doc="the grain's length: 10 ms at 0 to 130 ms at 127 (about 90 ms at most with a half-speed head, 54 ms with a quarter-speed one); it glides to a new value"),
        Param(b"RPT", 3, 8, active=True, formatter=W, labels=tuple(str(i) for i in range(1, 9)),
              doc="CLOUD's spray, 1-8 eighths of the ring back; ORBIT's sweep, 1-8 grain lengths; SPARK's onsets a slice"),
        Param(b"MIX", 64, 128, active=True, formatter=P,
              doc="how far the grains take over: 96 replaces the track at the texture's peak; 127 the grains alone"),
        Param(b"TAIL", 64, 128, active=True, formatter=P,
              doc="how slowly a texture swells in and how long it lingers, and a SPARK pluck rings: 0 about 50 ms, 127 about 3 s"),
        Param(b"TYPE", 0, 3, active=True, formatter=S, labels=_ref.TYPE_NAMES,
              doc="CLOUD a wash of sprayed grains, ORBIT a sweeping drone, SPARK rhythmic plucked onsets"),
        Param(b"TONE", 127, 128, active=True, formatter=P,
              doc="the grains' brightness: a low-pass from about 200 Hz at 0 to open at 127; each pass through FDBK darker"),
        Param(b"VAR", 0, 4, active=True, formatter=S, labels=_ref.VAR_NAMES,
              doc="CLOUD plain, octave shimmer, reversed, deep; ORBIT fifths, octaves, dark, random; SPARK arpeggio, octaves, fifths, random"),
        Param(b"WIDE", 0, 128, active=True, formatter=P,
              doc="stereo: each of CLOUD's and ORBIT's grains a new place within this width; SPARK's onsets ping-pong"),
        Param(b"BLUR", 0, 128, active=True, formatter=P,
              doc="diffusion: smears the grains into a wash through two all-passes; with FDBK each pass denser; 0 clear"),
        Param(b"FDBK", 0, 128, active=True, formatter=P,
              doc="feedback: up to about 90 % of the grains' level back into the ring, so a cloud builds on itself; 127 freezes the ring (an endless pad of the moment, every slice, even after the track stops); 0 none"),
    ),
    mode_slot=6,

    dsp=DspSection(
        asm="modules/grainbox/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    # 15,870 words from the FX2 slot's base, ending at +$3DFD: the ring (14,848) and BLUR's lines; Sidechain Compressor's key window stays free.
    claims=Claims(stock_instance_buffer=True, buffer_words=_ref.BUFFER),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/grainbox/verify.py", remix_arg=False),),
    # the shortest slices, a texture every slice, the longest grains, SPARK's eight onsets (its dearest), full wet
    dear={"TIME": 0, "ACT": 127, "SHAP": 127, "RPT": 7, "MIX": 127, "TAIL": 127, "TYPE": 2, "TONE": 127, "VAR": 3,
          "WIDE": 127, "BLUR": 127, "FDBK": 126},
)
