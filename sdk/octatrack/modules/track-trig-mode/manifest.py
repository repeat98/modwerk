"""TRACK TRIG MODE -- each audio track keeps its own CHROMATIC / SLOTS /
SLICES trig mode, saved with the project.

Hteah's module (Hteah/ot-mods, MIT), ported from octabam at ad1523f2
(upstream/). Pick CHROMATIC, SLOTS or SLICES (FUNC + UP / DOWN) on a track
and that track keeps it: changing track shows the new track's own mode.
TRACKS, QUICK MUTE and DELAY CONTROL stay global.

The modes are saved in project.work as a comment line in [SETTINGS],
"#TRIG_MODES=dddddddd" (T1..T8; 0 unset, 1 CHROMATIC, 2 SLOTS, 3 SLICES),
which stock skips, and kept over a power cycle in 8 bytes of battery RAM
(0x100f85e8, sdk/machines/octatrack/battery-ram.json).

Three module-local detours (trigmode.s), sites read from the disassembly of
1.40C, guarded by address, length and SHA-256:
  0x40051f18 / 0x40051f88  FUNC + DOWN / UP: the store of the new mode
  0x40083c3a  audio track select (0x40083bf8), after the track is stored
The project file and the load go through the base (runtime.json):
ev_project_write, ev_project_load, ev_project_line, ev_bank_load and
ev_bank_loaded.
"""

from remix.schema import Category, Proof, Gate, Detour, Kind, Linked, Module
from remix.stock_guard import stock_guard

TRIG_MODE_STORE = "dbaffc23c7f69b3558554c84592f6c3f26c24abc23921acb4d938d6c93967c53"   # movel %a0@,0x460d16f0

MODULE = Module(
    name="track-trig-mode",
    key="TRACK TRIG MODE",
    kind=Kind.CF_PATCH,
    doc="Each audio track keeps its own CHROMATIC / SLOTS / SLICES trig mode, saved with the project.",
    category=Category.MACHINES, author="Hteah", author_url="https://github.com/Hteah",
    proof=Proof.UNTESTED,
    proof_note="octabam's gate passed on its native build (PORT) and Hteah's MKI runs; this Modwerk "
               "package is not yet run in ot_emu or on a unit.",
    linked=(
        Linked("tmode", "modules/track-trig-mode/trigmode.s", dram=True),
    ),
    detours=(
        Detour(0x40051F18, stock_guard(0x40051F18, 6, TRIG_MODE_STORE), "tmode", "tm_down",
               "FUNC + DOWN: keep a CHROMATIC / SLOTS / SLICES pick for the track"),
        Detour(0x40051F88, stock_guard(0x40051F88, 6, TRIG_MODE_STORE), "tmode", "tm_up",
               "FUNC + UP: keep a CHROMATIC / SLOTS / SLICES pick for the track"),
        Detour(0x40083C3A, stock_guard(0x40083C3A, 6, "0cf389f0deb1d52a5fcb68e26dfdede0dd4e199c971776a7f4314341665aaaea"),
               "tmode", "tm_trk", "audio track select: show the new track's own mode"),
    ),
    gates=(Gate("modules/track-trig-mode/verify.py", remix_arg=False),),
)
