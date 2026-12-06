"""TAPEKEYS -- an original tape-replay keyboard effect for FX1 or FX2 of any track.

Each trig of the track starts a note on its own strip of tape. The track plays through a short stereo ring whose read
head starts on the input at the trig and falls behind it: the note starts flat and rises to pitch as the pinch roller
grabs (GTUP), plays slightly flat by its own random amount and at its own level (SPRD), swells in (SWEL) and ends
when the tape runs out, TAPE seconds after the trig (END: cut or faded). MECH adds the running tape (head hiss and a
low rumble) and CLIK the roller's thunk at each trig; TONE rolls off the top; MIX blends with the dry track. Before the first trig the track
passes dry. Works on FX1 or FX2: the ring is 3,002 words, inside an FX1 slot's 3,072.

verify.py holds engine.asm (written by gen_engine.py) to reference.py's model bit for bit in dsp_host. Not yet heard
on a unit.
"""
import importlib.util
import pathlib

from remix.schema import (Category, Claims, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

# Under its own name: every module's manifest loads in one process, and another may have a reference.py too.
_spec = importlib.util.spec_from_file_location("tapekeys_ref", pathlib.Path(__file__).with_name("reference.py"))
_ref = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ref)

P, S, W = Formatter.PLAIN, Formatter.STEPPED, Formatter.WIDE_STEPPED
D = dict(zip(_ref.KNOBS, _ref.DEFAULTS))
_blank = dict(active=False, formatter=P, doc="not used")

MODULE = Module(
    name="tapekeys",
    key="TAPEKEYS",
    kind=Kind.DSP_EFFECT,
    doc="Tape-replay keyboard on FX1 or FX2: each trig a note on its own tape, flat get-up, its own offset, a swell, and the tape running out.",
    category=Category.TRACK, author="jrs1717", author_url="https://github.com/jrs1717",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against reference.py in dsp_host; not yet heard on a unit",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"TKEY",
        fullname=b"TAPEKEYS",
        build_tag=False,
    ),
    mode_slot=6,

    params=(
        Param(b"TAPE", D["TAPE"], 12, active=True, formatter=W, labels=_ref.TAPE_LABELS,
              doc="the tape's length: the note ends 1 to 12 seconds after its trig"),
        Param(b"SWEL", D["SWEL"], 128, active=True, formatter=P,
              doc="the swell: how slowly a note comes in, from 2 ms to half a second"),
        Param(b"GTUP", D["GTUP"], 128, active=True, formatter=P,
              doc="the get-up: how flat a note starts (up to 4 %) before the roller brings it to pitch"),
        Param(b"SPRD", D["SPRD"], 128, active=True, formatter=P,
              doc="each note's own tape: up to about 12 cents flat and 2 dB up or down, new on every trig"),
        Param(b"MECH", D["MECH"], 128, active=True, formatter=P,
              doc="the running machine: a little hiss and rumble, the motor's hum, capstan ticks and wobble, the tape's scrape, and a clunk when the tape runs out"),
        Param(b"MIX", D["MIX"], 128, active=True, formatter=P,
              doc="dry/tape blend; 127 the tape alone"),
        Param(b"END", D["END"], 2, active=True, formatter=S, labels=_ref.END_NAMES,
              doc="how the tape runs out: CUT stops the note in 5 ms, FADE lets it die over a quarter second"),
        Param(b"TONE", D["TONE"], 128, active=True, formatter=P,
              doc="darkens the tape: a low-pass from 1.5 kHz at 0 to 16 kHz at 127"),
        Param(b"CLIK", D["CLIK"], 128, active=True, formatter=P,
              doc="the roller's thunk at each trig, rounded (no click); 0 none"),
        Param(b"", 0, 128, **_blank),
        Param(b"", 0, 128, **_blank),
        Param(b"", 0, 128, **_blank),
    ),

    dsp=DspSection(
        asm="modules/tapekeys/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    # 3,002 words from the slot's base: the ring (1,500 stereo frames) and a guard frame; it fits an FX1 slot.
    claims=Claims(stock_instance_buffer=True, buffer_words=_ref.R),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/tapekeys/verify.py", remix_arg=False),),
    dear={k: v for k, v in zip(_ref.KNOBS, _ref.DEAREST)},
)
