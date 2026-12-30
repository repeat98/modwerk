"""CASSETTEBOX -- an original '80s cassette effect for FX1 or FX2 of any track.

The track goes onto a short tape (a 1,024-word ring in its slot's buffer) and plays back through a moving head:
DRFT (a slow drift and wander) and FLUT (fast flutter) bend the speed, DRIV saturates the tape, the playback rolls
off the top and lifts a head bump, HISS and DUST (crackle) ride on it, GAPS (dropouts) and GLCH (speed hiccups and
lost head contact) come and go. DECK picks the machine (HIFI, HOME, POCKT, or VHS for an aged videotape's sound), WIDE parts the channels, TONE
darkens it, and AGE wears the tape while it plays, as a loop recorded over again and again: the tape starts clean and the artifacts grow toward the knobs' positions. MIX blends the tape
with the dry track, read at the tape's centre delay (5.8 ms) so the two never comb.

verify.py holds engine.asm to reference.py's model bit for bit in dsp_host. Tested on the author's MKII: test:procedure 1-10, step 11 by hand and the author's full stage on package ab55aa03 (the 6 December 2026 hiss and synthwave rework); earlier, the same on 716461fc and 534be9f6.
"""
import importlib.util
import pathlib

from remix.schema import (Category, Claims, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

# Under its own name: every module's manifest loads in one process, and another may have a reference.py too.
_spec = importlib.util.spec_from_file_location("cassettebox_ref", pathlib.Path(__file__).with_name("reference.py"))
_ref = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ref)

P, S = Formatter.PLAIN, Formatter.STEPPED
D = dict(zip(_ref.KNOBS, _ref.DEFAULTS))

MODULE = Module(
    name="cassettebox",
    key="CASSETTEBOX",
    kind=Kind.DSP_EFFECT,
    doc="'80s cassette and VHS tape effect on FX1 or FX2: drift, flutter, saturation, hiss, dropouts and tape wear.",
    category=Category.TRACK, author="jrs1717", author_url="https://github.com/jrs1717",
    proof=Proof.RENDER,
    proof_note="test:procedure steps 1-10, step 11 by hand, the author's Keep, Part save and power cycle on the author's MKII (package ab55aa03); the same on the earlier 716461fc and 534be9f6; verify.py bit-exact against reference.py in dsp_host",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"CASS",
        fullname=b"CASSETTEBOX",
        build_tag=False,
    ),
    mode_slot=6,

    params=(
        Param(b"DRFT", D["DRFT"], 128, active=True, formatter=P,
              doc="drift: the tape speed's slow wander and sway; 0 steady"),
        Param(b"FLUT", D["FLUT"], 128, active=True, formatter=P,
              doc="flutter: the fast shimmering wobble and a worn pinch roller's thump; 0 none"),
        Param(b"DRIV", D["DRIV"], 128, active=True, formatter=P,
              doc="drive: saturation and compression, the tape pushed harder (and louder); loud highs dull out more"),
        Param(b"HISS", D["HISS"], 128, active=True, formatter=P,
              doc="tape hiss, shaped by the deck; it breathes with the track, quieter in the gaps; 0 none"),
        Param(b"GAPS", D["GAPS"], 128, active=True, formatter=P,
              doc="dropouts and creases: how often the level dips and muffles, or a crease crinkles past the head; 0 none"),
        Param(b"MIX", D["MIX"], 128, active=True, formatter=P,
              doc="dry/tape blend; 127 the tape alone, 0 the dry track (5.8 ms late, as the tape is)"),
        Param(b"DECK", D["DECK"], 4, active=True, formatter=S, labels=_ref.DECKS,
              doc="the machine: HIFI (a good deck), HOME (a home stereo), POCKT (a pocket recorder) or VHS (an aged videotape's sound)"),
        Param(b"WIDE", D["WIDE"], 128, active=True, formatter=P,
              doc="stereo: left and right drift and flutter apart, the right head slightly misaligned"),
        Param(b"DUST", D["DUST"], 128, active=True, formatter=P,
              doc="crackle and clicks; 0 none"),
        Param(b"GLCH", D["GLCH"], 128, active=True, formatter=P,
              doc="glitches: now and then a speed hiccup or a lost head contact; 0 none"),
        Param(b"TONE", D["TONE"], 128, active=True, formatter=P,
              doc="darkens the top end, as worn heads or a cheap copy do; 0 the deck's own"),
        Param(b"AGE", D["AGE"], 128, active=True, formatter=P,
              doc="wear over time: 0 applies the knobs at once; 1-10 hold the tape as worn as it is; from 11 the tape starts clean and the artifacts grow toward the knobs (reached at half wear: about 43 s at 127, 4 minutes at 11), then on to twice them worn out, quieter and thinner"),
    ),

    dsp=DspSection(
        asm="modules/cassettebox/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    # One 1,024-word ring, 1,024 words into its slot's buffer (an FX1 slot gives 3,072, 1024-aligned; an FX2 slot
    # 16,384): +$400..+$7ff, so 2,048 words from the base; nothing below the ring is touched (verify.py).
    claims=Claims(stock_instance_buffer=True, buffer_words=_ref.RING_AT + _ref.RING),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/cassettebox/verify.py", remix_arg=False),),
    dear={k: v for k, v in zip(_ref.KNOBS, _ref.DEAREST)},
)
