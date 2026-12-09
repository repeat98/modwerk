"""SPECTRUM -- a filter pedal, a per-track insert on FX1 or FX2.

By Sam Banks (GitHub sambanks), with stall and immediate-pass work by Yves
Rosius; ported from sambanks/octabam modules/spectrum at ad1523f2 (MIT, see
LICENSE). upstream/modules/spectrum/manifest.py is the original. MODE picks
the filter:

  * LADR -- the linear zero-delay Moog transistor ladder (audiojs/filter
    moogLadder, MIT), 24 dB/oct, resonance to the edge of self-oscillation
    at RES 127 and bounded there;
  * SEM -- a driven Oberheim SEM zero-delay SVF (Zavalishin's trapezoidal
    form, audiojs/filter oberheim, MIT); SHPE (page 2) sweeps LP -> BP -> HP
    (0 / 64 / 127), an equal-power crossfade between neighbours;
  * ISO -- an isolator (Airwindows Capacitor2, MIT); RES is the dielectric's
    colour.

ENV (a block-peak follower, instant attack, LSP = release) and LDP (an LFO,
LSP = speed) both move the cutoff; WDTH is mid/side width on the output.

Modwerk changes: one effect per module, so the VOWL formant bank (upstream's
MODE 3) is gone and MODE is LADR / SEM / ISO; it runs live on FX1 and FX2
(no SLOTS setting, no FX1-only dry pass, no store); the base assigns the
effect id; SHPE prints its number (upstream's LP/BP/HP formatter read the
descriptor clone's address, which no USB package unit supplies); MODE is a
name select, so it keeps its name and applies no per-mode defaults.
"""

from remix.schema import (BusRole, Category, DspSection, Formatter, Gate, Harness, Kind,
                          MenuEntry, ModeView, Module, NameSelect, Param, Proof, YBase)

_PLAIN = Formatter.PLAIN
_STEP = Formatter.STEPPED
_BIPOL = Formatter.BIPOLAR   # drawn -64..+63 around 64

_BLANK = Param(b"", 0)

# The SEM core's g/2 = tan(pi*fc/fs)/2 at FREQ 0, 4, .., 128 for fc = 60 Hz *
# 250^(FREQ/128): exponential, 8 octaves to 15 kHz, an equal step per
# detent. Halved so g stays a fraction: tan at 15 kHz is 1.82. Upstream's
# table, unchanged.
G2_TABLE = (
    0x004608, 0x005338, 0x0062e4, 0x007584, 0x008ba6, 0x00a5f3,
    0x00c534, 0x00ea59, 0x01167d, 0x014af3, 0x01894c, 0x01d367,
    0x022b7d, 0x029435, 0x0310b7, 0x03a4cb, 0x0454f5, 0x0526a1,
    0x06205b, 0x074a11, 0x08ad72, 0x0a5676, 0x0c541f, 0x0eb998,
    0x11a007, 0x15297c, 0x198619, 0x1efd7f, 0x260151, 0x2f5508,
    0x3c6e04, 0x508579, 0x748894,
    )

MODULE = Module(
    name="spectrum",
    key="SPECTRUM",
    kind=Kind.DSP_EFFECT,
    category=Category.TRACK, author="sambanks", author_url="https://github.com/sambanks",
    proof=Proof.RENDER,
    proof_note="verify.py under dsp_host: LADR, SEM and ISO bit-identical to upstream's spectrum.asm, "
               "plus upstream's filter gates. Not yet run on a unit as a Modwerk package.",
    doc="Filter: Moog ladder, SEM state-variable and isolator (Airwindows Capacitor2), "
        "with an envelope and an LFO on the cutoff, and stereo width.",
    menu=MenuEntry(
        fx2_id=0x0a,                  # a placeholder: the Modwerk base assigns the effect id at install
        donor_desc=0x400d58b8,        # DARK REV: 12 active slots, as upstream
        abbr=b"SPEC",
        fullname=b"Spectrum",
        build_tag=False,
    ),
    params=(
        # ---- page 1: the performance surface ----------------------------------
        Param(b"FREQ", 127, 128, active=True, formatter=_PLAIN,
              doc="cutoff, 60 Hz to 15 kHz exponential; LOW in ISO; ENV and the LFO move it"),
        Param(b"RES", 0, 128, active=True, formatter=_PLAIN,
              doc="resonance in LADR and SEM, COLR (the dielectric's colour) in ISO"),
        Param(b"ENV", 64, 128, active=True, formatter=_BIPOL,
              doc="envelope follower onto the cutoff, drawn -64 to +63; 0 is none"),
        Param(b"LDP", 0, 128, active=True, formatter=_PLAIN,
              doc="LFO depth onto the cutoff; 0 is none"),
        Param(b"LSP", 64, 128, active=True, formatter=_PLAIN,
              doc="LFO speed, about 0.08 to 9 Hz, and the envelope's release (0 slow, 127 fast)"),
        Param(b"WDTH", 64, 128, active=True, formatter=_BIPOL,
              doc="stereo width, drawn -64 to +63: 0 untouched, -64 mono, +63 doubles the sides"),
        # ---- page 2 ---------------------------------------------------------------
        Param(b"MODE", 0, 3, active=True, formatter=_STEP,
              labels=("LADR", "SEM", "ISO"),
              doc="filter: LADR (Moog ladder), SEM (state-variable), ISO (isolator)"),
        Param(b"SHPE", 0, 128, active=True, formatter=_PLAIN,
              doc="SEM only: 0 low-pass, 64 band-pass, 127 high-pass, crossfaded; --- in the other modes"),
        _BLANK, _BLANK, _BLANK, _BLANK,
    ),
    # MODE renames its neighbours and keeps its own name (a stock select's
    # look, as Ring SC and LOFI2 do): SHPE reads --- outside SEM, and ISO
    # calls FREQ and RES what they are there.
    name_selects=(NameSelect(6, (
        ModeView(mode=0, names={7: b"---"}),
        ModeView(mode=2, names={0: b"LOW", 1: b"COLR", 7: b"---"}),
    )),),
    dsp=DspSection(
        asm="modules/spectrum/spectrum.asm",
        # G2_TABLE is read with p:(r5)+ and interpolated linearly per block.
        ptable=G2_TABLE,
        priority=37,
        bus_role=BusRole.NONE,        # an insert: no bus role
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        gate_label=None,
    ),
    harness=Harness(layout_char=None, is_server=False),
    gates=(Gate("modules/spectrum/verify.py", remix_arg=False),),
    # ISO is the dearest loop since VOWL left (upstream priced the station on it);
    # every cutoff mover at maximum.
    dear={"FREQ": 64, "RES": 127, "ENV": 127, "LDP": 127, "LSP": 127, "WDTH": 0, "MODE": 2, "SHPE": 64},
)
