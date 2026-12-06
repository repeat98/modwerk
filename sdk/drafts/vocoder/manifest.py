"""VOCODER -- a ten-band channel vocoder after the Roland VP-330.

By Ignorato, with Yves Rosius; ported from sambanks/octabam modules/vocoder at
ad1523f2 (MIT, (c) 2026 Sam Banks). upstream/ holds the originals.

A per-track insert. The track's audio is the modulator (a voice); the carrier
is the built-in 8' and 4' sawtooths at NOTE (p-lock NOTE on the steps to play a
melody), or the track's right channel with MODE EXT (a THRU track with the
voice on input A and a synth on input B). Ten bands at the VP-330's centres,
each a 4th-order pair on both sides. DESIGN.md has the law and the reasons;
vocoder_ref.py is the float reference, vocoder_law.py the tables.

Modwerk changes: vocoder.asm and the tables are upstream's unchanged. The
manifest drops octabam's registry id (the base assigns the effect id at
install; 0x0a is only a preference), its evidence/bench_only fields and its
remix gate; verify.py assembles vocoder.asm on its own and renders it in
dsp_host. It still runs only on FX2 of T2, T4, T6 and T8 (r7 0x6500, 0x6b00),
a dry pass elsewhere: the even tracks take a NEIGHBOR machine's audio, and
two per DSP core is the measured limit.
"""
import sys as _sys
from pathlib import Path as _Path

from remix.schema import (BusRole, Category, Claims, DspSection, Formatter, Gate, Harness,
                          Kind, MenuEntry, Module, Param, Proof, YBase)

_sys.path.insert(0, str(_Path(__file__).resolve().parent))
import vocoder_law as _ref  # noqa: E402  (numpy-free)


def _q23(v):
    """Q23, two's complement in 24 bits, held at the largest positive value."""
    return min(round(v * (1 << 23)), 0x7FFFFF) & 0xFFFFFF


# P table, 166 words, read through the ptable literal (vocoder.asm's header):
#   +0 BAND[10] x {W/2, f1, f2}   +30 OCT[8]   +38 GLD[5]   +43 RNG[3]   +46 DOWN[10][12]
BAND = tuple(_q23(v) for f1, f2, w in _ref.band_coefs() for v in (w, f1, f2))
OCT = _ref.OCT
GLD = _ref.GLD
RNG = _ref.RNG
DOWN = _ref.DOWN_WORDS
assert len(BAND) == _ref.TABLE_OCT and len(BAND) + len(OCT) == _ref.TABLE_GLD
assert _ref.TABLE_GLD + len(GLD) == _ref.TABLE_RNG and _ref.TABLE_RNG + len(RNG) == _ref.TABLE_DOWN

NOTE_LABELS = tuple(_ref.note_name(k) for k in range(61))
_P = Formatter.PLAIN
_BLANK = Param(b"", 0)

MODULE = Module(
    name="vocoder",
    key="VOCODER",
    kind=Kind.DSP_EFFECT,
    category=Category.TRACK, author="Ignorato", author_url="https://github.com/Ignorato",
    proof=Proof.RENDER,
    proof_note="modules/vocoder/verify.py in dsp_host against vocoder_ref.py. Upstream's MKII "
               "reports (octabam, Oct 2026) are not Modwerk USB evidence.",
    doc="Ten-band vocoder after the Roland VP-330: the track's voice, a built-in carrier at NOTE or input B. FX2 of tracks 2, 4, 6 and 8 only.",
    menu=MenuEntry(
        fx2_id=0x0a,                  # a preference only: the base gives it its own id at install
        donor_desc=0x400d58b8,        # DARK REV
        abbr=b"VOCO",
        fullname=b"VOCODER",
        build_tag=False,
    ),
    params=(
        Param(b"NOTE", 24, 61, active=True, formatter=Formatter.WIDE_STEPPED, labels=NOTE_LABELS,
              doc="the built-in carrier's pitch, C1 to C6; p-lock it to play a melody"),
        Param(b"BEND", 64, 128, active=True, formatter=Formatter.BIPOLAR,
              doc="pitch bend on NOTE: the crossfader as a pitch wheel, over the range RANG sets"),
        Param(b"GEND", 64, 128, active=True, formatter=Formatter.BIPOLAR,
              doc="formants: -64 a bigger, male voice (x0.84, -3 st) to +63 a female one (x1.41, +6 st)"),
        Param(b"WHSP", 0, 128, active=True, formatter=_P,
              doc="whisper: the built-in carrier from sawtooths (0) to noise (127)"),
        Param(b"DRY", 0, 128, active=True, formatter=_P,
              doc="the dry voice mixed in"),
        Param(b"CONS", 48, 128, active=True, formatter=_P,
              doc="consonants: the voice above 4 kHz passed through, as the VP-330 does"),
        Param(b"MODE", 0, 2, active=True, formatter=Formatter.STEPPED, labels=("INT", "EXT"),
              doc="carrier: INT is the built-in sawtooths at NOTE; EXT is the right channel (input B)"),
        Param(b"SCAL", 0, len(_ref.SCALE_LABELS), active=True, formatter=Formatter.WIDE_STEPPED,
              labels=_ref.SCALE_LABELS,
              doc="the scale NOTE snaps to (the scale note at or below); CHRO is every semitone"),
        Param(b"GLDE", 0, 5, active=True, formatter=Formatter.STEPPED, labels=_ref.GLIDE_LABELS,
              doc="glide on NOTE and BEND, in ms (OFF is 8 ms, which smooths BEND's steps)"),
        Param(b"RANG", 0, 3, active=True, formatter=Formatter.STEPPED, labels=_ref.RANGE_LABELS,
              doc="BEND's reach: +-12, +-6 or +-24 semitones"),
        Param(b"KEY", 0, 12, active=True, formatter=Formatter.WIDE_STEPPED, labels=_ref.KEY_LABELS,
              doc="the scale's root, C to B; no effect with SCAL at CHRO"),
        _BLANK,
    ),
    mode_slot=6,
    dsp=DspSection(
        asm="modules/vocoder/vocoder.asm",
        ptable=BAND + OCT + GLD + RNG + DOWN,
        priority=19,
        bus_role=BusRole.NONE,        # an insert
        ybase=YBase.NEVER,            # its FX2 buffer only (claims), resolved by the base
        r7_latch_slot=None,
        gate_label=None,
    ),
    harness=Harness(layout_char="X", is_server=False, render_r7=5),   # runs at 0x6500/0x6b00 only
    # The slot's FX2 buffer (read through X:0x213 at init, as stock DELAY): GEND writes 20 words
    # of analysis coefficients 256 words in. It runs only at FX2 positions 1 and 3.
    claims=Claims(stock_instance_buffer=True, buffer_words=20),
    gates=(Gate("modules/vocoder/verify.py", remix_arg=False),),
    dear={"NOTE": 60, "BEND": 127, "GEND": 127, "WHSP": 127, "CONS": 127, "DRY": 127, "MODE": 1, "GLDE": 4,
          "SCAL": 9, "RANG": 2, "KEY": 11},
)
