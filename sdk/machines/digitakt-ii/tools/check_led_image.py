# SPDX-License-Identifier: GPL-3.0-or-later
"""Execute the final OS 1.17 UI tail jump and base in a ColdFire CPU.
Private base-only candidate, no device. See LED_FRAME.md for the boundaries.
"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import zlib

from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, UC_HOOK_CODE, UC_HOOK_INTR, UC_PROT_READ, UC_PROT_EXEC
from unicorn.m68k_const import (UC_CPU_M68K_CFV4E, UC_M68K_REG_PC, UC_M68K_REG_A7, UC_M68K_REG_D2,
                               UC_M68K_REG_D7, UC_M68K_REG_A2, UC_M68K_REG_A6)

ROOT = Path(__file__).resolve().parents[4]
ROM, SITE, DDR = 0x40000400, 0x400309f0, 0x47f00000
TAKE, GIVE, FLUSH, MUTEX = 0x400015a0, 0x400016d2, 0x40133da4, 0x44e4ae88
MAP, NORMAL, TEMP, ACTIVE, DIRTY = 0x4020adb8, 0x47e283cc, 0x47e283fe, 0x47e28430, 0x44e4ae80
SP, DONE, FIRST, SECOND = 0x4098f700, 0x400311be, 0x47f41000, 0x47f41020
DECODE = """
import {readFileSync} from 'node:fs'
import {ELE3_DEVICES, mainImage, readEle3Syx} from './src/engine/elektron/ele3.ts'
const file = readEle3Syx(new Uint8Array(readFileSync(0)))
process.stdout.write(mainImage(file, ELE3_DEVICES['digitakt-ii']))
"""


def check(condition, why):
    if not condition:
        raise SystemExit(why)


def exercise(folder):
    meta = json.loads((folder / 'candidate.json').read_bytes())
    syx = (folder / meta['file']).read_bytes()
    package, = folder.glob('*.elemod')
    raw = package.read_bytes()
    digest = hashlib.sha256(syx).hexdigest()
    check(digest == meta['image'] and len(syx) == meta['size'], 'wrong image')
    check(hashlib.sha256(raw).hexdigest() == meta['base']['identity'], 'wrong symbol package')
    check(meta['installed'] == 0 and meta['base']['built']['stock'] ==
          '26c22f6652625ac2cfd47f7ee970d388ed8b6427dae3563c0a6a2f2d334350d5', 'need OS 1.17 base only')
    symbols = json.loads(raw)['symbols']

    def address(name):
        section, offset = symbols[name]
        check(section == '.run', name)
        return DDR + offset

    image = subprocess.run(['node', '--input-type=module', '-e', DECODE], input=syx, cwd=ROOT,
                           stdout=subprocess.PIPE, check=True).stdout
    run = image[-meta['run']['bytes']:]
    check('%08x' % zlib.crc32(run) == meta['run']['crc32'], 'unexpected .run layout')
    print(meta['revision'], digest, 'run', meta['run'], hashlib.sha256(run).hexdigest())
    cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
    cpu.ctl_set_cpu_model(UC_CPU_M68K_CFV4E)
    cpu.mem_map(0x40000000, 0x400000)
    cpu.mem_write(ROM, image)
    cpu.mem_protect(0x40000000, 0x400000, UC_PROT_READ | UC_PROT_EXEC)
    cpu.mem_map(DDR, 0x40000)
    cpu.mem_write(DDR, run)
    for page in (NORMAL & ~4095, DIRTY & ~4095, FIRST & ~4095):
        cpu.mem_map(page, 4096)
    cpu.mem_map(0x40980000, 0x10000)

    def word(at):
        return int.from_bytes(cpu.mem_read(at, 4), 'big')

    def put(at, value):
        cpu.mem_write(at, value.to_bytes(4, 'big'))

    def byte(at):
        return cpu.mem_read(at, 1)[0]

    def set_byte(at, value):
        cpu.mem_write(at, bytes([value]))

    check(cpu.mem_read(SITE, 2).hex() == '4ef9' and word(SITE + 2) == address('mw_led_frame'), 'site')
    row = word(address('modwerk_runtime_event_row') + 7 * 4)
    check(DDR + len(run) <= row <= DDR + 0x40000 - 20 and not any(cpu.mem_read(row, 20)), 'row 11')
    keys = [word(MAP + 4 * i) for i in range(1, 50)]
    check(len(set(keys)) == 49 and max(keys) < 50, 'physical map')
    k = keys[0]
    set_byte(NORMAL + k, 0x11)
    # Two tiny ColdFire ABI callbacks in the runtime pool. Load the proposal
    # argument, propose a colour for key 1, return. No in-image code patched.
    for target, colour in ((FIRST, 2), (SECOND, 4)):
        cpu.mem_write(target, bytes.fromhex('206f0008 70%02x 11400001 4e75' % colour))
    events, trace, packets = [], [], []
    locked = False
    trap = []
    sent = 0x11
    regs = [*range(UC_M68K_REG_D2, UC_M68K_REG_D7 + 1), *range(UC_M68K_REG_A2, UC_M68K_REG_A6 + 1)]

    def interrupt(mu, vector, _):
        trap.append((vector, mu.reg_read(UC_M68K_REG_PC)))
        mu.emu_stop()

    def instruction(mu, pc, size, _):
        nonlocal locked, sent
        trace.append(pc)
        sp = mu.reg_read(UC_M68K_REG_A7)
        if pc in (FIRST, SECOND):
            check(not locked and byte(word(sp + 4) + 1) == (0x71 if byte(ACTIVE + k) else 0x11) and not any(mu.mem_read(word(sp + 8), 50)),
                  'callback ABI, lock or snapshot')
            events.append('1' if pc == FIRST else '2')
            return
        if pc not in (TAKE, GIVE, FLUSH):
            check(pc == SITE or DDR <= pc < DDR + len(run) or FIRST <= pc < SECOND + 12,
                  'unexpected PC %08x' % pc)
            return
        if pc == FLUSH:
            events.append('F')
            if byte(DIRTY + k // 8) & (1 << (k % 8)):
                sent = byte((TEMP if byte(ACTIVE + k) else NORMAL) + k)
                packets.append(sent)
            mu.mem_write(DIRTY, bytes(7))
        else:
            check(word(sp + 4) == MUTEX and locked == (pc == GIVE), 'mutex')
            locked = pc == TAKE
            events.append('L' if locked else 'U')
        mu.reg_write(UC_M68K_REG_A7, sp + 4)
        mu.reg_write(UC_M68K_REG_PC, word(sp))

    cpu.hook_add(UC_HOOK_INTR, interrupt)
    cpu.hook_add(UC_HOOK_CODE, instruction)

    def frame(name, expected, colour, count):
        events.clear()
        trace.clear()
        packets.clear()
        put(SP, DONE)
        cpu.reg_write(UC_M68K_REG_A7, SP)
        for r in regs:
            cpu.reg_write(r, 0x12340000 + r)
        cpu.emu_start(SITE, DONE, count=50000)
        check(trace[:2] == [SITE, address('mw_led_frame')] and address('mw_runtime_row') in trace, 'entry')
        if trap:
            raise SystemExit('FAIL %s V%02x P%08X trace=%s' %
                             (name, *trap[0], ' '.join('%08x' % p for p in trace[-18:])))
        check(cpu.reg_read(UC_M68K_REG_PC) == DONE and cpu.reg_read(UC_M68K_REG_A7) == SP + 4
              and all(cpu.reg_read(r) == 0x12340000 + r for r in regs), 'return ABI')
        check(''.join(events) == expected and not locked and byte(NORMAL + k) == 0x11,
              '%s sequence %s' % (name, events))
        check(sent == colour and len(packets) == count, '%s panel %02x, packets %s' % (name, sent, packets))
        if '1' in expected or '2' in expected:
            check(all(address(n) in trace for n in ('mw_led_dispatch', 'mw_led_runtime')), 'runtime dispatch')
        check(cpu.mem_read(DDR, len(run)) == run, 'controller bytes changed')
        print('PASS', name, expected, 'panel=%02x packets=%d steps=%d return OK' % (sent, count, len(trace)))

    def dirty():
        set_byte(DIRTY + k // 8, 1 << (k % 8))

    dirty()
    frame('plain', 'F', 0x11, 1)
    put(row, FIRST)
    frame('one', 'LU1LFU', 0x21, 1)
    frame('stable', 'LU1LFU', 0x21, 0)
    put(row + 4, SECOND)
    frame('priority', 'LU12LFU', 0x21, 0)
    set_byte(TEMP + k, 0x71)
    set_byte(ACTIVE + k, 1)
    dirty()
    frame('temporary', 'LU12LFU', 0x71, 1)
    set_byte(ACTIVE + k, 0)
    frame('resume', 'LU12LFU', 0x21, 1)
    put(row, SECOND)
    put(row + 4, 0)
    frame('remove first', 'LU2LFU', 0x41, 1)
    put(row, 0)
    frame('undo', 'LULFU', 0x11, 1)
    frame('plain again', 'F', 0x11, 0)
    if '--between' in sys.argv[2:]:
        put(row, FIRST)
        frame('before pulse', 'LU1LFU', 0x21, 1)
        # A native timeout sent the normal byte and cleared its dirty bit
        # before the next UI tick. No callback saw the temporary selector.
        sent = byte(NORMAL + k)
        frame('between', 'LU1LFU', 0x21, 1)


if __name__ == '__main__':
    exercise(Path(sys.argv[1]))
