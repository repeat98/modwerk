"""LFO SIDECHAIN -- another track's trigs start an audio track's LFO.

TRIG on LFO SETUP gains TR1..TR8 after stock's eight modes. The frame's LFO
loop (0x4000cf88) then reads the chosen track's trig flags in place of the
LFO's own and runs stock's ONE: one cycle a hit, restarted by the next. Also
changed: the TRIG label (0x4003bdd8) and the audio page's TRIG count, which
stock's Part check shares (8 -> 16). unit.s has the ground and the stored
values, with those reserved for the audio sources AU1..AU8.

Emulator only so far (TESTING.md).
"""

from remix.schema import Category, Proof, Gate, Detour, Kind, Linked, Module, Poke
from remix.stock_guard import stock_guard

FLAGS = "8e2a04c9a7d140c3a6b95b0eab0af16590a9ba691330b6857423295eaca284a9"   # TRIG load to the flags' load
LABEL = "8d1503d38f264a9b0be0700a53c1e2e61354803cc529f54092a511ae826bca7f"
COUNT = "17eb70034b5b71092521d184c5e7b069d47de657e51aef2be11a00c115036943"   # u32 8

MODULE = Module(
    name="lfo-sidechain",
    key="LFO SIDECHAIN",
    kind=Kind.CF_PATCH,
    doc="LFO TRIG gains TR1 to TR8 on audio tracks: another track's trigs start the LFO, one cycle a hit.",
    category=Category.MACHINES, author="ftmusic", author_url="https://github.com/ftmusic",
    proof=Proof.UNTESTED, proof_note="Emulator only (TESTING.md); not run on an Octatrack.",
    linked=(Linked("lfo_sidechain", "modules/lfo-sidechain/unit.s", dram=True),),
    detours=(
        Detour(0x4000CF88, stock_guard(0x4000cf88, 16, FLAGS), "lfo_sidechain", "lc_fire",
               "audio LFO loop: TR1..TR8 read the chosen track's trig flags and run as ONE", kind="jmp", pad_to=16),
        Detour(0x4003BDD8, stock_guard(0x4003bdd8, 6, LABEL), "lfo_sidechain", "lc_format",
               "TRIG label: 8-15 print TR1..TR8", kind="jmp"),
    ),
    pokes=(
        Poke(0x400D38B4, expect=stock_guard(0x400d38b4, 4, COUNT), write=(16).to_bytes(4, "big"),
             note="audio LFO page TRIG count 8 -> 16, the knob's range and the Part check's"),
    ),
    gates=(Gate("modules/lfo-sidechain/verify.py", remix_arg=False),),
)
