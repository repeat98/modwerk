"""BUS COMP -- a bus compressor for the master track or any track's FX1 or FX2.

An original design by Andrey-Sidorkin (December 2026): a feed-forward, stereo-linked
compressor whose detector has its own high-pass (SCHP), so the bass passes without
pumping the mix. A buffer-free insert: no allocator, no bus role, no absolute Y; all
state in its own r7 block ($00..$3f), cleared by init.

Signal path (engine.asm has the detail):
  detector   d = (L + R) / 2 -> SCHP high-pass (2nd order, OFF = exact) -> |.|
             -> peak follower with ATK / REL (REL AUTO adds a slow follower; the note values
             follow the project tempo, read every block, never a clock of its own)
  per block  level in log2 -> over the threshold x (1 - 1/RAT) -> gain reduction,
             plus MKUP -> linear gain, ramped over the next block
  per sample out = dry + MIX x (soft-saturated(x * gain) - dry); SAT 0 = no saturation

Page 1 keeps slots 2 and 5 (the right-hand column) free for the gain-reduction bar (bc_meter.c);
r7 $25 holds the gain reduction for it.

LCMP splits the audio at the SCHP frequency (low = a Butterworth low-pass, high = the rest, so the
two always sum to the input) and compresses the low band alone: 3:1 from 3 dB under its own
running level, at most 3 dB, quick (5 ms), with a slow make-up (the reduction's own running level)
that gives the level back (1.5 x, since the loud notes carry the level), so loud notes come down,
quiet ones up, and the bass keeps its loudness (a steady drone comes out about 1 dB up).
The running level and the make-up hold while the bass is 12 dB or more under it (a break), so a
drop meets the level of the part before it; bass that stays there for 2 s, and over -60 dBFS, is a
quieter part, and the level falls 1 dB a second to find it. OFF, or SCHP OFF, is the input word exactly.

The ptable holds the attack, release and ratio constants, the five detector high-pass
filters, and the log2 and exp2 interpolation tables. Everything below is generated here,
not typed by hand.
"""
import math

from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate, Harness, Kind, Linked,
                          MenuEntry, Module, Param, YBase)

FS = 44100.0
ATK_MS = (0.1, 0.3, 1.0, 3.0, 10.0, 30.0)
REL_NOTES = (0.125, 0.25, 0.5, 1.0, 2.0, 4.0)  # 1/32, 1/16, 1/8, 1/4, 1/2 note and a bar, in beats
AUTO_FAST_S = 0.08                           # AUTO's fast follower
RATIOS = (1.5, 2.0, 4.0, 10.0)
SCHP_HZ = (None, 60.0, 150.0, 250.0, 500.0)
# LCMP, the low band's own mild compressor (no knobs; split at the SCHP frequency, off with SCHP OFF)
LC_ATK_S, LC_REL_S = 0.005, 0.25          # its peak follower, per sample
LC_RISE_S, LC_FALL_S = 2.0, 2.0           # the low band's running level, per block (fs / 16)
LC_THRESH_DB = -3.0                      # 3:1 from this far under that level ...
LC_CAP_DB = 3.0                          # ... at most this much; a slow make-up (gr's running level) gives it back
LC_HOLD_BELOW_DB = 12.0                  # this far under its running level, the level holds (a break)
LC_WAIT_S = 2.0                          # held this long on end, the level starts to fall ...
LC_DROP_DB_S = 1.0                       # ... this fast ...
LC_FLOOR_DBFS = -60.0                    # ... unless the bass is under this (silence holds it for good)
LC_REST = 1 << 12                        # el (LSB) where LCMP is out: 2^-11; whole at twice that. Over the low-pass's rest
LC_START_DBFS = -18.0                    # the running level at init (engine.asm, init)


def q23(v):
    i = max(-(1 << 23), min((1 << 23) - 1, int(round(v * (1 << 23)))))
    return i & 0xFFFFFF


def onepole(seconds):
    return 1.0 - math.exp(-1.0 / (seconds * FS))


