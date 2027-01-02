"""Run the checked-in CX OSC mono kernel in isolation. No firmware required."""
import re
import subprocess
from pathlib import Path

import numpy as np
from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, UC_HOOK_CODE
from unicorn.m68k_const import (UC_CPU_M68K_CFV4E, UC_M68K_REG_SR, UC_M68K_REG_A7,
                                UC_M68K_REG_A1, UC_M68K_REG_A3, UC_M68K_REG_D7,
                                UC_M68K_REG_PC)

SOURCE = Path(__file__).resolve().parents[2] / "octatrack/modules/cx-osc/upstream/cxosc/poly.s"
CODE, STATE, AUDIO, STACK = 0x100000, 0x110000, 0x120000, 0x140000


def compile_reference(tmp):
    # Extract by label so the comparison uses the module in this checkout.
    src = SOURCE.read_text()
    offsets = {k: int(v) for k, v in re.findall(r"\.set\s+S_(\w+),\s*(\d+)", src)}
    fields = "PHC PHM INC INCM IEFF GAIN FB LASTM GPREV DPWM DPWC DUTY LASTP ISTEP"
    lines = [".text", ".global sy_mono"] + [f".set S_{k},{offsets[k]}" for k in fields.split()]
    macros = src[src.index(".set    SYP_K,"):src.index(".endm", src.index(".macro  LEAN"))+5]
    lines += [macros, src[src.index("sy_mono:"):src.index("sy_done:")],
              "finished: nop", src[src.index("\nsy_pcw:"):src.index("rts", src.index("\nsy_pcw:"))+3],
              src[src.index("sy_tab:"):src.index("\n\n", src.index("sy_tab:"))], ".balign 4"]
    for k in ("cxparm", "pwmq", "foldq", "mixq", "foldtarget", "dpwrc", "pc"):
        lines.append(f"sy_{k}: .space 44")
    (tmp / "ref.s").write_text("\n".join(lines)+"\n")
    for args in ("as -mcpu=5475 -o ref.o ref.s", f"ld -Ttext={CODE:#x} -e sy_mono -o ref.elf ref.o",
                 "objcopy -O binary ref.elf ref.bin"):
        subprocess.run(("m68k-elf-" + args).split(), cwd=tmp, check=True)
    symbols = subprocess.check_output(["m68k-elf-nm", "ref.elf"], cwd=tmp, text=True)
    return (tmp / "ref.bin").read_bytes(), {
        k: int(v, 16) for v, _, k in (line.split() for line in symbols.splitlines())
    }


def reference(tmp, frames, counts=None):
    """An optional counts list collects executed ColdFire instructions per call."""
    assert frames and frames[0].reset
    code, symbols = compile_reference(tmp)
    u = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
    u.ctl_set_cpu_model(UC_CPU_M68K_CFV4E)
    u.mem_map(CODE, 0x50000)
    u.mem_write(CODE, code)
    u.reg_write(UC_M68K_REG_SR, 0x2000)
    u.reg_write(UC_M68K_REG_A7, STACK)
    u.reg_write(UC_M68K_REG_A3, STATE)
    out = bytearray()
    prev_mod = 0
    if counts is not None:
        def count_instruction(uc, address, size, data):
            counts[-1] += 1
        u.hook_add(UC_HOOK_CODE, count_instruction)

    def put(key, value):
        u.mem_write(symbols[key] + (STATE if key.startswith("S_") else 0),
                    value.to_bytes(4, "big"))

    for f in frames:
        if f.reset:
            u.mem_write(STATE, bytes(160))
            put("S_PHC", phase(f.car))
            put("S_PHM", phase(f.mod))
            put("sy_foldq", f.fold << 10)
        if not f.mod:
            put("S_DUTY", 0)
        elif f.reset or not prev_mod:
            phi = int.from_bytes(u.mem_read(STATE + symbols["S_PHM"], 4), "big")
            put("S_DPWM", (((phi - f.mi) & 0xffffffff) >> 16)**2 >> 16)
        prev_mod = f.mod
        for key, value in (("S_INC", f.ci), ("S_INCM", f.mi), ("S_IEFF", f.index),
                           ("S_GAIN", f.gain), ("S_FB", f.fb * 2064),
                           ("sy_pwmq", f.pwm), ("sy_mixq", f.mix),
                           ("sy_foldtarget", f.fold << 10)):
            put(key, value)
        u.mem_write(symbols["sy_cxparm"], bytes([0, f.sym, f.car, f.mod]))
        u.reg_write(UC_M68K_REG_A1, AUDIO)
        u.reg_write(UC_M68K_REG_D7, 16)
        if counts is not None:
            counts.append(0)
        try:
            u.emu_start(symbols["sy_mono"], symbols["finished"])
        except Exception as exc:
            raise RuntimeError(f"ColdFire PC {u.reg_read(UC_M68K_REG_PC):#x}") from exc
        out.extend(u.mem_read(AUDIO, 128))
    return np.frombuffer(out, dtype=">i4")[::2] >> 8


def phase(morph):
    return morph << 25 if morph <= 64 else (0x80000000 - (morph - 64)*34087042) & 0xffffffff
