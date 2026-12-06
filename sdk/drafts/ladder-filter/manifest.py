"""LADDER FILTER -- one resonant filter for FX1 or FX2 of any track.

MODE picks how it filters: LADR, a four-pole (24 dB an octave) transistor-ladder low-pass with its feedback
through a soft clipper, or LP12, BP12, HP12, a two-pole state-variable low-, band- or high-pass. FREQ sets the
cutoff (20 Hz to 16 kHz, an equal step per detent), RES the resonance, DRIV the drive into the filter. ENV opens
(right of centre) or closes (left) the cutoff with the track's level; LFO sweeps it with a triangle at the
project's tempo, RATE a note length from 1/16 to 8 bars. MIX blends the dry track back in. At the defaults it
is an exact passthrough.

A buffer-free insert (no allocator, no bus role, no absolute Y), so it runs on FX1 or FX2 of any track and on
both cores. State lives in its own r7 block, $00-$42, which init clears and fills with its tables every time
the effect is selected. verify.py holds engine.asm to reference.py's model bit for bit in dsp_host; it has
not run on a unit yet. Idea: octabam's spectrum; the design and code are Modwerk's own.
"""

import importlib.util
import pathlib

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

# Under its own name: every module's manifest loads in one process, and another may have a reference.py too.
_spec = importlib.util.spec_from_file_location("ladder_filter_ref", pathlib.Path(__file__).with_name("reference.py"))
_ref = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_ref)

P, B, S, W = Formatter.PLAIN, Formatter.BIPOLAR, Formatter.STEPPED, Formatter.WIDE_STEPPED

MODULE = Module(
    name="ladder-filter",
    key="LADDER FILTER",
    kind=Kind.DSP_EFFECT,
    doc="Resonant filter: ladder LP or state-variable LP/BP/HP, drive, envelope and tempo LFO on the cutoff.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact in dsp_host against reference.py; not run on a unit yet",

    menu=MenuEntry(
        # Preferred only: the Modwerk base gives the effect its own id at install.
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV; every drawn slot is written below
        abbr=b"LADR",
        fullname=b"LADDER FILT",
        build_tag=False,
    ),

    params=(
        Param(b"FREQ", 127, 128, active=True, formatter=P,
              doc="cutoff, 20 Hz at 0 to 16 kHz at 127, an equal step per detent (about 1/12 octave)"),
        Param(b"RES", 0, 128, active=True, formatter=P,
              doc="resonance; LADR rings close to self-oscillation at 127, the 12 dB modes reach a Q of 20"),
        Param(b"DRIV", 0, 128, active=True, formatter=P,
              doc="drive into the filter's soft clipper, 0 to +24 dB"),
        Param(b"ENV", 64, 128, active=True, formatter=B,
              doc="the track's level on the cutoff: right of centre opens it, left closes it, up to 8 octaves"),
        Param(b"LFO", 0, 128, active=True, formatter=P,
              doc="triangle LFO depth on the cutoff, up to 4 octaves either way, at RATE of the tempo"),
        Param(b"MIX", 127, 128, active=True, formatter=P,
              doc="dry/filtered blend; 0 is the dry track exactly, 127 fully filtered"),
        Param(b"MODE", 0, 4, active=True, formatter=S, labels=_ref.MODES,
              doc="LADR 24 dB ladder low-pass; LP12, BP12, HP12 12 dB state-variable low-, band- or high-pass"),
        Param(b"RATE", 4, 8, active=True, formatter=W, labels=_ref.RATES,
              doc="the LFO's cycle at the project tempo: 1/16 note to 8 bars"),
        Param(), Param(), Param(), Param(),
    ),
    mode_slot=6,

    dsp=DspSection(
        asm="modules/ladder-filter/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,         # no absolute Y
        r7_latch_slot=None,
        gate_label=None,
    ),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/ladder-filter/verify.py", remix_arg=False),),
    # The 12 dB modes run the dearer loop (verify.py's meter by MODE); every knob moves the cutoff.
    dear={"FREQ": 64, "RES": 127, "DRIV": 127, "ENV": 127, "LFO": 127, "MIX": 64, "MODE": 1, "RATE": 0},
)
