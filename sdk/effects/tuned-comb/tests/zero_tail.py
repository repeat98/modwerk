#!/usr/bin/env python3
"""From sim_vectors' output: in case C (NB blocks), the block from which every block's 64 output words are zero.
usage: zero_tail.py sim_out.clean.txt C NB"""
import sys

path, case, nb = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
z = 2166136261
for _ in range(64):
    z = (z * 16777619) & 0xFFFFFFFF          # FNV-1a over 64 zero words
z = "%08x" % z
toks, cur = [], None
for ln in open(path):
    ln = ln.strip()
    if ln.startswith("case "):
        cur = int(ln.split()[1])
        continue
    if ln.startswith("end"):
        cur = None
    if cur == case:
        toks += ln.split()
hashes = []
i = 0
for b in range(nb):
    hashes.append(toks[i])
    i += 1
    if b == 0 or b == nb - 1:
        i += 64
last_nonzero = max((b for b, h in enumerate(hashes) if h != z), default=-1)
print("case %d in this output: blocks %d..%d all zero (%d of %d blocks; zero-block hash %s); the burst ends at "
      "block 10, so exact silence %.1f ms after it" % (case, last_nonzero + 1, nb - 1, nb - 1 - last_nonzero, nb, z,
                                                     (last_nonzero + 1 - 10) * 32 / 48.0))
