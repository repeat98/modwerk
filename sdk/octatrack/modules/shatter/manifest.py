"""SHATTER, imported from sambanks/octabam at 0e2ea1d."""

import math
from pathlib import Path
from runpy import run_path

from remix.schema import (BusRole, Category, DspSection, Formatter, Gate,
                          Harness, Kind, Linked, MenuEntry, Module, Param, Proof, YBase)

_P = Formatter.PLAIN
_BLANK = Param(b"", 0)
_UI = "shatter_ui"
_ROOT = Path(__file__).resolve().parent
peak_limiter_source = run_path(str(_ROOT / "upstream/tools/remix/peak_limiter.py"))["source"]
_SIGNED_FOLD_PRODUCT = ("        move    y1,x0                    ; Keep FOLD_GAIN signed\n"
                       "        mpy     y0,x0,a")
_W = lambda sym: dict(formatter_word=0, widget_word=(_UI, sym))

FOLD_GAIN = tuple(
    ((1 << 23) - 1) if fold == 0 else
    round(((1 << 23) - 1) / math.sqrt(2 + fold / 8))
    for fold in range(128)
)

MODULE = Module(
    name="shatter",
    key="SHATTER",
    kind=Kind.DSP_EFFECT,
    category=Category.TRACK,
    author="ilia-murzinov",
    author_url="https://github.com/ilia-murzinov",
    proof=Proof.UNTESTED,
    proof_note="Port of sambanks/octabam SHATTER at 0e2ea1dabfafe11aa4ced362cc6f2e0e41890405; Modwerk behavior is untested.",
    doc="Crush insert: fold, clip, crush, chaotic feedback, stereo peak limiter after MIX.",
    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,
        abbr=b"SHTR",
        fullname=b"SHATTER",
        build_tag=False,
    ),
    params=(
        Param(b"DRV", 0, active=True, formatter=_P,
              doc="Dry-path drive; output gain is compensated after the dirt chain."),
        Param(b"FOLD", 0, active=True, **_W("wid_fold"),
              doc="Wavefolder. 0 is off; higher values fold more with partial output gain compensation."),
        Param(b"CLIP", 0, active=True, **_W("wid_clip"),
              doc="Clip threshold. 0 is open; 127 is a brick wall."),
        Param(b"CRSH", 0, active=True, **_W("wid_crsh"),
              doc="Bit-depth and sample-rate crush together."),
        Param(b"FDBK", 0, active=True, **_W("wid_fdbk"),
              doc="Feedback around the fold, clip and crush. CHAOS flips its polarity."),
        Param(b"MIX", 127, active=True, formatter=_P,
              doc="Dry/wet. 0 is bit-exact dry when LIM is 0."),
        Param(b"MODE", 0, 3, active=True, formatter=Formatter.STEPPED,
              labels=("HARD", "SOFT", "CHAOS"),
              doc="HARD or SOFT clipping, or CHAOS feedback polarity flips."),
        Param(b"TONE", 64, active=True, **_W("wid_tone"),
              doc="Feedback-loop shelf. 0 is dark; 127 is bright."),
        Param(b"RATE", 64, active=True, **_W("wid_rate"),
              doc="CHAOS polarity-flip rate. Ignored in HARD and SOFT."),
        Param(b"LIM", 0, 128, active=True, formatter=_P,
              doc="Stereo-linked peak limiter after MIX. 0 is off; 1–127 sets the ceiling from about −2.5 to −12 dBFS."),
        _BLANK,
        _BLANK,
    ),
    mode_slot=6,
    dsp=DspSection(
        asm="modules/shatter/upstream/shatter.asm",
        subst={pl: {**peak_limiter_source("shpk", 0x19, 0xd, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, knob=0xd),
                    "        mpy     y0,y1,a": _SIGNED_FOLD_PRODUCT}
               for pl in ("A", "B")},
        ptable=FOLD_GAIN,
        priority=18,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    linked=(Linked(_UI, "modules/shatter/upstream/ui.s", cpu="5475", dram=True),),
    harness=Harness(layout_char="4", is_server=False),
    gates=(Gate("modules/shatter/verify.py", remix_arg=False),),
    dear={"DRV": 127, "FOLD": 127, "CLIP": 100, "CRSH": 100, "FDBK": 80,
          "MIX": 127, "MODE": 2, "TONE": 100, "RATE": 100, "LIM": 100},
)
