"""SLICE MEM -- a trig placed in GRID RECORDING gets the last slice you played as its STRT lock.

No stock site is patched. The Modwerk base delivers every key and every UI
tick to the installed modules (runtime.json: module_key, module_tick), raised
from elekloader core's ev_key and ev_tick, the events the elekloader original
subscribed. module_key sees a trig key before stock acts on it: in SLICES
trig mode the unit remembers the slice played on the panel's track; in GRID
RECORDING it snapshots the track's trigs. When every trig key is up again,
module_tick gives each new trig without a STRT lock the remembered slice's
STRT (stock's own encoding, slice * 2), written as stock's lock writer writes
a lock: the bank blob, its battery-backed copy, the bank's and the project's
edited marks, then stock's after-edit routine 0x40027e00. A STRT turned while
the trig is held is already a lock, so it wins. The key is never taken.

Ported from the author's elekloader mod (SLICEMEM1, hardware-tested on an
MKII on 7 November 2026; the same code ships in OBBIIE-OS 1.0 and as
obbiie-slicemem 1.1). The Modwerk package itself is untested on a unit.
The host gate runs slice_mem.c against a model of the memory it reads.
"""

from remix.schema import Category, Gate, Kind, Module, Proof

MODULE = Module(
    name="slice-mem",
    key="SLICE MEM",
    kind=Kind.CF_PATCH,
    category=Category.MACHINES,
    author="obbiie",
    author_url="https://github.com/obbiie",
    proof=Proof.HARDWARE,
    proof_note="MKII, OS 1.40C, package 5c2fe7bc: test procedure stage 1 on twin a726d533 (base 0.8.6) and the owner's OFF / ON checks on published base ddb56b72, 2026-12-09.",
    doc="A trig placed in GRID RECORDING takes the last slice played in SLICES mode as its STRT lock.",
    gates=(Gate("modules/slice-mem/verify.py", remix_arg=False),),
)
