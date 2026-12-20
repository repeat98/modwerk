"""Seeded step effects for the Octatrack's FX inserts."""
from pathlib import Path
from runpy import run_path
from remix.schema import (Category, Proof, BusRole, DspSection, Formatter, Gate,
                          Harness, Kind, Linked, MenuEntry, ModeView, Module, Param, YBase)

v = run_path(str(Path(__file__).with_name("voice.py")))


def control(i, name):
    labels = v["LABELS"].get(i)
    fmt = (Formatter.STEPPED if i in (6, 8) else Formatter.WIDE_STEPPED if labels else
           Formatter.BIPOLAR if i in (3, 4) else Formatter.PLAIN)
    return Param(name.encode(), v["DEFAULTS"][i], len(labels) if labels else 128,
                 active=True, formatter=fmt, labels=labels, doc=v["DOCS"][i])


MODULE = Module(
    name="johnson-johnson", key="JOHNSON JOHNSON", kind=Kind.DSP_EFFECT,
    doc="Switch a seeded rhythm between vowels, a bitcrusher, a ring modulator and a chopper.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.UNTESTED, proof_note="Source draft. See TESTING.md for coverage.",
    menu=MenuEntry(fx2_id=0x0a, donor_desc=0x400d58b8, abbr=b"JJFX", fullname=b"JOHNSON X2", build_tag=False),
    params=tuple(control(i,n) for i,n in enumerate(v["KNOBS"])), mode_slot=8,
    mode_views=(
        ModeView(0, names={2:b"VOIC",3:b"MOVE",4:b"MTH",9:b"RES"}),
        ModeView(1, names={2:b"BITS",3:b"HOLD",4:b"BEND",9:b"TONE"}),
        ModeView(2, names={2:b"HZ",3:b"TUNE",4:b"BEND",9:b"TONE"}),
        ModeView(3, names={2:b"DIV",3:b"WID",4:b"BEND",9:b"TONE"}),
        ModeView(4, names={2:b"PICK",3:b"MOVE",4:b"BEND",9:b"TONE"}),
    ),
    dsp=DspSection(asm="modules/johnson-johnson/engine.asm", priority=10, bus_role=BusRole.NONE,
                   ybase=YBase.NEVER, ptable=v["TABLE"], split_ptable=True),
    linked=(Linked("johnson_johnson","modules/johnson-johnson/clock.s",cpu="5475",dram=True),),
    harness=Harness(layout_char=None, is_server=False),
    gates=(Gate("modules/johnson-johnson/verify.py",remix_arg=False),),
    dear=dict(zip(v["KNOBS"],v["DEAR"])),
)
