"""Single-head Tape Echo on the two Octatrack audio DSPs."""
from pathlib import Path
from runpy import run_path
from remix.schema import (Category, Claims, Proof, BusRole, CavePatch, DspSection,
                          Formatter, FormatterReg, Gate, Harness, Kind, MenuEntry, Module, Param, YBase)

_TABLE = run_path(str(Path(__file__).with_name("voice.py")))["TABLE"]
_PLAIN = Formatter.PLAIN
_STEP = Formatter.STEPPED

MODULE = Module(
    name="tapeecho",
    key="TAPE ECHO",
    kind=Kind.DSP_EFFECT,
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.RENDER, proof_note="Live DSP render gates in verify.py. Hardware test pending.",
    doc="Mono DSP tape echo with stereo dry, FREE motor and tempo-synced BEAT crossfades.",
    menu=MenuEntry(
        fx2_id=0x0f,                  # its own id: stock SPRING REV stays
        donor_desc=0x400d5726,        # SPRING REV: all twelve descriptor slots
        abbr=b"TAPE",
        fullname=b"Tape Echo",
        build_tag=False,
    ),
    params=(
        # ---- page 1: live performance surface ---------------------------
        Param(b"TIME", 64, active=True, formatter=_PLAIN,
              doc="FREE: 46..231 ms; BEAT: twelve note divisions from 1/64 to dotted 1/4"),
        Param(b"FDBK", 64, active=True, formatter=_PLAIN,
              doc="repeat intensity; the upper range safely self-oscillates from tape noise"),
        Param(b"WOW", 25, active=True, formatter=_PLAIN,
              doc="0.8 Hz wow plus irregular flutter; about 8 cents at 44, 22 cents at 127"),
        Param(b"AGE", 64, 128, active=True, formatter=_PLAIN,
              doc="repeat bandwidth, flutter and noise; fresh at 0, worn at 127"),
        Param(b"SYNC", 0, 2, active=True, formatter=_STEP,
              labels=("FREE", "BEAT"),
              doc="FREE uses milliseconds; BEAT quantises TIME from stock tempo"),
        Param(b"MIX", 40, active=True, formatter=_PLAIN,
              doc="Dry at 0, full dry through 64, echo only at 127. The wet curve follows SEND at lower settings and returns to the original curve at high feedback."),
        # ---- detail/setup page (stock effect page 2) ---------------------
        Param(),  # former DRIVE: fixed at zero, including previously saved parts
        Param(),  # AGE moved to page 1; old page-2 values are ignored
        Param(), Param(), Param(), Param(),
    ),
    dsp=DspSection(
        asm="modules/tapeecho/engine.asm",
        priority=14,
        bus_role=BusRole.NONE,
        ybase=YBase.NEVER,
        r7_latch_slot=None,
        ptable=_TABLE, split_ptable=True,
    ),
    cf_patches=(CavePatch(
        label="Tape TIME formatter", cave_addr=None,
        pinned=bytes.fromhex(
            "7000103980000003028000000003223c000018b24c010000207946c82456"
            "2208674ad1c0700010398000000002800000000772184c010000d1c0d1fc"
            "0008eeb04a106728202f000802800000007f720c4c010000ee8841fa0050"
            "720012300800d1c12f4800084ef940013a08202f000802800000007fed88"
            "068000000800720a4c010000223c000001b94c4100002f4000082f00487a"
            "005b2f2f000c4eb940013a084fef000c4e750c11171c22272c32363b4044"
            "312f363400312f33325400312f333200312f31365400312f313600312f38"
            "5400312f31362e00312f3800312f345400312f382e00312f3400312f342e"
            "00256400"),
        source="modules/tapeecho/time_fmt.s",
        registers_formatter=FormatterReg(module="TAPE ECHO", slot=0),
    ),),
    claims=Claims(stock_instance_buffer=True, buffer_words=15808),
    harness=Harness(layout_char="6", is_server=False),
    gates=(Gate("modules/tapeecho/verify.py", remix_arg=False),),
    dear={"TIME": 127, "FDBK": 127, "WOW": 127, "AGE": 127, "SYNC": 1, "MIX": 127},
)
