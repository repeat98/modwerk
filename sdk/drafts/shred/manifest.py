"""SHRED: three EQ bells into a drive and a resonant high-cut whose cutoff each kick opens, for hard kicks.

A DSP insert for FX1 and FX2, no buffer. Its laws (frequency, Q, gain) were measured from the stock EQUALIZER and
FILTER on the author's unit (shred_ref.py, TESTING.md); none of their code or tables is used. shred_table.py is the
P table shred_ref.py writes.
"""
import importlib.util
import pathlib

from remix.schema import (BusRole, Category, DspSection, Formatter, Gate, Harness, Kind, MenuEntry, Module,
                          Param, Proof, YBase)

_spec = importlib.util.spec_from_file_location("shred_table", pathlib.Path(__file__).with_name("shred_table.py"))
_table = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_table)

_PLAIN, _BIP = Formatter.PLAIN, Formatter.BIPOLAR
_BLANK = Param(b"", 0, active=False, formatter=_PLAIN)

MODULE = Module(
    name="shred", key="SHRED", kind=Kind.DSP_EFFECT,
    doc="Mono: three fixed-gain EQ bells into a drive, a resonant high-cut that each kick opens and a 30 Hz low cut.",
    category=Category.TRACK, author="GnocchiBalboa", author_url="https://github.com/GnocchiBalboa",
    proof=Proof.UNTESTED, proof_note="Not yet run on a unit; TESTING.md.",
    menu=MenuEntry(fx2_id=0x0e, donor_desc=0x400d58b8, abbr=b"SHRD", fullname=b"SHRED", build_tag=False),
    params=(
        Param(b"FRQ1", 44, 128, active=True, formatter=_PLAIN,
              doc="bell 1, +24 dB: 20 to 260 Hz (the stock EQ's FRQ 20 to 60); 44 is the stock 34, about 48 Hz"),
        Param(b"FRQ2", 60, 128, active=True, formatter=_PLAIN,
              doc="bell 2, -24 dB: 20 to 260 Hz; 60 is the stock 39, about 66 Hz"),
        Param(b"FRQ3", 64, 128, active=True, formatter=_PLAIN,
              doc="bell 3, +24 dB: 260 Hz to 6.8 kHz (the stock EQ's FRQ 60 to 110)"),
        Param(b"DIST", 85, 128, active=True, formatter=_PLAIN,
              doc="drive into a hard clip, after the EQ and before the filter, as the stock FILTER's DIST: 0 dB up to 32, +0.37 dB a step above (+35 dB at 127)"),
        Param(b"CUT", 59, 128, active=True, formatter=_PLAIN,
              doc="high-cut frequency, as the stock FILTER's WIDTH with BASE 0 (59 is about 240 Hz)"),
        Param(b"ENV", 41, 128, active=True, formatter=_PLAIN,
              doc="how fast the kick's filter envelope falls, 2 ms to 2 s"),
        Param(b"Q1", 85, 128, active=True, formatter=_PLAIN, doc="bell 1's width, as the stock EQ's Q1"),
        Param(b"Q2", 127, 128, active=True, formatter=_PLAIN, doc="bell 2's width, as the stock EQ's Q2"),
        Param(b"Q3", 85, 128, active=True, formatter=_PLAIN, doc="bell 3's width"),
        _BLANK,
        Param(b"Q", 0, 128, active=True, formatter=_PLAIN, doc="the high-cut's resonance, as the stock FILTER's Q"),
        Param(b"DPTH", 91, 128, active=True, formatter=_BIP,
              doc="how far each kick opens (+) or closes (-) the high-cut, up to 64 steps"),
    ),
    dsp=DspSection(asm="modules/shred/shred.asm", ptable=_table.TABLE, priority=33,
                   bus_role=BusRole.NONE, ybase=YBase.NEVER, r7_latch_slot=None, gate_label=None),
    harness=Harness(layout_char=None, is_server=False),
    gates=(Gate("modules/shred/verify.py", remix_arg=False),),
    dear={"FRQ1": 127, "FRQ2": 127, "FRQ3": 127, "DIST": 127, "CUT": 127, "ENV": 127,
          "Q1": 127, "Q2": 127, "Q3": 127, "Q": 127, "DPTH": 127},
)
