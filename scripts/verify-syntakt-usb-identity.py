# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the Modwerk USB MIDI identity hooks in the linked Syntakt MAIN image."""
from collections import Counter
from importlib import import_module
import json
import struct
import sys

from unicorn import UC_HOOK_CODE
from unicorn.m68k_const import UC_M68K_REG_A7, UC_M68K_REG_D0, UC_M68K_REG_PC, UC_M68K_REG_SR

# Reuse the stock preflight's CPU mappings and stock sender fixture.
stock = import_module('verify-syntakt-usb')


def run(cpu, entry, args, visits, *, stop_at=None, return_word=stock.RETURN, limit=stock.LIMIT):
    cpu.reg_write(UC_M68K_REG_SR, 0x2000)
    cpu.reg_write(UC_M68K_REG_A7, stock.STACK)
    cpu.mem_write(stock.STACK, struct.pack('>' + 'I' * (1 + len(args)), return_word, *args))

    def trace(machine, pc, _size, _context):
        visits[pc] += 1
        if pc == stop_at:
            machine.emu_stop()

    hook = cpu.hook_add(UC_HOOK_CODE, trace)
    try:
        cpu.emu_start(entry, stock.RETURN, count=limit)
    finally:
        cpu.hook_del(hook)
    return cpu.reg_read(UC_M68K_REG_PC)


def linked_fixture(image):
    cpu = stock.fixture(image)
    cpu.mem_map(0x46000000, 0x10000)
    assert run(cpu, 0x400004B2, [], Counter(), stop_at=0x400004BA, limit=100000) == 0x400004BA
    stock.write_word(cpu, stock.DESCRIPTOR_LIST, stock.DESCRIPTOR)
    return cpu


def receive(cpu, seq, *, port=stock.USB_PORT, command=1):
    data = bytes([0xf0, 0x7d, ord('M'), ord('W'), ord('L'), 1, seq, command, 0xf7])
    buf = stock.STACK + 0x100
    cpu.mem_write(buf, data)
    visits = Counter()
    assert stock.run(cpu, 0x40103A4C, [buf, len(data), port], visits) == stock.RETURN
    return visits[0x40104CB6]


def tick(cpu, limit=stock.LIMIT, redraw_values=(0x35,)):
    ctrl = stock.STACK + 0x200
    cpu.mem_write(ctrl + 0x20, b'\x35')
    visits = Counter()
    assert run(cpu, 0x4000A220, [], visits, stop_at=0x4000A226, return_word=ctrl, limit=limit) == 0x4000A226
    assert (cpu.reg_read(UC_M68K_REG_D0) & 0xff) in redraw_values
    assert not cpu.reg_read(UC_M68K_REG_SR) & 0x0700
    assert visits[stock.WAIT_EVENT] == 0 and visits[stock.ACTIVE_CHECK] <= 1
    assert visits[0x40005E58] == 0  # endpoint tripwire polling
    return visits[stock.SUBMIT]


def identity_packets(seq):
    reply = bytes([0xf0, 0x7d]) + b'MWL' + bytes([1, seq, 0x41, 0, 0x16, 1, 42]) + b'MWU1\xf7'
    packets = bytearray()
    for offset in range(0, len(reply), 3):
        part = reply[offset:offset + 3]
        cin = 4 if offset + 3 < len(reply) else 4 + len(part)
        packets.extend(bytes([cin]) + part.ljust(3, b'\0'))
    return packets


def verify_linked(image):
    # Each busy gate gets one blocked tick and a retry with only that gate cleared.
    states = [
        ('busy USB mutex', stock.USB_MUTEX, stock.OTHER_TASK, 0),
        ('pending ring data', stock.RING_BYTES, 4092, 0),
        ('empty descriptor pool', stock.DESCRIPTOR_LIST, 0, stock.DESCRIPTOR),
        ('active descriptor', stock.DESCRIPTOR + 4, 0x80, 0),
        ('open stock SysEx', 0x405D440C, 0xf0, 0),
        ('busy endpoint', 0x800008F4, stock.DESCRIPTOR, 0),
    ]
    cases = []
    packets = identity_packets(7)
    for name, addr, blocked, ready in states:
        cpu = linked_fixture(image)
        assert receive(cpu, 7) == 0 and receive(cpu, 9) == 0  # first request owns the slot
        stock.write_word(cpu, addr, blocked)
        assert tick(cpu) == 0 and stock.read_word(cpu, addr) == blocked, name
        assert not any(cpu.mem_read(stock.RING_DATA, len(packets))), name
        assert stock.read_word(cpu, stock.USB_MUTEX) == (stock.OTHER_TASK if addr == stock.USB_MUTEX else 0), name
        stock.write_word(cpu, addr, ready)
        assert tick(cpu) == 1 and cpu.mem_read(stock.RING_DATA, len(packets)) == packets, name
        assert stock.read_word(cpu, stock.USB_MUTEX) == 0 and tick(cpu) == 0, name
        cases.append('Defers and then sends once with ' + name)

    cpu = linked_fixture(image)
    assert receive(cpu, 7, port=3) and receive(cpu, 8, command=0x22)
    assert tick(cpu) == 0
    cases.append('DIN and other commands continue through the stock router')

    cpu = linked_fixture(image)
    assert receive(cpu, 7) == 0
    stock.write_word(cpu, stock.USB_MODE, 0)
    assert tick(cpu) == 0
    stock.write_word(cpu, stock.USB_MODE, 1)
    assert tick(cpu) == 0 and receive(cpu, 127) == 0
    stock.write_word(cpu, 0x405D4424, 4092)  # empty ring whose cursor is near the end
    packets = identity_packets(127)
    assert tick(cpu) == 1 and cpu.mem_read(stock.RING_DATA, len(packets)) == packets
    assert stock.read_word(cpu, 0x405D4424) == len(packets)
    cases.append('Discards a pending request when USB is disabled, then wraps an empty ring in one transfer')
    return cases


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run the linked USB verification without Python optimization.')
    print(json.dumps(verify_linked(sys.stdin.buffer.read())))
