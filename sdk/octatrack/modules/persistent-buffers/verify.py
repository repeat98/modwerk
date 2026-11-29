#!/usr/bin/env python3
"""PERSISTENT BUFFERS: link symbols + optional ot_emu port checks.

  1. Builds an image with PERSISTENT BUFFERS alone (stock FX2, fallback NONE).
  2. Resolves pbf_st_* symbols.
  3. When OT_EMU is present: save-smoke on empty buffers; staged REC1.wav load.

    python3 modules/persistent-buffers/verify.py
"""
from __future__ import annotations

import importlib
import json
import os
import pathlib
import shutil
import struct
import subprocess
import sys
import wave

ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT.parents[1]
EMU = pathlib.Path(os.environ.get("OT_EMU", ROOT / "out/emu/ot_emu"))
IMAGE = pathlib.Path(os.environ.get("PBUF_IMAGE", ROOT / "out/raw/section_3_MAIN_OS.bin"))
MENUS = APP / "src/engine/assets/chooser-metadata.json"
STAGE = ROOT / "tools/emu/ot_emu/stage_card.py"
PY = ROOT / ".venv/bin/python3"
if not PY.is_file():
    PY = pathlib.Path(sys.executable)

NEED = (
    "pbf_st_pstore_pre",
    "pbf_st_loadall_post",
    "pbf_st_loadmask_post",
    "pbf_st_preload_post",
    "pbf_st_answer",
)
SETTINGS1 = 0x100B14F0 + 128 * 0x448
CTL1 = 0x46C922C4 + 128 * 44
WAV_FRAMES = 256


def check(msg, ok):
    print(f"  [{'PASS' if ok else 'FAIL'}] verify_persistent_buffers: {msg}")
    return bool(ok)


def build_image(work: pathlib.Path) -> pathlib.Path:
    os.environ.update(
        REMIX="persistent-buffers-verify",
        XBUS="1",
        SPEC="1",
        DEV="0",
        NOROUNDTRIP="0",
        OCTABAM_STATIC_STOCK="1",
        OCTABAM_NO_CACHE="1",
        BUILD="79",
        OCTAMOD_CORE_LOGGER_PAGES="0",
    )
    sys.path[:0] = [str(ROOT / "tools/build"), str(ROOT / "tools")]
    import toolpath  # noqa: F401
    import dsp_modmap

    dsp_modmap.IMG = IMAGE
    from remix import registry
    from remix.schema import Remix

    known = registry.modules()
    menus = json.loads(MENUS.read_text())
    unknown = [k for k in ("PERSISTENT BUFFERS",) if k not in known]
    if unknown:
        sys.exit(f"verify_persistent_buffers: not registered: {', '.join(unknown)}")
    mods = tuple(k for k in menus["stockFx2"] if k in known and known[k].is_stock) + ("PERSISTENT BUFFERS",)
    remix = registry.with_platform(
        Remix(
            name="persistent-buffers-verify",
            doc="PERSISTENT BUFFERS gate; never flashed.",
            modules=mods,
            fx1=tuple(menus["stockFx1"]),
            hidden=(),
            fallback="NONE",
        ),
        known,
    )
    registry.remix = lambda _: remix
    work.mkdir(parents=True, exist_ok=True)
    for name in ("modules", "platform", "dsp", "vendor"):
        link = work / name
        if not link.exists():
            os.symlink(ROOT / name, link, target_is_directory=True)
    (work / "out").mkdir(exist_ok=True)
    os.chdir(work)
    build = importlib.import_module("build_bus")
    build.IMG = IMAGE
    build.OUT = work / "out/mainos_bus.bin"
    importlib.import_module("ab_image").OUT = work / "out/analog-bassdrum"
    build.main()
    return work / "out/mainos_bus.bin"


def symbols(elf: pathlib.Path) -> dict[str, int]:
    nm = subprocess.run(
        ["m68k-elf-nm", str(elf)],
        capture_output=True,
        text=True,
        cwd=ROOT,
    )
    return {
        f[2]: int(f[0], 16)
        for f in (l.split() for l in nm.stdout.splitlines())
        if len(f) == 3
    }


def tiny_wav(path: pathlib.Path, frames: int = WAV_FRAMES):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(44100)
        buf = bytearray()
        for i in range(frames):
            v = (i * 17) & 0x7FFF
            buf += struct.pack("<hh", v, v)
        w.writeframes(bytes(buf))


def find_rec(files: dict, n: int = 1) -> bytes | None:
    needle = f"rec{n}.wav"
    for k, v in files.items():
        if k.lower().endswith("/" + needle) or k.lower().endswith(needle):
            return v
    return None


def boot(cmd: list, log: pathlib.Path, timeout: int = 180) -> int:
    with open(log, "w") as f:
        f.write(" ".join(map(str, cmd)) + "\n")
        f.flush()
        try:
            r = subprocess.run(
                list(map(str, cmd)),
                cwd=ROOT,
                stdout=f,
                stderr=subprocess.STDOUT,
                timeout=timeout,
            )
        except subprocess.TimeoutExpired:
            f.write("\n[verify_persistent_buffers] TIMEOUT\n")
            return 99
    return r.returncode


