# SPDX-License-Identifier: GPL-3.0-or-later
"""Compare an added machine standing for SLICE with stock SLICE on a private OS 1.17 candidate, in a ColdFire CPU.
    python3 check_slice_image.py /private/candidate /private/Digitakt_II_OS1.17.syx
Runs nine pieces of the final image with the surrounding OS calls simulated. See SLICES.md for the boundaries.
"""
import hashlib
import json
from pathlib import Path
import random
import subprocess
import sys
import zlib

from unicorn import Uc, UcError, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, UC_HOOK_CODE, UC_HOOK_INTR, UC_HOOK_MEM_WRITE
from unicorn.m68k_const import (UC_CPU_M68K_CFV4E, UC_M68K_REG_PC, UC_M68K_REG_SR, UC_M68K_REG_A0, UC_M68K_REG_A6,
                               UC_M68K_REG_A7, UC_M68K_REG_D0)

from check_led_image import DDR, DECODE, ROM, ROOT, check

STOCK_SHA = '26c22f6652625ac2cfd47f7ee970d388ed8b6427dae3563c0a6a2f2d334350d5'
SLICE, ADDED, OTHER = 6, 7, 8          # type 7 stands for SLICE, type 8 for SAMPLE
# Simulated memory: a sound object, its vtable and record, two machine records, a heap.
OBJ, VTABLE, RECORD, GETTER, HEAP = 0x46000000, 0x46000100, 0x46001000, 0x46003000, 0x46010000
MACHINE, SECOND, DONE = 0x46002000, 0x46002100, 0x46004000
SP, FP = 0x4098f000, 0x4098f100
NEW, SET_PARAM, SET_STEP, CODE = 0x4011ebd0, 0x40054ad4, 0x400d91e2, 0x400da03c
# OS calls that are not run: what each returns. CODE answers its argument, NEW a fresh block.
CALLS = {0x40198b7e: 0x46005000, 0x40041d18: 0x46005100, 0x4004abb8: 3, 0x40041d24: 0x46005200, 0x40035cca: OBJ,
         0x40050e1e: 16, NEW: 0, 0x40136388: 0, 0x4001957e: 0, 0x40197ce0: 0, 0x40198ddc: 0x46006000, 0x4011b22a: 0,
         0x40197d26: 0, 0x401ae1c4: 0, 0x4007c410: 0, 0x4006cf20: 0, SET_PARAM: 0, SET_STEP: 0, CODE: 0,
         0x4004abe8: 3, 0x40053176: OBJ}
REGS = {**{'d%d' % i: UC_M68K_REG_D0 + i for i in range(8)}, **{'a%d' % i: UC_M68K_REG_A0 + i for i in range(6)}}


def long(value):
    return (value & 0xffffffff).to_bytes(4, 'big')


# Track 2 starts a note (0-127, which picks the slice when SLICE is off): its type, SLICE and LEN values, and its sound's 16 slices of start, end and loop point.
POINTS = dict(a2=0x80003340, a4=0x46009000, a5=0x4600a000, d2=1 << 2, d3=2, d4=2 * 154,
              d6=lambda rnd: rnd.randrange(128) << 8)


def points(kind, number):
    slices = b''.join(long(0x12340 * n + 7) + long(0x12340 * n + 0x9999) + long(0x12340 * n + 0x111) for n in range(16))
    return [(0x80003cd0 + 2 * 154, bytes([kind & 255])), (0x4600a000 + 96, bytes([number, 0, 2, 0])),
            (FP - 64 + 4 * 2, long(RECORD)), (RECORD + 320, slices)]