def highpass(f):
    """(b0, b1, b2, -a1, -a2) / 4 of a Butterworth high-pass (Q 0.7071); None = an exact wire."""
    if f is None:
        return (0.25, 0.0, 0.0, 0.0, 0.0)
    w = 2 * math.pi * f / FS
    cw, al = math.cos(w), math.sin(w) / (2 * 0.7071067811865476)
    a0 = 1 + al
    b0 = (1 + cw) / 2 / a0
    return (b0 / 4, -2 * b0 / 4, b0 / 4, (2 * cw / a0) / 4, (-(1 - al) / a0) / 4)


def lowpass(f):
    """(b0, b1, b2, -a1, -a2) / 4 of LCMP's Butterworth low-pass (Q 0.7071), an octave above SCHP:
    x + K lo is a shelf that is fully down below SCHP and eases off over the octave above it (at the
    corner itself the low-pass is 90 degrees behind and K would cut nothing). None (SCHP OFF, LCMP
    silent) takes 150 Hz so the filter state stays sane."""
    w = 2 * math.pi * 2 * (f or 150.0) / FS
    cw, al = math.cos(w), math.sin(w) / (2 * 0.7071067811865476)
    a0 = 1 + al
    b0 = (1 - cw) / 2 / a0
    return (b0 / 4, 2 * b0 / 4, b0 / 4, (2 * cw / a0) / 4, (-(1 - al) / a0) / 4)


def db32(db):
    """dB as log2 / 32, the engine's level unit."""
    return math.log2(10 ** (db / 20)) / 32


def note_factor(beats):
    """A note's release follower: time constant a third of the note, so it has let go by the next one.
    The coefficient is 1 / (tau fs) = tempo24 x this x 4 (tempo24 = 24 x BPM; tau fs >= 367, so 1/x
    is within 0.14 % of 1 - exp(-1/x)); quartered so it is a fraction."""
    return 3 * (1 << 23) / (1440 * beats * FS) / 4


REL_BASE, RAT_BASE, SCHP_BASE = 6, 13, 17
LOG_BASE = SCHP_BASE + 5 * len(SCHP_HZ)      # 42
EXP_BASE = LOG_BASE + 33                     # 75
TABLE = tuple(
    [q23(onepole(t / 1000)) for t in ATK_MS]                       # 0..5   ATK
    + [q23(note_factor(b)) for b in REL_NOTES]                     # 6..11  REL notes (x tempo24 x 4)
    + [q23(onepole(AUTO_FAST_S))]                                  # 12     REL AUTO, fast follower
    + [q23(1 - 1 / r) for r in RATIOS]                             # 13..16 RAT slope
    + [q23(c) for f in SCHP_HZ for c in highpass(f)]               # 17..41 SCHP biquads
    + [q23(math.log2(0.5 + i / 64) / 32) for i in range(33)]       # 42..74 log2(m)/32, m in [0.5, 1]
    + [q23(2 ** (i / 32 - 1)) for i in range(33)]                  # 75..107 2^(f - 1), f in [0, 1]
)
LP_BASE = EXP_BASE + 33                      # 108
LC_BASE = LP_BASE + 5 * len(SCHP_HZ)         # 133
TABLE += tuple(
    [q23(c) for f in SCHP_HZ for c in lowpass(f)]                 # 108..132 LCMP low-pass
    + [q23(onepole(LC_ATK_S)), q23(onepole(LC_REL_S)),            # 133, 134 per sample
       q23(1.0 - math.exp(-16.0 / (LC_RISE_S * FS))),             # 135 running level, rising
       q23(1.0 - math.exp(-16.0 / (LC_FALL_S * FS))),             # 136 falling
       q23(db32(-LC_HOLD_BELOW_DB)),                              # 137 hold this far under
       q23(db32(LC_THRESH_DB)), q23(db32(LC_CAP_DB))]             # 138 threshold, 139 cap
)
assert len(TABLE) == LC_BASE + 7
# SAT's make-up: d(P) = 1 - RMS out / RMS in of the driven branch, (z - z^3/3) / 4 with z = clip(4 y),
# for a sine of peak P into the saturator, P = 3 dB steps from -48 dB (y itself clips at 0 dBFS)
SC_BASE = LC_BASE + 7                        # 140
SC_EASE_S = 0.05
# The make-up reads the last 16-frame block's peak |h|, which sits under the waveform's true peak:
# the table is read 3 dB up (tuned on the developer's MKII recordings: the whole mix within 0.1 dB
# and below 120 Hz within 0.05 dB of SAT 0, SCHP and LCMP off and on; noise within 0.6 dB).
SAT_K, SAT_UP_DB = 1.0, 3.0
SAT_SPLIT_HZ = 150.0                         # SAT drives only what is above this (one pole)


