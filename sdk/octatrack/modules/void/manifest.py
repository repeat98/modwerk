"""VOID -- scrape: noise × audio-rate LFO or track level, then body + drive.

MODE=SCRAPE with one-sample FDBK through DRV. Stages: noise → HPF/COLR →
FDBK+DRV → AM → WID → BAL vs dry.

Modwerk first listing: LFO and TRCK only. Upstream AB/CD, EXT, physical-input
tap and Mute Modes OTFX mute cut need a later base feature; they are not in
this package. Ported from sambanks/octabam modules/void @ 8302560f (PR 1324).
"""
import math as _m

from remix.schema import (BusRole, Category, DspSection, Formatter, Gate, Harness,
                          Kind, MenuEntry, ModeView, Module, NameSelect, Param,
                          Proof, YBase)

_FS = 44100.0
_P = Formatter.PLAIN
_S = Formatter.STEPPED
_BLANK = Param(b"", 0)


def _q(v: float) -> int:
    return round(v * (1 << 23)) & 0xFFFFFF


def _rate_inc(k: int) -> int:
    """Phase step for RATE k: 2 Hz .. 200 Hz exponential."""
    f = 2.0 * (100.0) ** (k / 127.0)
    return _q(2.0 * f / _FS)


def _onepole(f: float) -> int:
    return _q(1.0 - _m.exp(-2.0 * _m.pi * f / _FS))


# P table, 387+ words (RATE + HPF + COLOR + ATTACK + RELEASE), as upstream.
RATE = tuple(_rate_inc(min(k, 127)) for k in range(129))
HPF = tuple(_onepole(20.0 * (400.0) ** (k / 127.0)) for k in range(129))
COLOR = tuple(_onepole(30.0 * (16000.0 / 30.0) ** (k / 127.0)) for k in range(129))
ATTACK = tuple(0x7fffff if k == 0 else _q(1.0 - _m.exp(-1.0 / (_FS * .0001 * 1000.0 ** (k / 127.0)))) for k in range(129))
RELEASE = tuple(0x7fffff if k == 0 else _q(1.0 - _m.exp(-1.0 / (_FS * .001 * 1000.0 ** (k / 127.0)))) for k in range(129))

# Free non-stock in Modwerk. Upstream PR 1324 used 0x0f (Tape Echo here);
# 0x0c is stock EQUALIZER.
FX2_ID = 0x21

MODULE = Module(
    name="void",
    key="VOID",
    kind=Kind.DSP_EFFECT,
    category=Category.TRACK,
    author="ilia-murzinov",
    author_url="https://github.com/ilia-murzinov",
    proof=Proof.RENDER,
    proof_note="modules/void/verify.py under dsp_host. Upstream MKII reports in "
               "upstream/modules/void are not Modwerk USB evidence.",
    doc="Noise texture: track↔noise BAL; LFO or track-level AM; DRV/FDBK on noise; WID.",
    menu=MenuEntry(
        fx2_id=FX2_ID,
        donor_desc=0x400d58b8,  # DARK REV page layout
        abbr=b"VOID",
        fullname=b"VOID",
        build_tag=False,
    ),
    params=(
        Param(b"BAL", 0, 128, active=True, formatter=_P,
              doc="dry to noise: 0 is exact dry, 127 pure noise; AM, DRV and FDBK act on the noise only"),
        Param(b"REL", 72, 128, active=True, formatter=_P,
              doc="LFO rate; release time when SRC is TRCK (0 follows each sample)"),
        Param(b"COLR", 64, 128, active=True, formatter=_P,
              doc="low-pass on the noise, after the HPF; 127 is open; the dry is untouched"),
        Param(b"HPF", 0, 128, active=True, formatter=_P,
              doc="high-pass on the noise, before COLR; 0 bypasses; the dry is untouched"),
        Param(b"DRV", 0, 128, active=True, formatter=_P,
              doc="soft-clip on the noise only (before BAL); 0 bypasses"),
        Param(b"FDBK", 0, 128, active=True, formatter=_P,
              doc="one-sample AC feedback on the noise only; 0 is off"),
        Param(b"MODE", 0, 3, active=True, formatter=_S,
              labels=("1", "2", "3"),
              doc="LFO wave shape or track-envelope curve"),
        Param(b"ATK", 0, 128, active=True, formatter=_P,
              doc="attack time on the track envelope when SRC is TRCK; 0 is instant"),
        Param(b"WID", 0, 128, active=True, formatter=_P,
              doc="noise stereo width; 0 is mono; the side shares HPF, COLR and DRV"),
        Param(b"SRC", 0, 2, active=True, formatter=_S,
              labels=("LFO", "TRCK"),
              doc="AM source: free-running LFO, or this track's level (TRCK)"),
        _BLANK,
        _BLANK,
    ),
    dsp=DspSection(
        asm="modules/void/void.asm",
        ptable=RATE + HPF + COLOR + ATTACK + RELEASE,
        # After LOFI2 (19); 18 is Airwindows Chorus / E-Verb.
        priority=20,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
    ),
    harness=Harness(layout_char="M", is_server=False),
    name_selects=(NameSelect(9, (
        ModeView(0, names={1: b"RATE", 6: b"MODE"}),
        ModeView(1, names={1: b"REL", 6: b"MODE"}),
    )),),
    gates=(Gate("modules/void/verify.py", remix_arg=False),),
    dear={"BAL": 127, "REL": 127, "MODE": 2, "DRV": 127,
          "FDBK": 100, "COLR": 0, "HPF": 127, "WID": 64},
)
