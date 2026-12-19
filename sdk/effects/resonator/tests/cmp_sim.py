#!/usr/bin/env python3
"""Compares selsim's printed outputs with the host gcc build's. A NaN output counts as equal to a NaN (the payloads differ: the SHARC's is all ones).
usage: cmp_sim.py host_out.json sim_out.txt"""
import json
import struct
import sys


def fl(w):
    return struct.unpack("<f", struct.pack("<I", w))[0]


host = json.load(open(sys.argv[1]))
lines = open(sys.argv[2], errors="replace").read().split("\n")
cases, cur = [], None
for ln in lines:
    ln = ln.strip()
    if ln.startswith("case "):
        cur = []
        cases.append(cur)
    elif cur is not None and ln and not ln.startswith("end") and not ln.startswith("got"):
        try:
            cur += [int(t, 16) for t in ln.split()]
        except ValueError:
            pass
ok = True
total = total_diff = 0
for h, s in zip(host, cases):
    hw = h["out"]
    n = min(len(hw), len(s))
    nan = lambda w: (w & 0x7f800000) == 0x7f800000 and (w & 0x7fffff) != 0
    both_nan = sum(1 for i in range(n) if hw[i] != s[i] and nan(hw[i]) and nan(s[i]))
    diff = [i for i in range(n) if hw[i] != s[i] and not (nan(hw[i]) and nan(s[i]))]
    maxabs = max((abs(fl(hw[i]) - fl(s[i])) for i in diff), default=0.0)
    maxulp = max((abs(hw[i] - s[i]) for i in diff), default=0)
    print(f"{h['name']:48} words {n:6} (host {len(hw)}) differ {len(diff):5} max|diff| {maxabs:.3e} max bit-pattern diff {maxulp}" + (f" (NaN on both: {both_nan})" if both_nan else ""))
    total += n
    total_diff += len(diff)
    ok &= len(hw) == len(s)
ok &= len(cases) == len(host)
print(f"cases {len(cases)} of {len(host)}; words {total}; differing {total_diff}; complete {ok}")
print("selsim == host: " + ("IDENTICAL" if ok and total_diff == 0 else "DIFFERENT"))
sys.exit(0 if ok and total_diff == 0 else 1)