def sat_loss(peak_db):
    n = 4096
    y = [max(-1.0, min(1.0, 10 ** (peak_db / 20) * math.sin(2 * math.pi * (i + 0.5) / n))) for i in range(n)]
    z = [max(-1.0, min(1.0, 4 * v)) for v in y]
    d = [(v - v ** 3 / 3) / 4 for v in z]
    return 1.0 - math.sqrt(sum(v * v for v in d) / sum(v * v for v in y))


TABLE += tuple(q23(min(0.95, SAT_K * sat_loss(6.0206 * (i / 2 - 8) + SAT_UP_DB))) for i in range(19))   # 140..158
SC_EASE = q23(1.0 - math.exp(-16.0 / (SC_EASE_S * FS)))
ATK7 = len(TABLE)                            # 159: ATK's seventh position, 100 ms (past the 6 at 0..5)
assert ATK7 == 159
TABLE += (q23(onepole(0.1)),)
SAT_SPLIT = q23(1.0 - math.exp(-2 * math.pi * SAT_SPLIT_HZ / FS))
assert f"#>${SAT_SPLIT:06x}" in open(__file__.replace("manifest.py", "engine.asm")).read()
assert f"#>${SC_EASE:06x}" in open(__file__.replace("manifest.py", "engine.asm")).read(), f"{SC_EASE:06x}"
LC_START = q23(db32(LC_START_DBFS))
LC_WAIT = round(LC_WAIT_S * FS / 16)
LC_DROP = q23(db32(LC_DROP_DB_S) * 16 / FS)
LC_FLOOR = q23(db32(LC_FLOOR_DBFS))
for _c in (LC_START, LC_WAIT, LC_DROP, LC_FLOOR, LC_REST, 2 * LC_REST):
    assert f"#>${_c:06x}" in open(__file__.replace("manifest.py", "engine.asm")).read(), f"{_c:06x}"

THRS_LABELS = tuple(str(d) for d in range(-40, 1))
MKUP_LABELS = tuple(f"{d:+d}" if d else "0" for d in range(-5, 16))

P, S, W = Formatter.PLAIN, Formatter.STEPPED, Formatter.WIDE_STEPPED

