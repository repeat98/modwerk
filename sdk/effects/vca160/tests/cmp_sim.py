#!/usr/bin/env python3
"""Compares selsim's printout with the host build's, word by word, a case at a time (the words of a case's first
four blocks, then a hash of a block's 64 output words and the detector state a block, as sim_vectors.c prints them).
usage: cmp_sim.py host_out.txt sim_out.txt

Every hex word must be equal, except that two NaNs (any payload) count as equal and are counted apart: the SHARC
and the host's SSE make different NaN payloads, and a NaN input sample must come out as some NaN on both;
and a subnormal on the host against 0 on the SHARC, which has none (counted apart too). sim_vectors.c hashes
both kinds the same way on both sides."""
import re
import sys


def parse(path):
    cases, cur, tail = [], None, {}
    for ln in open(path, errors="replace"):
        ln = ln.rstrip("\n")
        if ln.startswith("case "):
            cur = {"name": ln, "words": [], "state": None}
            cases.append(cur)
        elif ln.startswith("state ") and cur is not None:
            cur["state"] = ln.split()[1:]
        elif ln.startswith("hash ") or ln.startswith("sizeof "):
            k, v = ln.split()
            tail[k] = v
        elif ln.startswith("h ") and cur is not None:
            cur["words"] += [int(t, 16) for t in ln.split()[1:]]
        elif cur is not None and re.fullmatch(r"([0-9a-f]{8} ?)+", ln.strip() or "x"):
            cur["words"] += [int(t, 16) for t in ln.split()]
    return cases, tail


def sub(w):
    return (w >> 23) & 0xFF == 0 and w & 0x7FFFFF != 0


def nan(w):
    return (w >> 23) & 0xFF == 0xFF and w & 0x7FFFFF != 0


host, ht = parse(sys.argv[1])
sim, stl = parse(sys.argv[2])
ok = len(host) == len(sim) and len(host) > 0
tw = td = tn = ts = 0
for h, s in zip(host, sim):
    n = min(len(h["words"]), len(s["words"]))
    diff = nans = subs = 0
    for a, b in zip(h["words"], s["words"]):
        if a == b:
            continue
        if nan(a) and nan(b):
            nans += 1
        elif sub(a) and b & 0x7FFFFFFF == 0:
            subs += 1
        else:
            diff += 1
    same_len = len(h["words"]) == len(s["words"])
    st_ok = h["state"] == s["state"]
    good = same_len and diff == 0 and st_ok
    ok &= good
    tw += n; td += diff; tn += nans; ts += subs
    print(f"  [{'ok' if good else 'FAIL'}] {h['name'][:84]:84} words {n:6} differ {diff} nan-vs-nan {nans} host-subnormal-vs-0 {subs} state {'same' if st_ok else 'DIFFERS'}")
print(f"cases {len(sim)} of {len(host)}; words {tw}; differing {td}; NaN payload only {tn}; host subnormal against the SHARC's 0 {ts}")
print(f"host sizeof {ht.get('sizeof')} selsim sizeof {stl.get('sizeof')}; hash host {ht.get('hash')} selsim {stl.get('hash')}")
print("BIT-EXACT" if ok else "MISMATCH")
sys.exit(0 if ok else 1)
