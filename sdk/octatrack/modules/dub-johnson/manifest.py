"""A seeded, track-synchronous send into one half-rate tape loop on FX2."""
from pathlib import Path
from runpy import run_path
from remix.schema import (Category, Claims, Proof, BusRole, DspSection, Formatter, Gate,
                          Harness, Kind, Linked, MenuEntry, Module, Param, YBase)

v=run_path(str(Path(__file__).with_name("voice.py")))
def control(i,name):
    labels=v["LABELS"].get(i)
    fmt={2:Formatter.STEPPED,4:Formatter.BIPOLAR,6:Formatter.STEPPED,11:Formatter.WIDE_STEPPED}.get(i,Formatter.PLAIN)
    return Param(name.encode(), v["DEFAULTS"][i], len(labels) if labels else 128,
                 active=True, formatter=fmt, labels=labels, doc=v["DOCS"][i])

MODULE=Module(
    name="dub-johnson", key="DUB JOHNSON", kind=Kind.DSP_EFFECT,
    doc="Scatter filtered throws from the track into a tempo-synced tape echo on FX2.",
    category=Category.TRACK, author="repeat98", author_url="https://github.com/repeat98",
    proof=Proof.RENDER, proof_note="Synthetic DSP and sequencer tests in verify.py. See TESTING.md for hardware.",
    menu=MenuEntry(fx2_id=0x0a, donor_desc=0x400d58b8, abbr=b"DUBJ", fullname=b"DUB JOHNSON",build_tag=False),
    params=tuple(control(i,n) for i,n in enumerate(v["KNOBS"])), mode_slot=6,
    dsp=DspSection(asm="modules/dub-johnson/engine.asm",priority=10,bus_role=BusRole.NONE,
                   ybase=YBase.NEVER,ptable=v["TABLE"],split_ptable=True),
    linked=(Linked("dub_johnson","modules/dub-johnson/clock.s",cpu="5475",dram=True),),
    claims=Claims(stock_instance_buffer=True, buffer_words=15870),
    harness=Harness(layout_char=None,is_server=False),
    gates=(Gate("modules/dub-johnson/verify.py",remix_arg=False),),
    dear=dict(zip(v["KNOBS"],v["DEAR"])),
)
