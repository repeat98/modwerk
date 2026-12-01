"""ECHO HALL -- a delay running into a slowly drifting figure-of-eight reverb, for FX2.

One effect: the echoes feed the hall, and BLND crossfades what is heard between the two.
Main page: DCY, FDBK, BLND / DIFF, TIME, MIX, all lockable. SETUP: (empty), DAMP, DRFT /
WIDE, LCUT, RATE. Two oscillators with a random wander move every line, the delay tap and
the damping a little, so the tail does not repeat. The tank runs at 22.05 kHz; the dry
frames pass untouched. generate.py writes echohall.asm.
"""

from remix.schema import (BusRole, Category, Claims, DspSection, Formatter, Gate,
                          Harness, Kind, MenuEntry, Module, Param, Proof, YBase)

# A plain 0..127 knob (both formatter words 0) whose FUNC + turn stops at 0, 64 and
# 127: stock's three-stop edit handler, written on every knob so none depends on what
# the donor's slot carries (docs/module-guides/effects.md, Traps).
K = dict(formatter_word=0, widget_word=0, word_12a=0x400328e4)
# SETUP's first slot is empty: the hall always has its full size (its line reads need no interpolation).
BLANK = Param(b"", 0, 128, active=False, formatter=Formatter.PLAIN)

MODULE = Module(
    name="echohall",
    key="ECHOHALL",
    kind=Kind.DSP_EFFECT,
    doc="Delay into a slowly drifting figure-of-eight reverb: time, feedback, decay, drift, blend.",
    category=Category.TRACK, author="GnocchiBalboa", author_url="https://github.com/GnocchiBalboa",
    proof=Proof.UNTESTED, proof_note="in development; no module behaviour has been verified",
    menu=MenuEntry(fx2_id=0x07, donor_desc=0x400d58b8,   # DARK REV's descriptor, every field written
                   abbr=b"ECHL", fullname=b"ECHO HALL", build_tag=False),
    params=(
        Param(b"DCY", 50, 128, True, doc="hall decay: a very short room at 0, tens of seconds at 127", **K),
        Param(b"FDBK", 50, 128, True, doc="repeats: up to 0.92 of each repeat goes round again at 110; above it on to 0.995, ringing on for minutes", **K),
        Param(b"BLND", 64, 128, True, doc="0 is only the hall, 127 only the echoes, 64 both equally loud", **K),
        Param(b"DIFF", 127, 128, True, doc="how dense the hall is: separate reflections at 0, a dense wash at 127", **K),
        Param(b"TIME", 11, 12, True, formatter=Formatter.WIDE_STEPPED,
              labels=("1/32", "1/16T", "1/16", "1/8T", "1/16.", "1/8", "1/4T", "1/8.", "1/4", "1/4.", "1/2", "1/2."),
              doc="each side repeats on this note at the project's tempo, the sides alternate half of it apart; halved past 1.29 s; longer than 600 ms the tape slows and darkens"),
        Param(b"MIX", 0, 128, True, doc="send: the hall and echoes added to the dry signal, which always stays at full level; 0 is exactly the dry signal", **K),
        BLANK,
        Param(b"DAMP", 15, 128, True, doc="how quickly the hall and the repeats lose their highs", **K),
        Param(b"DRFT", 32, 128, True, doc="how far the hall, the delay and the damping drift; none at 0, extreme at 127", **K),
        Param(b"WIDE", 63, 128, True, doc="stereo width of the hall and the echoes, from mono to full", **K),
        Param(b"LCUT", 80, 128, True, doc="removes lows from what enters the delay and the hall, 30 Hz to 7 kHz", **K),
        Param(b"RATE", 100, 128, True, doc="drift speed, 0.03 to 1.8 Hz up to 100, then to about 100 Hz", **K),
    ),
    dsp=DspSection(asm="modules/echohall/echohall.asm", priority=18,
                   bus_role=BusRole.NONE, ybase=YBase.NEVER,
                   r7_latch_slot=None, gate_label=None),
    # The ring stops at +$3DFD of the 16K FX2 slot: Sidechain Compressor keeps its cross-core
    # key window in the last $202 words of the bank-track-3 slots (issue #696).
    claims=Claims(stock_instance_buffer=True, buffer_words=15870),
    harness=Harness(layout_char=None, is_server=False),
    gates=(Gate("modules/echohall/verify.py", remix_arg=False),),
    # Only TIME gates work: past 600 ms the tape slows (its divide) and the filter is in, the dearest path.
    dear={"TIME": 9, "FDBK": 127, "DCY": 127, "DRFT": 127, "MIX": 127,
          "BLND": 64, "DAMP": 0, "RATE": 127, "WIDE": 127, "LCUT": 0, "DIFF": 127},
)
