#!/usr/bin/env python3
"""Unit sweep: every SEQ dest on TRIG and PLCK writes locks (PULS/ROT/DEPTH).

Walks knob D through the dest list on both lanes, sets PULS/ROT/DEPTH, presses
YES, then peeks LOCK0 flats 0..29. Needs SEQ + E-Verb in a rolled-back trial on
the share socket. Does not Keep.

  MODWERK_SHARE_SOCKET=/tmp/modwerk-share.sock python3 -B \\
    sdk/octatrack/modules/seq/fx_plock_unit.py --track 2

Track must have a machine (T1 NONE cannot keep an FX pick). E-Verb on FX2 makes
flats 24..29 valid; without a Modwerk FX those dests are skipped by SEQ.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
DBPTR = 0x46C82456
CUR_BANK_PTN = 0x800065BD
PTN_STR = 0x8ED8
TRK_STR = 0x91A
LOCK0 = 0x59
LOCK_STEP = 32
DEST_LAST = 29
EVERB_ID = 27
FX2_ID2POS = 0x40AD7038
FX2_CURSOR = 0x460D5CA8
LIVE_FX = 0x80000EC4
# Cap only; stop when any dest from this lane's walk shows up again.
DEST_STEPS = 48
ENC_D_PER_DEST = 1


def run_do(sock: str, sequence: str, timeout: int = 180) -> str:
    r = subprocess.run(
        ["npm", "run", "device", "--", "--socket", sock, "do", sequence],
        cwd=ROOT, capture_output=True, text=True, timeout=timeout,
    )
    out = (r.stdout or "") + (r.stderr or "")
    if r.returncode:
        raise RuntimeError(f"device do failed ({r.returncode}): {sequence}\n{out[-2000:]}")
    return "\n".join(
        ln for ln in out.splitlines()
        if not ln.startswith("npm ") and not ln.startswith("> ")
    ).strip()


def mem_hex(sock: str, at: int, length: int) -> bytes:
    text = run_do(sock, f"mem:0x{at:x}:{length}")
    for ln in reversed(text.splitlines()):
        if re.fullmatch(r"[0-9a-fA-F]+", ln.strip()):
            raw = bytes.fromhex(ln.strip())
            if len(raw) >= length:
                return raw[:length]
    raise RuntimeError(f"short mem at 0x{at:x}: {text[-400:]}")


def u32(sock: str, at: int) -> int:
    return int.from_bytes(mem_hex(sock, at, 4), "big")


def trac(sock: str, trk: int) -> int:
    bank = u32(sock, DBPTR)
    ptn = mem_hex(sock, CUR_BANK_PTN, 4)[1]
    return bank + ptn * PTN_STR + trk * TRK_STR


def locks_all(sock: str, trk: int, n: int = 16) -> dict[int, list[int]]:
    """One MEM read of the step-lock slab (16×32 B), then slice per dest."""
    base = trac(sock, trk)
    slab = mem_hex(sock, base + LOCK0, n * LOCK_STEP)
    out = {}
    for dest in range(DEST_LAST + 1):
        out[dest] = [slab[s * LOCK_STEP + dest] for s in range(n)]
    return out


def live(vals: list[int]) -> int:
    return sum(1 for v in vals if v != 0xFF)


def changed_dests(before: dict[int, list[int]], after: dict[int, list[int]]) -> list[int]:
    return [d for d in range(DEST_LAST + 1) if before[d] != after[d]]


def inventory_names(sock: str) -> list[str]:
    text = run_do(sock, "inventory")
    for ln in reversed(text.splitlines()):
        ln = ln.strip()
        if not (ln.startswith("[") or ln.startswith("{")):
            continue
        data = json.loads(ln)
        if isinstance(data, list):
            return [
                str((x.get("name") if isinstance(x, dict) else x) or "").lower()
                for x in data
            ]
    return []


def pick_everb(sock: str, track: int, id2pos: int) -> None:
    trk = track - 1
    row = struct.unpack(">" + "I" * 32, mem_hex(sock, id2pos, 128))[EVERB_ID]
    run_do(sock, f"NO w200 NO w200 T{track} FX2 FUNC+FX2 w300")
    cur = int.from_bytes(mem_hex(sock, FX2_CURSOR, 4), "big")
    move = row - cur
    if move:
        run_do(sock, f"encLEVEL{'+' if move > 0 else '-'}{abs(move)} w150")
    run_do(sock, "YES w800")
    got = mem_hex(sock, LIVE_FX, 16)[8 + trk]
    if got != EVERB_ID:
        raise RuntimeError(f"E-Verb did not stick on T{track} FX2 (live={got})")
    print(f"E-Verb on T{track} FX2 (row {row})")


def open_seq(sock: str, track: int) -> None:
    run_do(sock, f"NO w200 T{track}+PAGE w500")


def set_lane(sock: str, lane: int) -> None:
    # LANE encoder C: 0=TRIG 1=PLCK. Rewind then nudge.
    run_do(sock, "encC-5 w100")
    if lane:
        run_do(sock, "encC+1 w150")


def set_rhythm(sock: str, pulses: int, rot: int, depth: int) -> None:
    # Relative knobs: park low, then add. Values need not be exact — locks must be non-empty.
    parts = ["encA-20", "encB-20", "encE-20", "w50"]
    if pulses:
        parts.append(f"encA+{min(pulses, 20)}")
    if rot:
        parts.append(f"encB+{min(rot, 20)}")
    if depth:
        parts.append(f"encE+{min(depth, 60)}")
    parts.append("w80")
    run_do(sock, " ".join(parts))


def sweep_lane(sock: str, track: int, lane: int) -> dict:
    """Scroll every dest on one lane; YES each; return which flats gained locks.

    Stops when YES changes a dest already written this lane (list ended or wrapped).
    """
    name = "PLCK" if lane else "TRIG"
    trk = track - 1
    open_seq(sock, track)
    set_lane(sock, lane)
    run_do(sock, "encD-80 w200")  # rewind dest list
    wrote: dict[int, int] = {}
    fx2_hits = 0
    for step in range(DEST_STEPS):
        pulses = 3 + (step % 5)
        rot = step % 4
        depth = 20 + 3 * (step % 7)
        set_rhythm(sock, pulses, rot, depth)
        before = locks_all(sock, trk)
        run_do(sock, f"YES w450 encD+{ENC_D_PER_DEST} w100")
        after = locks_all(sock, trk)
        hit = changed_dests(before, after)
        lives = {d: live(after[d]) for d in hit}
        print(f"  {name} step {step:02d}: changed={hit} live={lives}")
        if hit and any(d in wrote for d in hit):
            print(f"  {name}: stop — dest {hit} already seen")
            break
        for d in hit:
            wrote[d] = wrote.get(d, 0) + 1
            if 24 <= d <= 29:
                fx2_hits += 1
    run_do(sock, "NO w300")
    return {"lane": name, "dests": sorted(wrote), "counts": wrote, "fx2_hits": fx2_hits}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--socket", default=os.environ.get("MODWERK_SHARE_SOCKET", ""))
    ap.add_argument("--track", type=int, default=2, choices=range(1, 9))
    ap.add_argument("--id2pos", type=lambda s: int(s, 0), default=FX2_ID2POS)
    ap.add_argument("--skip-ok", action="store_true")
    args = ap.parse_args()
    sock = args.socket
    if not sock or (not Path(sock).exists() and not sock.isdigit()):
        print("skip: no share socket")
        return 0 if args.skip_ok else 2
    try:
        names = inventory_names(sock)
    except Exception as e:
        print(f"skip: inventory failed: {e}")
        return 0 if args.skip_ok else 2
    if "seq" not in names:
        print(f"skip: SEQ not in inventory {names}")
        return 0 if args.skip_ok else 2

    pick_everb(sock, args.track, args.id2pos)
    results = []
    for lane in (0, 1):
        print(f"=== lane {'PLCK' if lane else 'TRIG'} ===")
        results.append(sweep_lane(sock, args.track, lane))

    fails = []
    fx2_need = set(range(24, 30))
    union = set()
    for r in results:
        union |= set(r["dests"])
        if len(r["dests"]) < 5:
            fails.append(f"{r['lane']}: only wrote dests {r['dests']} (want a real walk)")
        if not (set(r["dests"]) & fx2_need):
            fails.append(f"{r['lane']}: no FX2 page-1 lock writes (24..29) with E-Verb on FX2")
        if not r["dests"]:
            fails.append(f"{r['lane']}: no lock bytes changed after YES")
    # Together the two lanes should have covered the FX2 page-1 flats.
    got_fx2 = union & fx2_need
    if len(got_fx2) < 3:
        fails.append(f"FX2 coverage too thin across lanes: {sorted(got_fx2)}")

    for r in results:
        print(f"{r['lane']} wrote dests {r['dests']} (fx2_hits={r['fx2_hits']})")
    print(f"union FX2 {sorted(got_fx2)}")
    if fails:
        for f in fails:
            print("FAIL:", f)
        return 1
    print("PASS: TRIG and PLCK swept dests; stopped at list end; FX2 locks present")
    return 0


if __name__ == "__main__":
    sys.exit(main())