# name: the hooked site, start, ends, registers, stack, memory (a function of the type)
PIECES = {
    'slice menu': (0x4005fbec, 0x4005fb84, (0x4005fe32,), dict(a2=0x46007000, d2=0x46007100, d5=1), [], lambda t: []),
    'slice from keys': (0x40030e1e, 0x40030dfc, (SET_PARAM, 0x40030f90), dict(d0=OBJ, d4=5), [1, 2, 3], lambda t: []),
    'live recording': (0x4004923e, 0x4004921c, (0x40049266,), dict(d0=OBJ), [1, 2], lambda t: [(FP + 44, long(5))]),
    'playback': (0x4002e600, 0x4002e5dc, (0x4002e634,), dict(d2=2), [], lambda t: [
        (FP - 100, long(0x46008000)), (0x46008064, long(5)), (0x80003cd0 + 2 * 154, bytes([t & 255])),
        (0x8000339c, bytes(0xa00))]),
    'slice points': (0x4002ec1e, 0x4002ec0e, (0x4002ecd8,), POINTS, [], lambda t: points(t, 5)),
    'slice points, slice off': (0x4002ec1e, 0x4002ec0e, (0x4002ecd8,), POINTS, [], lambda t: points(t, 0)),
    'slice count': (0x4005c936, 0x4005c8e0, (DONE,), {}, [DONE, 0x46009000], lambda t: []),
    'slices on the keys': (0x4005da60, 0x4005da52, (0x4005db02, 0x4005da6c), dict(a5=OBJ), [1, 2, 3, 4, 5, 6, 7],
                           lambda t: []),
    'create locks': (0x4005f8f8, 0x4005f8ea, (0x4005f8de, 0x4005f920), dict(d0=4, a3=0x40053176, a4=0x4005063e), [],
                     lambda t: []),
}


class Image:
    def __init__(self, main, run=b'', symbols=None):
        cpu = self.cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
        cpu.ctl_set_cpu_model(UC_CPU_M68K_CFV4E)
        cpu.mem_map(0x40000000, 0x8000000)
        cpu.mem_map(0x80000000, 0x10000)
        cpu.mem_write(ROM, main)
        if run:
            cpu.mem_write(DDR, run)
            at = symbols['core_machine_stands_for'][1]
            lea = run.find(b'\x41\xf9', at, at + 40)       # lea core_machines,%a0
            check(lea > 0, 'core_machines not found')
            table = int.from_bytes(run[lea + 2:lea + 6], 'big')
            check(DDR <= table < DDR + 0x40000 and not any(cpu.mem_read(table, 8)), 'need a base without machines')
            cpu.mem_write(table, long(MACHINE) + long(SECOND) + long(0))
        cpu.mem_write(MACHINE, long(ADDED) + long(SLICE) + bytes(72))
        cpu.mem_write(SECOND, long(OTHER) + long(0) + bytes(72))
        cpu.mem_write(OBJ, long(VTABLE))
        cpu.mem_write(VTABLE + 40, long(GETTER))
        cpu.mem_write(GETTER, b'\x20\x3c' + long(RECORD) + b'\x4e\x75')
        self.trace, self.trap, self.ends, self.at, self.heap = [], None, (), None, HEAP
        cpu.hook_add(UC_HOOK_CODE, self.step)
        cpu.hook_add(UC_HOOK_INTR, self.interrupt)
        cpu.hook_add(UC_HOOK_MEM_WRITE, self.write)

    def interrupt(self, cpu, vector, _):
        self.trap = (vector, hex(cpu.reg_read(UC_M68K_REG_PC)))
        cpu.emu_stop()

    def write(self, cpu, access, at, size, value, _):
        if not SP - 0x2000 <= at < FP + 0x100:
            self.trace.append(('write', hex(at), size, hex(value & (1 << 8 * size) - 1)))

    def step(self, cpu, pc, size, _):
        if pc in CALLS:
            sp = cpu.reg_read(UC_M68K_REG_A7)
            self.trace.append((hex(pc), bytes(cpu.mem_read(sp + 4, 16 if pc in (SET_PARAM, SET_STEP) else 4)).hex()))
        if pc in self.ends:
            self.at = pc
            cpu.emu_stop()
        elif pc in CALLS:
            result = CALLS[pc]
            if pc == CODE:
                result = int.from_bytes(cpu.mem_read(sp + 4, 4), 'big')
            if pc == NEW:
                self.heap += 0x200
                result = self.heap
            for name, value in (('d0', result), ('d1', 0xd1d1d1d1), ('a0', 0xa0a0a0a0), ('a1', 0xa1a1a1a1)):
                cpu.reg_write(REGS[name], value)       # a call keeps none of these
            cpu.reg_write(UC_M68K_REG_A7, sp + 4)
            cpu.reg_write(UC_M68K_REG_PC, int.from_bytes(cpu.mem_read(sp, 4), 'big'))

    def go(self, piece, kind, seed):
        _, start, ends, regs, stack, memory = piece
        cpu, rnd = self.cpu, random.Random(seed)
        self.trace, self.trap, self.ends, self.at, self.heap = [], None, ends, None, HEAP
        cpu.mem_write(HEAP, bytes(0x2000))
        cpu.mem_write(SP - 0x2000, bytes(0x2000) + rnd.randbytes(0x200))
        cpu.mem_write(SP, b''.join(map(long, stack)))
        cpu.mem_write(RECORD, bytes(0x200))
        cpu.mem_write(RECORD + 162, bytes([kind & 255]))
        cpu.mem_write(RECORD + 316, long(16))
        for at, data in memory(kind):
            cpu.mem_write(at, data)
        cpu.reg_write(UC_M68K_REG_SR, 0x2000)          # before A7: it chooses the stack pointer
        for name, reg in REGS.items():
            value = regs.get(name, rnd.getrandbits(32))
            cpu.reg_write(reg, value(rnd) if callable(value) else value)
        cpu.reg_write(UC_M68K_REG_A6, FP)
        cpu.reg_write(UC_M68K_REG_A7, SP)
        try:
            cpu.emu_start(start, 0, count=20000)
        except UcError as error:
            self.trap = (str(error), hex(cpu.reg_read(UC_M68K_REG_PC)))
        keep = [cpu.reg_read(r) for n, r in REGS.items() if n not in ('d0', 'd1', 'a0', 'a1')]
        return dict(end=self.at, trap=self.trap, sp=cpu.reg_read(UC_M68K_REG_A7), a6=cpu.reg_read(UC_M68K_REG_A6),
                    keep=keep, answer=cpu.reg_read(REGS['d0']) if self.at == DONE else None, trace=self.trace)


