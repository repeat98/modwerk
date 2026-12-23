"""PUSH PULL -- a passive program EQ that boosts and cuts at once. Original Modwerk design.

A stereo insert for FX1 or FX2 of any track (no bus role, no absolute Y, no
buffer). Page 1 is the low and the high side of a passive boost-and-cut
equalizer: CPS picks the low corner and LBA turns its boost and the cut
just above it together (the low-end trick, one knob), KPS picks the high
peak and HBA turns its boost with a shelf cut above it at half the amount,
HQ its width. The SETUP page: TUBE (harmonics added after the EQ, off at 0), OUT and
DELTA (the change alone). The curves are fitted to sweeps we measured
through two software equalizers of this kind (tables.py); only the fitted
numbers are kept. verify.py holds the assembly to reference.py's model bit
for bit. Run on an MKII unit over USB (TESTING.md).

The FX2 id: the card's 32 ids are all taken (docs/OCTATRACK_MORE_EFFECT_IDS.md),
so this draft keeps 0x0a as the scaffold left it. Over USB the base assigns
the live id; a card build waits for the owner.
"""
from pathlib import Path
from runpy import run_path

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, Module, Param, YBase)

_T = run_path(str(Path(__file__).with_name("tables.py")))
P, S, W, B = Formatter.PLAIN, Formatter.STEPPED, Formatter.WIDE_STEPPED, Formatter.BIPOLAR
BLANK = Param(b"", 0, 128, active=False, formatter=P)

MODULE = Module(
    name="push-pull",
    key="PUSH PULL",
    kind=Kind.DSP_EFFECT,
    doc="A passive program EQ: low boost-and-cut at CPS, a high peak at KPS with a shelf cut, tube and DELTA.",
    category=Category.TRACK, author="Andrey-Sidorkin", author_url="https://github.com/Andrey-Sidorkin",
    proof=Proof.HARDWARE, proof_note="the author's MKII, OS 1.40C, development twin 355cfdfa of base 0.8.6 and flashed base 0.8.6, 13 and 14 December 2026 (TESTING.md); verify.py renders it in dsp_host bit for bit against the model",

    menu=MenuEntry(
        fx2_id=0x0a,                  # no card id is free; the base assigns the live one over USB
        donor_desc=0x400d58b8,        # DARK REV; every drawn slot is written below
        abbr=b"PUSH",
        fullname=b"PUSH PULL",
        build_tag=False,
    ),

    params=(
        Param(b"CPS", 2, 5, active=True, formatter=S, labels=_T["CPS_NAMES"],
              doc="Low corner in Hz: 20, 30, 60, 100 or 150; the dip sits about three octaves above"),
        BLANK,
        Param(b"LBA", 0, 128, active=True, formatter=P,
              doc="Low boost and cut together, even in dB along the knob: flat at 0, about +6.5 dB at 64, +11.5 dB at the corner with a -5 dB dip above at 127"),
        Param(b"KPS", 4, 7, active=True, formatter=W, labels=_T["KPS_NAMES"],
              doc="High peak in kHz: 3, 4, 5, 8, 10, 12 or 16; the shelf cut above it follows"),
        Param(b"HQ", 64, 128, active=True, formatter=P,
              doc="The high peak's width: sharp at 0, broad at 127"),
        Param(b"HBA", 0, 128, active=True, formatter=P,
              doc="High boost with a shelf cut above it, even in dB along the knob: flat at 0, a +12 dB peak at 127 (+18 to +20 dB with HQ sharp, +8 to +9 dB broad)"),
        Param(b"TUBE", 0, 128, active=True, formatter=P,
              doc="Tube colour: 2nd and a little 3rd harmonic added to the part below 3 kHz, beside it, so the bass keeps its weight; off at 0, a loud bass's 2nd harmonic at -11 dB at 127"),
        BLANK,
        Param(b"OUT", 64, 128, active=True, formatter=B,
              doc="Output level (OUT/64)^2: silence at -64, 0 dB at 0, +12 dB at +63"),
        BLANK,
        # Stock's horizontal two-state switch (FILTER's HOLD) with stock's OFF / ON words, as
        # Sidechain Compressor draws its switches, not the round select STEPPED gives two values.
        Param(b"DELTA", 0, 2, active=True, formatter=Formatter.INHERIT, labels=("OFF", "ON"),
              formatter_word=0x4003c14c, widget_word=0x40046f10, word_12a=0,
              doc="ON plays only what PUSH PULL adds or takes away (wet minus dry)"),
        BLANK,
    ),

    dsp=DspSection(
        asm="modules/push-pull/push-pull.asm",
        # BYTE-LOAD-BEARING: the donor region is packed in this order.
        priority=38,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
        ptable=_T["TABLE"],
    ),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/push-pull/verify.py", remix_arg=False),),
    # TUBE on is the dearer loop (the curve and its DC blocker); every other
    # knob costs the same at any setting, and DELTA adds two instructions.
    dear={"CPS": 4, "LBA": 127, "KPS": 6, "HQ": 0, "HBA": 127, "TUBE": 127, "OUT": 127, "DELTA": 1},
)