def port_tests(image: pathlib.Path, out: pathlib.Path, pbf: int) -> int:
    sys.path.insert(0, str(ROOT / "tools/emu"))
    import emu_card  # noqa: E402

    fails = 0
    project = out / "project"
    project.mkdir()
    (project / "project.work").write_text("[STATES]\nBANK=0\n\n")
    card = out / "card.img"
    staged = subprocess.run(
        [
            str(PY),
            str(STAGE),
            str(project),
            "OCTABAM",
            "RECBUF",
            "--tree",
            str(out / "tree"),
            "--out",
            str(card),
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    if staged.returncode:
        print(staged.stdout[-600:], staged.stderr[-600:])
        return int(not check("stage empty card", False))

    rc = boot(
        [
            EMU,
            "--image",
            image,
            "--card",
            card,
            "--set",
            "OCTABAM",
            "--project",
            "RECBUF",
            "--mount",
            "--load-ms",
            "90000",
            "--mkii",
            "--call",
            f"{pbf:#x}",
            "--card-out",
            out / "smoke.img",
        ],
        out / "smoke.txt",
    )
    log = (out / "smoke.txt").read_text(errors="replace")
    fails += not check(f"save-smoke run exited {rc}", rc == 0)
    fails += not check(
        "save-smoke: call pbf_st_pstore_pre returned",
        f"call       : {pbf:#x}(0 args) returned" in log,
    )
    if rc == 0:
        files = emu_card.extract_image((out / "smoke.img").read_bytes())
        fails += not check(
            "save-smoke: empty buffers wrote no REC*.wav",
            all(find_rec(files, n) is None for n in range(1, 9)),
        )

    wav = out / "REC1.wav"
    tiny_wav(wav)
    load_card = out / "load_card.img"
    staged = subprocess.run(
        [
            str(PY),
            str(STAGE),
            str(project),
            "OCTABAM",
            "RECBUF",
            "--tree",
            str(out / "load_tree"),
            "--out",
            str(load_card),
            "--audio",
            f"{wav}:RECBUF/BUFFERS/REC1.wav",
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    if staged.returncode:
        print(staged.stdout[-600:], staged.stderr[-600:])
        return fails + int(not check("stage card with REC1.wav", False))

    dump = (
        f"{SETTINGS1:#x},280={out / 'slot128.bin'};"
        f"{CTL1:#x},44={out / 'ctl128.bin'}"
    )
    rc = boot(
        [
            EMU,
            "--image",
            image,
            "--card",
            load_card,
            "--set",
            "OCTABAM",
            "--project",
            "RECBUF",
            "--mount",
            "--load-ms",
            "90000",
            "--mkii",
            "--mem-dump",
            dump,
        ],
        out / "load.txt",
    )
    fails += not check(f"load run exited {rc}", rc == 0)
    if rc:
        print((out / "load.txt").read_text(errors="replace")[-2000:])
        return fails

    slot = (out / "slot128.bin").read_bytes() if (out / "slot128.bin").is_file() else b""
    path = slot.split(b"\x00", 1)[0] if slot else b""
    fails += not check(
        f"slot 128 PATH after load is BUFFERS/REC1.wav ({path!r})",
        path == b"BUFFERS/REC1.wav",
    )
    ctl = (out / "ctl128.bin").read_bytes() if (out / "ctl128.bin").is_file() else b""
    if len(ctl) >= 24:
        length = struct.unpack_from(">I", ctl, 16)[0]
        name = ctl[24:32].split(b"\x00", 1)[0]
        fails += not check(
            f"slot 128 ctl length after load is {length} (want {WAV_FRAMES})",
            length == WAV_FRAMES,
        )
        fails += not check(f"slot 128 ctl name starts REC1 ({name!r})", name.startswith(b"REC1"))
    else:
        fails += not check("slot 128 control dump is 44 B", False)
    return fails


def main() -> int:
    if not IMAGE.is_file():
        print("  [FAIL] verify_persistent_buffers: missing stock OS", IMAGE)
        return 1
    if not MENUS.is_file():
        print("  [FAIL] verify_persistent_buffers: missing", MENUS)
        return 1

    work = ROOT / "out/persistent_buffers_verify_build"
    if work.exists():
        shutil.rmtree(work)
    subprocess.run(["rm", "-rf", str(work)], check=False)
    image = build_image(work)
    elf = work / "out/platform/runtime/runtime.elf"
    if not elf.is_file():
        print("  [FAIL] verify_persistent_buffers: no runtime.elf after build")
        return 1
    syms = symbols(elf)
    missing = [s for s in NEED if s not in syms]
    if missing:
        print(f"  [FAIL] verify_persistent_buffers: missing symbols {missing}")
        return 1
    print(
        "  [PASS] verify_persistent_buffers: links "
        + ", ".join(f"{s}=0x{syms[s]:x}" for s in NEED)
    )

    if not EMU.is_file():
        print("  [SKIP] verify_persistent_buffers: port tests (set OT_EMU or make emu-cf in sdk/octabam)")
        return 0

    out = ROOT / "out/persistent_buffers_verify"
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    ours = out / "ours.bin"
    ours.write_bytes(image.read_bytes())
    fails = port_tests(ours, out, syms["pbf_st_pstore_pre"])
    if fails:
        print(f"  [FAIL] verify_persistent_buffers: {fails} port check(s) failed")
        return 1
    print("  [PASS] verify_persistent_buffers: port (save-smoke + staged load)")
    return 0


if __name__ == "__main__":
    sys.exit(main())