def decode(syx):
    return subprocess.run(['node', '--input-type=module', '-e', DECODE], input=syx, cwd=ROOT,
                          stdout=subprocess.PIPE, check=True).stdout


def exercise(folder, original):
    meta = json.loads((folder / 'candidate.json').read_bytes())
    syx, os = (folder / meta['file']).read_bytes(), original.read_bytes()
    package, = folder.glob('*.elemod')
    raw = package.read_bytes()
    check(hashlib.sha256(syx).hexdigest() == meta['image'], 'wrong image')
    check(hashlib.sha256(raw).hexdigest() == meta['base']['identity'], 'wrong symbol package')
    check(meta['installed'] == 0 and hashlib.sha256(os).hexdigest() == STOCK_SHA, 'need OS 1.17 and a base only')
    main = decode(syx)
    run = main[-meta['run']['bytes']:]
    check('%08x' % zlib.crc32(run) == meta['run']['crc32'], 'unexpected .run layout')
    print(meta['revision'], meta['image'])
    stock, base = Image(decode(os)), Image(main, run, json.loads(raw)['symbols'])
    cases = bad = 0
    for name, piece in PIECES.items():
        hooked = stock.cpu.mem_read(piece[0], 6) != base.cpu.mem_read(piece[0], 6)
        slices, sample = stock.go(piece, SLICE, 0), stock.go(piece, 0, 0)
        check(slices['end'] and not slices['trap'], name + ': stock did not finish')
        check((slices['end'], slices['answer'], slices['trace']) != (sample['end'], sample['answer'], sample['trace']),
              name + ': cannot tell SLICE from SAMPLE')
        wrong = []
        for seed in range(16):
            # Each stock type, a machine standing for SAMPLE, types nobody installed, and then the added machine.
            for kind, like in [(t, t) for t in range(-1, 11) if t != ADDED] + [(ADDED, SLICE)]:
                cases += 1
                if base.go(piece, kind, seed) != stock.go(piece, like, seed):
                    wrong.append(kind)
        bad += len(wrong) + (not hooked)
        print('PASS' if hooked and not wrong else 'FAIL', name, '%08x' % piece[0],
              '' if hooked else 'not hooked', 'types %s differ' % sorted(set(wrong)) if wrong else '')
    check(base.cpu.mem_read(ROM, len(main)) == main, 'image changed')
    check(not bad, '%d of %d cases differ' % (bad, cases))
    print('%d cases, none differs' % cases)


if __name__ == '__main__':
    exercise(Path(sys.argv[1]), Path(sys.argv[2]))
