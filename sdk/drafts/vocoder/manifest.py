"""VOCODER -- a ten-band channel vocoder: the track's audio is the voice, a built-in carrier plays the notes.

A buffer-free stereo insert for FX1 or FX2 of any track (no allocator, no
bus role, no absolute Y). Ten band-passes split the track's audio, a
follower per band tracks its level, and the same ten bands of a built-in
carrier (two sawtooths an octave apart at NOTE, crossfaded towards noise by
NOIS) play at those levels. P-lock NOTE on trigs to play a melody.
verify.py is its render gate. Idea: octabam's vocoder; the design and code
are Modwerk's own.
"""
from pathlib import Path
from runpy import run_path

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

_T = run_path(str(Path(__file__).with_name("tables.py")))
P, B = Formatter.PLAIN, Formatter.BIPOLAR

MODULE = Module(
    name="vocoder",
    key="VOCODER",
    kind=Kind.DSP_EFFECT,
    doc="A ten-band vocoder: the track is the voice, a built-in saw and noise carrier plays NOTE.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.UNTESTED, proof_note="verify.py renders in dsp_host; not run on a unit yet",

    menu=MenuEntry(
        fx2_id=0x0a,                  # preferred only: the base gives the effect its own at install
        donor_desc=0x400d58b8,        # DARK REV; every drawn slot is written below
        abbr=b"VOCO",
        fullname=b"Vocoder",
        build_tag=False,
    ),

    params=(
        Param(b"NOTE", 48, 128, active=True, formatter=P,
              doc="Carrier pitch as a MIDI note (48 = C3, 69 = A 440 Hz); lock it on trigs to play a melody"),
        Param(b"BEND", 64, 128, active=True, formatter=B,
              doc="Pitch bend on NOTE, -12 to +12 semitones, smooth; the pitch stays within notes 12 to 120"),
        Param(b"SHFT", 64, 128, active=True, formatter=B,
              doc="Formant shift: the carrier's bands move up to three half-band steps (about 10 semitones) down or up"),
        Param(b"NOIS", 16, 128, active=True, formatter=P,
              doc="Carrier from the sawtooths (0) towards noise (127): a little adds sibilance, all of it whispers"),
        Param(b"REL", 48, 128, active=True, formatter=P,
              doc="How fast the bands fall when the voice stops: 5 ms at 0 to 1 s at 127"),
        Param(b"MIX", 127, 128, active=True, formatter=P,
              doc="Dry to vocoded: 0 is exact passthrough, 127 only the vocoder"),
        Param(b"ATK", 16, 128, active=True, formatter=P,
              doc="How fast the bands rise: 0.5 ms at 0 to 50 ms at 127"),
        Param(), Param(), Param(), Param(), Param(),
    ),

    dsp=DspSection(
        asm="modules/vocoder/vocoder.asm",
        # BYTE-LOAD-BEARING: the donor region is packed in this order.
        priority=35,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
        ptable=_T["TABLE"],
    ),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/vocoder/verify.py", remix_arg=False),),
    # The sample loop's work is fixed; the dearest block retunes the pitch, copies the shifted bands and
    # ramps NOIS and MIX.
    dear={"NOTE": 96, "BEND": 127, "SHFT": 127, "NOIS": 64, "REL": 127, "MIX": 64, "ATK": 0},
)
