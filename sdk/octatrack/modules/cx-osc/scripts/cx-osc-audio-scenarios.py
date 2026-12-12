#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""CX OSC USB audio scenarios: arm trigs, place CX, PLAY, record MAIN/CUE, gate the wav.

Requires `npm run device -- serve --share …`, a CX OSC trial already on the unit
(or pass --try PACKAGE.mwrm), and `~/.cache/modwerk-octatrack/tools/rec`.

  python3 -B sdk/octatrack/modules/cx-osc/scripts/cx-osc-audio-scenarios.py \\
    --socket /tmp/modwerk-dev.sock --arm-trigs [--try PATH.mwrm]

Scenarios (each writes a wav + a JSON gate row):
  1. silence_before   transport stopped, CX placed, 2 s — near-silent
  2. init_play        init knobs, trigs 1/5/9/13, PLAY 4 s — audible tone
  3. morph_zero_hot   hot PLAYBACK morph-zero, PLAY 4 s — louder / folded
  4. fold_mix         FOLD+MIX up on init setup, PLAY 4 s — continuous
"""
from __future__ import annotations

import argparse
import datetime
import importlib.util
import json
import os
import pathlib
import struct
import subprocess
import sys
import time
import wave

MODULE = pathlib.Path(__file__).resolve().parents[1]
# sdk/octatrack/modules/cx-osc/scripts -> worktree root
ROOT = pathlib.Path(__file__).resolve().parents[4]
SCENARIOS = MODULE / "load-scenarios.json"
REC = pathlib.Path.home() / ".cache/modwerk-octatrack/tools/rec"
PATTERN_STRIDE = 0x8ED8
TRACK_STRIDE = 0x91A
PB_OFF, SETUP_GAP = 0x2A, 0x1B0


def load_qualify(socket: str):
    spec = importlib.util.spec_from_file_location("octatrack_qualify", ROOT / "scripts/octatrack-qualify.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.SOCKET = socket
    timeout = int(os.environ.get("MODWERK_QUALIFY_TIMEOUT", "180"))

    def send(sequence: str) -> str:
        mod.log(">", sequence)
        s = mod.session_socket(mod.SOCKET)
        s.settimeout(timeout)
        s.connect(mod.session_address(mod.SOCKET))
        s.sendall((sequence + "\n").encode())
        reply = s.makefile().read()
        if "error:" in reply:
            raise RuntimeError(sequence + ": " + reply.strip())
        return reply

    mod.send = send
    return mod


def pattern_index(q):
    return q.mem(0x800065BD, 2)[1]


def track_trig_steps(q, track: int) -> list[int]:
    """Steps 1..16 from the track's 2-byte trig mask (bit 0 = step 1)."""
    pat = pattern_index(q)
    base = q.u32(q.BANK) + pat * PATTERN_STRIDE + 0x6 + track * TRACK_STRIDE
    bits = int.from_bytes(q.mem(base, 2), "big")
    return [step + 1 for step in range(16) if bits & (1 << step)]


def arm_trigs(q, tracks: list[int], steps: list[int] | None = None) -> None:
    """Toggle REC edits until each track's mask is exactly `steps` (default 1/5/9/13)."""
    want = list(steps or (1, 5, 9, 13))
    q.send("STOP w300 PATTERN w400")
    for track in tracks:
        t = track + 1
        q.send("T%d w300" % t)
        cur = set(track_trig_steps(q, track))
        q.send("REC w500")
        for step in sorted(cur - set(want)):
            q.send("TRIG%d w120" % step)
        cur = set(track_trig_steps(q, track))
        for step in sorted(set(want) - cur):
            q.send("TRIG%d w120" % step)
        q.send("REC w300")
        got = track_trig_steps(q, track)
        if got != want:
            raise RuntimeError("T%d trigs %s, wanted %s" % (t, got, want))


def part_base(q, part: int) -> int:
    return q.u32(q.BANK) + 0x8ED80 + part * 6322


def playback_offset(q, part: int, track: int) -> int:
    base = part_base(q, part)
    mach = q.mem(base + 0x22 + track, 1)[0]
    return PB_OFF + 6 * mach + 30 * track


def track_params(q, part: int, track: int) -> dict:
    base = part_base(q, part)
    off = playback_offset(q, part, track)
    return {
        "playback": list(q.mem(base + off, 6)),
        "setup": list(q.mem(base + off + SETUP_GAP, 6)),
        "sig": list(q.mem(base + 0x3C + 30 * track, 3)),
        "machine": q.mem(base + 0x22 + track, 1)[0],
    }


def enc_sweep(enc: str, steps: int, sign: str = "+") -> str:
    return " ".join("enc%s%s16 w80" % (enc, sign) for _ in range(max(1, steps)))