MODULE = Module(
    name="bus-comp",
    key="BUS COMP",
    kind=Kind.HYBRID,
    doc="Bus compressor: threshold, ratio, attack, release, detector high-pass, parallel mix.",
    category=Category.TRACK, author="Andrey-Sidorkin", author_url="https://github.com/Andrey-Sidorkin",
    proof=Proof.RENDER, proof_note="verify.py through dsp_asm and dsp_host; unit runs in TESTING.md",

    menu=MenuEntry(
        fx2_id=0x0a,
        donor_desc=0x400d58b8,     # DARK REV
        abbr=b"BUSC",
        fullname=b"BUS COMP",
        build_tag=False,
    ),

    # Page 1: A THRS, B MKUP, D ATK, E REL; C and F stay free for the gain-reduction bar.
    # Page 2: A RAT, B SCHP, C MIX, D SAT, E LCMP.
    params=(
        Param(b"THRS", 30, 41, True, W, labels=THRS_LABELS,
              doc="threshold in dBFS at the effect's input, -40 to 0 (0 = hardly any compression)"),
        Param(b"MKUP", 5, 21, True, W, labels=MKUP_LABELS,
              doc="make-up gain in dB after the compressor"),
        Param(),
        Param(b"ATK", 4, 7, True, W, labels=("0.1", "0.3", "1", "3", "10", "30", "100"),
              doc="attack time in milliseconds"),
        Param(b"REL", 6, 7, True, W, labels=("1/32", "1/16", "1/8", "1/4", "1/2", "1BAR", "AUTO"),
              doc="release: a note at the project tempo, or AUTO (fast after short peaks, slower after long ones)"),
        Param(),
        # Stock's 3-4 position switch (SRC SETUP's LOOP, modwerk_page.h): seen on the MKII as a
        # horizontal four-position switch. CHORUS.TAPS' five-tick dial stopped 10:1 at two o'clock.
        Param(b"RAT", 2, 4, True, S, labels=("1.5", "2", "4", "10"), widget_word=0x40046c28,
              doc="ratio above the threshold: 1.5:1, 2:1, 4:1 or 10:1"),
        Param(b"SCHP", 0, 5, True, S, labels=("OFF", "60", "150", "250", "500"),
              doc="detector high-pass in Hz: the bass below it does not push the compressor"),
        Param(b"MIX", 127, 128, True, P,
              doc="parallel mix: 0 = the dry track exactly, 127 = compressed only"),
        Param(b"SAT", 0, 128, True, P,
              doc="soft saturation after the compressor; 0 = off"),
        # Drawn as stock's horizontal two-state switch (AMP SETUP's SYNC) with stock's OFF / ON
        # words (sdk/machines/octatrack/include/modwerk_page.h), not the CHORUS.TAPS select the
        # builder gives every STEPPED slot, which draws two values as a circle.
        Param(b"LCMP", 0, 2, True, Formatter.INHERIT, labels=("OFF", "ON"),
              formatter_word=0x4003c14c, widget_word=0x40046f10, word_12a=0,
              doc="evens out the bass below SCHP on its own, against its running level; needs SCHP on"),
        Param(),
    ),

    dsp=DspSection(
        asm="modules/bus-comp/engine.asm",
        priority=10,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
        ptable=TABLE,
    ),

    # The gain-reduction bar: engine.asm sends its own gain reduction every frame
    # through the base's stream (ot_dsp_effects, a base built with --stream-channel, as the beta base);
    # bc_meter.c takes it and draws it in page 1's free column (runtime.json; gen_meter.py writes
    # bc_meter.s). The package must require the base's programs feature (loader ABI 9), as Scat Johnson's:
    #   python3 -B sdk/runtime/loader/abi9.py bus-comp.mwrm -o bus-comp-stream.mwrm --requires programs
    # module:dev does not, so try that file with npm run device -- try. Measured on the MKII twin 355cfdfa,
    # 15 Dec 2026: T8 FX2 3.1-4.8 dB at THRS -16, MKUP 0 and +12 alike; T1 FX2 (core 1) 3.0 / 2.9 dB;
    # T8 FX1 with stock COMPRESSOR in FX2 1.7 / 3.3 dB; no crash, stall, freeze or skipped track. A slot a Part
    # brings gets no lane (dotted outline): pick BUS COMP again.
    linked=(Linked("bus-comp", "modules/bus-comp/bc_meter.s", cpu="5475", dram=True),),

    harness=Harness(layout_char=None, is_server=False),

    gates=(Gate("modules/bus-comp/verify.py", remix_arg=False),),
    # Dearest: AUTO release (the slow follower), a detector filter, saturation on, parallel mix.
    dear={"THRS": 0, "RAT": 3, "ATK": 0, "REL": 6, "MKUP": 20, "SCHP": 4, "MIX": 64, "SAT": 127, "LCMP": 1},
)
