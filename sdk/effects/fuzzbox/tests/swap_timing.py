"""The block at which a MODE change swaps the constants, C port at 44.1 kHz / 16 against reference.py."""
import ctypes, random, sys
sys.path.insert(0, sys.argv[1])
import reference as R, fzlib
Q = 1 << 23; FR = 16
lib = ctypes.CDLL(sys.argv[2])
sig = fzlib.signals(FR * 4000, 44100.0)
diffs = []
for sname in ("noise", "quiet110", "sweep"):
    l, r = sig[sname]
    li = [max(-Q, min(Q - 1, round(v * Q))) for v in l]; ri = [max(-Q, min(Q - 1, round(v * Q))) for v in r]
    rnd = random.Random(3)
    m = R.Model(); lib.fz_reset()
    row = [64, 64, 64, 127, 0, 0, 0, 0, 0, 0, 0, 0]
    pending = None
    rswap = cswap = None
    for b in range(4000):
        if b % 60 == 10:
            row[6] = ((row[6] // 32 + 1 + rnd.randrange(3)) % 4) * 32
            row[2] = rnd.randrange(20, 128); row[0] = rnd.randrange(128)
            pending = b; rswap = cswap = None
        p = R.pblock((row[0], row[1], row[2], row[3], 0, 0, row[6] // 32, 0, row[8]))
        m.call(list(zip(li[b * FR:(b + 1) * FR], ri[b * FR:(b + 1) * FR])), p)
        bus = (ctypes.c_float * (2 * FR))(*([v / Q for v in li[b * FR:(b + 1) * FR]] + [v / Q for v in ri[b * FR:(b + 1) * FR]]))
        cm = lib.fz_step(bus, (ctypes.c_ubyte * 12)(*row))
        if pending is not None:
            if rswap is None and m.x[0x2f] == (row[6] // 32) << 16: rswap = b
            if cswap is None and cm == row[6] // 32: cswap = b
            if rswap is not None and cswap is not None:
                diffs.append(cswap - rswap); pending = None
from collections import Counter
print("C swap block minus reference swap block:", sorted(Counter(diffs).items()), "changes", len(diffs))
