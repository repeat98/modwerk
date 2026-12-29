"""RINGBANK -- 4 Chamberlin BPs with per-band gains (octabam resonator port).

Synced from sambanks/octabam modules/resonator @ fb2e2766 (LIM, smooth SCAL, pitch page).
Modwerk id ringbank; FX1+FX2; not repeat98's eight-partial Resonator catalog module.
"""
import math as _m

from pathlib import Path
from runpy import run_path
from remix.schema import (BusRole, Category, DspSection, Formatter, Gate,
                          Harness, Kind, MenuEntry, Module, Param, Proof, YBase)

peak_limiter_source = run_path(str(Path(__file__).with_name("peak_limiter.py")))["source"]

_FS = 44100.0
_NYQ = _FS * 0.5
_FMIN, _FMAX = 40.0, 4000.0
_DAMP_MIN, _DAMP_MAX = 0.02, 1.6
_PLAIN = Formatter.PLAIN


def _q(v: float) -> int:
    return max(-(1 << 23), min((1 << 23) - 1, int(round(v * (1 << 23))))) & 0xFFFFFF


def _fc(i: int) -> float:
    return _FMIN * (_FMAX / _FMIN) ** (i / 32)


F_TAB = tuple(_q(2.0 * _m.sin(_m.pi * min(_fc(i), _NYQ * 0.45) / _FS))
              for i in range(33))
DAMP_TAB = tuple(_q(_DAMP_MIN * (_DAMP_MAX / _DAMP_MIN) ** ((i / 32) ** 2))
                 for i in range(33))
SCAL_TAB = tuple(_q((70 / 127) * (i / 32)) for i in range(33))

MODULE = Module(
    name="ringbank",
    key="RINGBANK",
    kind=Kind.DSP_EFFECT,
    category=Category.TRACK,
    author="ilia-murzinov",
    author_url="https://github.com/ilia-murzinov",
    proof=Proof.RENDER,
    proof_note="modules/ringbank/verify.py under dsp_host. Octabam origin/main "
               "resonator hardware notes are not Modwerk USB evidence.",
    doc="Four Chamberlin bandpass rings on FX1 or FX2, per-band gains, smooth SCAL, LIM, DECY.",
    menu=MenuEntry(
        fx2_id=0x20,
        donor_desc=0x400d58b8,
        abbr=b"RNGB",
        fullname=b"RINGBANK",
        build_tag=False,
    ),
    params=(
        Param(b"PIT1", 32, 128, active=True, formatter=_PLAIN,
              doc="band 1 centre pitch"),
        Param(b"PIT2", 48, 128, active=True, formatter=_PLAIN,
              doc="band 2 centre pitch"),
        Param(b"PIT3", 64, 128, active=True, formatter=_PLAIN,
              doc="band 3 centre pitch"),
        Param(b"PIT4", 80, 128, active=True, formatter=_PLAIN,
              doc="band 4 centre pitch"),
        Param(b"DECY", 127, 128, active=True, formatter=_PLAIN,
              doc="high rings longer and drives less; low is wider and tracks the input"),
        Param(b"MIX", 127, 128, active=True, formatter=_PLAIN,
              doc="0 is dry, 127 is wet only; exact passthrough when LIM is 0"),
        Param(b"GN1", 64, 128, active=True, formatter=_PLAIN,
              doc="band 1 level"),
        Param(b"GN2", 64, 128, active=True, formatter=_PLAIN,
              doc="band 2 level"),
        Param(b"GN3", 64, 128, active=True, formatter=_PLAIN,
              doc="band 3 level"),
        Param(b"GN4", 64, 128, active=True, formatter=_PLAIN,
              doc="band 4 level"),
        Param(b"SCAL", 1, 128, active=True, formatter=_PLAIN,
              doc="smooth gain scale: 0 is mute; 127 equals the former SCAL 70 maximum"),
        Param(b"LIM", 0, 128, active=True, formatter=_PLAIN,
              doc="peak limiter after MIX; 0 off, 1..127 approx -2.5..-20 dB ceiling"),
    ),
    dsp=DspSection(
        asm="modules/ringbank/ringbank.asm",
        subst={pl: peak_limiter_source("rspk", 0x29, 0x2a, 0x2b, 0x2c, 0x2d, 0x2e, 0x2f, knob=0xe, min_ceiling=0.10, smooth_bypass=True, collect=False) for pl in ("A", "B")},
        ptable=F_TAB + DAMP_TAB + SCAL_TAB,
        priority=32,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    harness=Harness(layout_char=None, is_server=False),
    gates=(Gate("modules/ringbank/verify.py", remix_arg=False),),
    dear={"GN1": 64, "GN2": 64, "GN3": 64, "GN4": 64,
          "PIT1": 64, "PIT2": 80, "PIT3": 96, "PIT4": 112,
          "SCAL": 1, "DECY": 127, "MIX": 127, "LIM": 0},
)