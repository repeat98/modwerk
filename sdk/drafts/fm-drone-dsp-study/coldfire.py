#!/usr/bin/env python3
"""Instrucciones ColdFire por bloque de 16 muestras: el motor entero (fd_render_out) contra el productor del
paquete (fd_packet). Unicorn con el nucleo CFV4E. Son instrucciones ejecutadas, no ciclos ni puntos de CPU.
No cuenta la cabecera, la copia ni el fundido de entrada de la maquina, iguales en los dos casos."""
import struct
import subprocess
import tempfile
from pathlib import Path

from unicorn import UC_ARCH_M68K, UC_HOOK_CODE, UC_MODE_BIG_ENDIAN, Uc
from unicorn import m68k_const as m

HERE = Path(__file__).resolve().parent
FLAGS = ("-mcpu=54455 -msoft-float -O2 -fno-builtin -fomit-frame-pointer -fno-pic -fno-pie -fno-stack-protector "
         "-fno-asynchronous-unwind-tables -fno-jump-tables -ffreestanding -fno-tree-loop-distribute-patterns").split()
BENCH = r"""
#define FD_CF
#include "bridge.c"
static Fd fd;
static FdControls ctl;
volatile uint32_t out_buf[32];
void bench_init(int voic, int fdbk, int dist, int dtyp, int move)
{
    fd_reset(&fd);
    ctl.ptch = 28 << 8, ctl.rtio = 24, ctl.rtio_frac = 0, ctl.dept = 40, ctl.beat = 30, ctl.brng = 0, ctl.sprd = 90;
    ctl.voic = (uint8_t)voic, ctl.fdbk = (uint8_t)fdbk, ctl.dist = (uint8_t)dist, ctl.dtyp = (uint8_t)dtyp, ctl.move = (uint8_t)move;
}
void bench_wiggle(void) { ctl.fdbk ^= 1u, ctl.dept ^= 2u, ctl.rtio ^= 1u; }
void engine(int fresh) { fd_render_out(&fd, &ctl, out_buf, 16u, fresh); }
void producer(int fresh) { fd_packet(&fd, &ctl, out_buf, fresh); }
"""
# nombre, (voic, fdbk, dist, dtyp, move), se mueven los mandos
CASES = [("por defecto, quieto (1 de cada 4 frames)", (3, 0, 0, 0, 24), False),
         ("FDBK y DIST, quieto", (3, 60, 60, 0, 24), False),
         ("LFO sobre FDBK, DEPT y RTIO, MOVE 127", (3, 60, 60, 1, 127), True),
         ("CRSH, mandos moviendose", (3, 60, 60, 2, 127), True),
         ("un solo par (VOIC 1), quieto", (0, 0, 0, 0, 24), False)]


def build(work):
    (work / "bench.c").write_text(BENCH)
    (work / "link.ld").write_text("SECTIONS { . = 0x400000; .all : { *(.text*) *(.rodata*) *(.data*) } .bss : { *(.bss*) *(COMMON) } }")
    for src in (work / "bench.c", HERE / "engine/fd_tables.c"):
        subprocess.run(["m68k-linux-gnu-gcc", *FLAGS, "-I", HERE / "engine", "-I", HERE, "-c", src, "-o",
                        work / (src.stem + ".o")], check=True)
    elf = work / "bench.elf"
    subprocess.run(["m68k-linux-gnu-ld", "--no-warn-rwx-segments", "-T", work / "link.ld", "-e", "bench_init", "-o", elf,
                    work / "bench.o", work / "fd_tables.o", "-L" + str(Path(subprocess.check_output(
                        ["m68k-linux-gnu-gcc", "-mcpu=54455", "-print-libgcc-file-name"], text=True).strip()).parent), "-lgcc"],
                   check=True)
    subprocess.run(["m68k-linux-gnu-objcopy", "-O", "binary", "-j", ".all", elf, work / "bench.bin"], check=True)
    sym = {p[2]: int(p[0], 16) for p in (l.split() for l in subprocess.check_output(["m68k-linux-gnu-nm", elf], text=True).splitlines())
           if len(p) == 3}
    return (work / "bench.bin").read_bytes(), sym


def main():
    with tempfile.TemporaryDirectory() as d:
        raw, sym = build(Path(d))
    mu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
    mu.ctl_set_cpu_model(m.UC_CPU_M68K_CFV4E)
    mu.mem_map(0x400000, 0x100000), mu.mem_map(0x600000, 0x20000)
    count = [0]
    mu.hook_add(UC_HOOK_CODE, lambda *a: count.__setitem__(0, count[0] + 1), begin=0x400000, end=0x4fffff)

    def call(name, *args):
        sp = 0x610000 - 4 * (len(args) + 1)
        mu.mem_write(sp, struct.pack(">%dI" % (len(args) + 1), 0x61f000, *args))
        mu.reg_write(m.UC_M68K_REG_SR, 0x2700), mu.reg_write(m.UC_M68K_REG_A7, sp)
        count[0] = 0
        mu.emu_start(sym[name], 0x61f000, count=5000000)
        return count[0]

    print("%-44s %18s %18s %7s" % ("instrucciones ColdFire por bloque", "antes media/pico", "despues media/pico", "menos"))
    for label, args, moving in CASES:
        got = []
        for name in ("engine", "producer"):
            mu.mem_write(0x400000, raw + bytes(0x20000))
            call("bench_init", *args)
            counts = []
            for b in range(1064):
                if moving:
                    call("bench_wiggle")
                n = call(name, 1 if moving or b < 40 else 2)
                if b >= 1000 - 936:           # tras el arranque
                    counts.append(n)
            got.append((sum(counts) / len(counts), max(counts)))
        print("%-44s %10.0f / %5d %10.0f / %5d %6.1f%%" %
              (label, *got[0], *got[1], 100 * (1 - got[1][0] / got[0][0])))


if __name__ == "__main__":
    main()