def drive_byte(q, enc: str, current: int, target: int) -> None:
    diff = target - current
    if diff == 0:
        return
    sign = "+" if diff > 0 else "-"
    q.send(enc_sweep(enc, (abs(diff) + 15) // 16, sign))


def open_playback(q, track: int) -> None:
    t = track + 1
    q.send("T%d w80 T%d w400" % (t, t))


def open_setup(q, track: int) -> None:
    t = track + 1
    q.send("T%d FUNC+SRC w500" % t)


def apply_preset(q, machines, m, part: int, track: int, preset: dict) -> dict:
    pb = list(preset["playback"])
    sb = list(preset["setup"])
    machines.place(track, m)
    time.sleep(0.4)
    init = track_params(q, part, track)
    open_playback(q, track)
    for enc, target, current in zip("ABCDEF", pb, init["playback"]):
        drive_byte(q, enc, current, target)
    open_setup(q, track)
    init = track_params(q, part, track)
    for enc, target, current in zip("ABCDEF", sb, init["setup"]):
        drive_byte(q, enc, current, target)
    q.send("NO w200")
    return track_params(q, part, track)


def record_wav(seconds: float, out: pathlib.Path) -> pathlib.Path:
    if not REC.is_file():
        raise RuntimeError("missing rec tool at %s" % REC)
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        out.unlink()
    except FileNotFoundError:
        pass
    subprocess.run([str(REC), str(seconds), str(out), "Octatrack"], check=True)
    if not out.is_file() or out.stat().st_size < 44:
        raise RuntimeError("rec wrote nothing: %s" % out)
    return out


def analyse_wav(path: pathlib.Path) -> dict:
    with wave.open(str(path), "rb") as w:
        ch, width, rate, nframes, _, _ = w.getparams()
        raw = w.readframes(nframes)
    if width == 2:
        vals = [s / 32768.0 for s in struct.unpack("<%dh" % (len(raw) // 2), raw)]
    elif width == 4:
        # CoreAudio rec writes 32-bit float or int; peek exponent-ish range via int32 then also float.
        import array

        as_i = array.array("i")
        as_i.frombytes(raw)
        peak_i = max(abs(x) for x in as_i) if as_i else 0
        if peak_i > 8:  # int PCM (silent TCC often ~0..few thousand)
            vals = [x / 2147483648.0 for x in as_i]
        else:
            as_f = array.array("f")
            as_f.frombytes(raw)
            vals = list(as_f)
            if max(abs(x) for x in vals) < 1e-6 and peak_i:
                vals = [x / 2147483648.0 for x in as_i]
    else:
        raise RuntimeError("%s: unsupported sample width %d" % (path, width))
    if not vals:
        return dict(path=str(path), frames=0, peak=0.0, rms=0.0, zeroRunMaxMs=0.0, channels=ch, rate=rate, peakIntApprox=0)
    if ch >= 2:
        left = vals[0::ch]
        right = vals[1::ch]
        mono = [(l + r) * 0.5 for l, r in zip(left, right)]
    else:
        mono = vals
    peak = max(abs(x) for x in mono)
    rms = (sum(x * x for x in mono) / len(mono)) ** 0.5
    thresh = 1e-4

    def longest_run(samples):
        run = best = 0
        for x in samples:
            if abs(x) < thresh:
                run += 1
                best = max(best, run)
            else:
                run = 0
        return best

    best = longest_run(mono)
    # Drop leading/trailing silence (PLAY/rec skew) before judging mid-note dropouts.
    lo, hi = 0, len(mono)
    while lo < hi and abs(mono[lo]) < thresh:
        lo += 1
    while hi > lo and abs(mono[hi - 1]) < thresh:
        hi -= 1
    interior = mono[lo:hi]
    best_mid = longest_run(interior) if interior else 0
    active = sum(1 for x in mono if abs(x) >= thresh)
    return dict(
        path=str(path),
        frames=len(mono),
        channels=ch,
        rate=rate,
        peak=round(peak, 6),
        rms=round(rms, 6),
        zeroRunMaxSamples=best,
        zeroRunMaxMs=round(1000.0 * best / rate, 3),
        zeroRunInteriorMs=round(1000.0 * best_mid / rate, 3) if rate else 0.0,
        activePct=round(100.0 * active / len(mono), 1) if mono else 0.0,
        peakAbsRaw=round(peak, 6),
    )


def gate(name: str, row: dict, expect: str) -> dict:
    ok = True
    reason = []
    interior = row.get("zeroRunInteriorMs", row["zeroRunMaxMs"])
    if expect == "silent":
        if row["peak"] > 0.02 or row["rms"] > 0.005:
            ok = False
            reason.append("expected near-silence, peak=%.4f rms=%.4f" % (row["peak"], row["rms"]))
    elif expect == "audible":
        if row["peak"] < 0.01 or row["rms"] < 0.001:
            ok = False
            reason.append("expected audible CX tone, peak=%.4f rms=%.4f" % (row["peak"], row["rms"]))
        # Pattern gaps + rec skew leave edge silence; judge the sounding region.
        if interior > 120 and row["peak"] >= 0.01:
            ok = False
            reason.append("dropout zero-run %.1f ms" % interior)
    elif expect == "continuous":
        if row["peak"] < 0.005:
            ok = False
            reason.append("expected continuous audio, peak=%.4f" % row["peak"])
        if interior > 80:
            ok = False
            reason.append("dropout zero-run %.1f ms" % interior)
        if row.get("activePct", 100) < 70:
            ok = False
            reason.append("active only %.1f%%" % row["activePct"])
    return dict(scenario=name, expect=expect, ok=ok, reason="; ".join(reason), **row)


def start_rec_async(seconds: float, out: pathlib.Path):
    """Kick off rec slightly before PLAY; returns a wait() callable."""
    try:
        out.unlink()
    except FileNotFoundError:
        pass
    out.parent.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen([str(REC), str(seconds), str(out), "Octatrack"])

    def wait():
        proc.wait(timeout=seconds + 15)
        if proc.returncode:
            raise RuntimeError("rec exited %s" % proc.returncode)
        if not out.is_file() or out.stat().st_size < 44:
            raise RuntimeError("rec wrote nothing: %s" % out)

    return wait


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--socket", default=os.environ.get("MODWERK_DEV_SOCKET", "/tmp/modwerk-dev.sock"))
    ap.add_argument("--out", type=pathlib.Path, default=pathlib.Path("/tmp/cx-osc-audio"))
    ap.add_argument("--try", dest="try_pkg", type=pathlib.Path, default=None)
    ap.add_argument("--arm-trigs", action="store_true")
    ap.add_argument("--track", type=int, default=1)
    ap.add_argument("--mwrm", type=pathlib.Path, default=None, help="package for Machines.place label (default: try pkg or newest modwerk-dev)")
    args = ap.parse_args()
    os.environ["MODWERK_DEV_SOCKET"] = args.socket
    presets = json.loads(SCENARIOS.read_text())["presets"]
    q = load_qualify(args.socket)
    args.out.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    results = []

    q.send("STOP w300")
    if args.try_pkg:
        share = os.environ.get("MODWERK_SHARE_SOCKET", "/tmp/modwerk-share.sock")
        r = subprocess.run(
            ["npm", "run", "-s", "device", "--", "--socket", share, "try", str(args.try_pkg), "--seconds", "900"],
            cwd=ROOT,
            check=False,
        )
        if r.returncode:
            print("warn: try exit %s (trial may already be active)" % r.returncode, file=sys.stderr)
        time.sleep(1.5)

    pkg_path = args.mwrm or args.try_pkg
    if not pkg_path or not pkg_path.is_file():
        candidates = sorted(
            pathlib.Path(os.environ.get("TMPDIR", "/tmp")).glob("modwerk-dev/cx-osc.mwrm"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        pkg_path = candidates[0] if candidates else None
    if not pkg_path or not pkg_path.is_file():
        raise SystemExit("Pass --mwrm / --try cx-osc.mwrm (npm run module:dev -- cx-osc --build-only)")

    pkgs = [q.package(str(pkg_path))]
    if not pkgs[0].get("machine"):
        raise SystemExit("Not a machine package: %s" % pkg_path)
    machines = q.Machines(pkgs)
    m = pkgs[0]["machine"]
    part = q.mem(q.PART, 1)[0]
    track = args.track - 1

    if args.arm_trigs:
        arm_trigs(q, [track])
    steps = track_trig_steps(q, track)
    if not steps:
        raise SystemExit("no trigs on T%d after arm — abort" % args.track)
    print(json.dumps({"trigs": {args.track: steps}, "package": pkgs[0]["sha256"][:16], "machine": m.get("label")}))

    # Place CX once so silence_before is on the machine page.
    machines.place(track, m)
    time.sleep(0.4)

    plan = [
        ("silence_before", "silent", None, 2.0, False),
        ("init_play", "audible", "init", 4.0, True),
        ("morph_zero_hot", "audible", "morph_zero_hot_playback", 4.0, True),
        ("fold_mix", "continuous", None, 4.0, True),
    ]

    for name, expect, preset_key, seconds, play in plan:
        if name == "fold_mix":
            preset = {
                "playback": [64, 64, 80, 64, 100, 127],
                "setup": list(presets["init"]["setup"]),
            }
            apply_preset(q, machines, m, part, track, preset)
        elif preset_key:
            apply_preset(q, machines, m, part, track, presets[preset_key])
        wav = args.out / ("%s-%s.wav" % (stamp, name))
        q.send("STOP w200")
        if play:
            wait = start_rec_async(seconds + 0.6, wav)
            time.sleep(0.15)
            q.send("PLAY w%d STOP" % int(seconds * 1000))
            wait()
        else:
            record_wav(seconds, wav)
        row = analyse_wav(wav)
        results.append(gate(name, row, expect))
        print(json.dumps(results[-1]))

    summary = dict(
        stamp=stamp,
        socket=args.socket,
        track=args.track,
        package=pkgs[0]["sha256"],
        trigs=steps,
        results=results,
        passed=all(r["ok"] for r in results),
    )
    out_json = args.out / ("%s-summary.json" % stamp)
    out_json.write_text(json.dumps(summary, indent=2) + "\n")
    print("summary", out_json, "passed" if summary["passed"] else "FAILED")
    return 0 if summary["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
