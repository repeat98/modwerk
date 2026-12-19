"""VCA160 -- a VCA compressor after a 1976 true-RMS compressor/limiter, for FX1 or FX2 of any track.

MaMarko's (Marko Brajkovic, braikomarko-hub) module from octabam: sambanks/octabam modules/vca160 at ad1523f2
(MIT, LICENSE; the code there was written with Claude). upstream/ holds its files unchanged. It was dB666 in the
author's own images before it came to octabam.

  * the detector is a true-RMS one: the mean square of the signal through one time constant. A release of 125 dB/s
    fixes it at tau = 10 log10(e)/125 = 34.7 ms, and the same tau gives attacks near 15 / 5 / 3 ms for 10 / 20 / 30 dB
    over the threshold, so attack and release follow the music and are no knobs;
  * THRS takes the threshold off the detector's dB output, a hard knee, or KNEE OVER's 10 dB soft knee;
  * RATI sends a fraction k of the dB above the threshold to the VCA: ratio = 1/(1 - k). k runs 0..0.992
    (1:1 .. 120:1) over RATI 0..100 and on to k = 2 (-1:1, negative compression) over 101..127;
  * OUT, +-20 dB; MIX, dry to wet, 0 an exact passthrough;
  * KEY: OFF (the track itself) or T1..T8: that track's block mean square.
Stereo-linked: one detector on (L^2 + R^2)/2, one gain for both channels.

What Modwerk changed: octabam's KEY read KEYBUS, an octabam module that publishes every track's block mean square.
Here KEY reads the Modwerk base's key bus (sdk/machines/octatrack/dsp-sites.json feature 8, "keybus"), with the reader
RINGMOD SC uses (npp1993, MIT), and sums the key's 32 words itself exactly as KEYBUS did, so vca160_ref.py's model is
upstream's. Over USB the package must require that feature (ABI 9, `requiresFeatures: ["keybus"]` and RINGMOD SC's read
claims in its package entry, at listing); until the bus is live on its core KEY acts as OFF. A card image has no key
bus. Dropped with octabam's infrastructure: the BRAIN store and brain.lock, `requires KEYBUS`, the template and
generate_asm.py (vca160.asm is committed as generated), and the fixed id 0x1b (preferred only; the base assigns one).
Not run on a unit in this form; dB666's unit runs (README) were on octabam images.
"""
import math as _m

from remix.schema import (BusRole, Category, DspSection, Formatter, Gate, Harness, Kind, MenuEntry, Module,
                          Param, Proof, YBase)

FS = 44100.0


def _q(v):
    i = round(v * (1 << 23))
    i = max(-(1 << 23), min((1 << 23) - 1, i))
    return i & 0xFFFFFF


# ---- the model (upstream's constants, unchanged) ----------------------------
RELEASE_DB_S = 125.0
TAU = 10 * _m.log10(_m.e) / RELEASE_DB_S     # 34.7 ms: the RMS detector
ALPHA = 1.0 - _m.exp(-1.0 / (FS * TAU))
THR_LO, THR_HI = -50.0, 0.0                  # dBFS RMS
OUT_DB = 20.0
K_160 = 0.992                                # 120:1 at RATI 100
RATI_160 = 100                               # RATI above this: negative compression
KNEE_DB = 10.0                               # the soft knee's width, a choice
DB_PER_BIT = 10 * _m.log10(2.0)              # 3.0103 dB per bit of MEAN SQUARE

# P table: LOG[i] = log2(0.5 + i/64)/32 (33), EXP[i] = 2^(i/32)/2 (33; the last is 1.0, held at full scale).
LOG = tuple(_q(_m.log2(0.5 + i / 64) / 32) for i in range(33))
EXP = tuple(_q(2.0 ** (i / 32) / 2) for i in range(33))
EXP_AT = len(LOG)
PTABLE = LOG + EXP

W32 = KNEE_DB / DB_PER_BIT / 32
CONST = {
    "ALPHA": ALPHA,
    "THLO": THR_LO / DB_PER_BIT / 32,
    "THSPAN": (THR_HI - THR_LO) / DB_PER_BIT / 32,
    "K1": K_160 * 128 / RATI_160 / 2,
    "WRAT": RATI_160 / 128,
    "K2Q": 128 / (127 - RATI_160) / 2 / 4,
    "OUTK": 128 * OUT_DB / 63.5 / (20 * _m.log10(2.0)) / 32,
    "W2": W32 / 2,
    "W32": W32,
    "IW8": 1.0 / (2 * W32) / 8,
    "TMIN": -0.5,                             # -96 dB
    "TMAX": 0.125,                            # +24 dB
    "STRETCH": 1.0 / 127.0,
}
CONSTQ = {k: _q(v) for k, v in CONST.items()}
CONSTQ.update(EXP_AT=EXP_AT)

_P = Formatter.PLAIN
_B = Formatter.BIPOLAR

MODULE = Module(
    name="vca160",
    key="VCA160",
    kind=Kind.DSP_EFFECT,
    category=Category.TRACK, author="braikomarko-hub", author_url="https://github.com/braikomarko-hub",
    proof=Proof.RENDER,
    proof_note="verify.py bit-exact against vca160_ref.fixed() in dsp_host, KEY from a planted base key bus; "
               "not run on a unit in this form.",
    doc="VCA compressor after a 1976 true-RMS unit: THRS, RATI to 120:1 and beyond, OUT, KEY from any track, MIX, KNEE.",
    menu=MenuEntry(
        fx2_id=0x1b,                  # preferred only: the base gives the effect its own id at install
        donor_desc=0x400d58b8,        # DARK REV: 12 active slots
        abbr=b"V160",
        fullname=b"VCA160",
        build_tag=False,
    ),
    params=(
        Param(b"THRS", 96, 128, active=True, formatter=_P,
              doc="THRESHOLD: -50 dBFS (0) .. 0 dBFS (127) RMS"),
        Param(b"RATI", 50, 128, active=True, formatter=_P,
              doc="COMPRESSION: 0 = 1:1, 50 = 2:1, 75 = 4:1, 100 = 120:1, 127 = -1:1"),
        Param(b"OUT", 64, 128, active=True, formatter=_B,
              doc="OUTPUT GAIN: -20 .. +20 dB, 0 = unity"),
        Param(b"KEY", 0, count=9, active=True, formatter=Formatter.WIDE_STEPPED,
              labels=("OFF", "T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8"),
              doc="the detector's source: OFF = this track, T1..T8 = that track through the base's key bus"),
        Param(b"MIX", 127, 128, active=True, formatter=_P,
              doc="dry/wet: 127 = compressed only, 0 = exact passthrough (parallel compression between)"),
        Param(b"", 0),
        Param(b"KNEE", 0, count=2, active=True, formatter=Formatter.STEPPED,
              labels=("HARD", "OVER"),
              doc="HARD = the hard knee; OVER = a 10 dB soft knee"),
        Param(b"", 0), Param(b"", 0), Param(b"", 0), Param(b"", 0), Param(b"", 0),
    ),
    dsp=DspSection(
        asm="modules/vca160/vca160.asm",
        ptable=PTABLE,
        priority=26,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,            # no absolute Y it writes; the key bus is read only
        r7_latch_slot=None,
        gate_label=None,
        # No hooks and no claims here: the key bus is the base's (USB, ABI 9 `requires keybus`; its read claims are
        # declared on the package entry, as RINGMOD SC's). A card image has no bus, and KEY acts as OFF there.
    ),
    harness=Harness(layout_char=None, is_server=False),
    gates=(Gate("modules/vca160/verify.py", remix_arg=False),),
    # No branch on a knob in the sample loop; KEY T1..T8 adds the per-block sum of the key's 32 words.
    dear={"THRS": 0, "RATI": 127, "OUT": 127, "KEY": 5, "MIX": 127, "KNEE": 1},
)
