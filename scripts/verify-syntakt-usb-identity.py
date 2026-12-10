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


def receive(cpu, seq, *, port=stock.USB_PORT, command=1, body=b''):
    data = bytes([0xf0, 0x7d, ord('M'), ord('W'), ord('L'), 1, seq, command]) + body + b'\xf7'
    buf = stock.STACK + 0x100
    cpu.mem_write(buf, data)
    visits = Counter()
    assert stock.run(cpu, 0x40103A4C, [buf, len(data), port], visits) == stock.RETURN
    return visits[0x40104CB6]


def tick(cpu):
    ctrl = stock.STACK + 0x200
    cpu.mem_write(ctrl + 0x20, b'\x35')
    visits = Counter()
    assert run(cpu, 0x4000A220, [], visits, stop_at=0x4000A226, return_word=ctrl, limit=20000) == 0x4000A226
    assert cpu.reg_read(UC_M68K_REG_D0) & 0xff == 0x35
    assert not cpu.reg_read(UC_M68K_REG_SR) & 0x0700
    assert visits[stock.WAIT_EVENT] == 0 and visits[stock.ACTIVE_CHECK] <= 1
    assert visits[0x40005E58] == 0  # endpoint tripwire polling
    return visits[stock.SUBMIT]


def identity_packets(seq, label):
    reply = bytes([0xf0, 0x7d]) + b'MWL' + bytes([1, seq, 0x41, 0, 0x16, 1, 42]) + label + b'\xf7'
    packets = bytearray()
    for offset in range(0, len(reply), 3):
        part = reply[offset:offset + 3]
        cin = 4 if offset + 3 < len(reply) else 4 + len(part)
        packets.extend(bytes([cin]) + part.ljust(3, b'\0'))
    return packets


def verify_linked(image, label=b'MWU1'):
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
    packets = identity_packets(7, label)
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
    assert receive(cpu, 7, port=3) and receive(cpu, 8, command=0x21)
    assert tick(cpu) == 0
    cases.append('DIN and other commands continue through the stock router')

    cpu = linked_fixture(image)
    assert receive(cpu, 7) == 0
    stock.write_word(cpu, stock.USB_MODE, 0)
    assert tick(cpu) == 0
    stock.write_word(cpu, stock.USB_MODE, 1)
    assert tick(cpu) == 0 and receive(cpu, 127) == 0
    stock.write_word(cpu, 0x405D4424, 4092)  # empty ring whose cursor is near the end
    packets = identity_packets(127, label)
    assert tick(cpu) == 1 and cpu.mem_read(stock.RING_DATA, len(packets)) == packets
    assert stock.read_word(cpu, 0x405D4424) == len(packets)
    cases.append('Discards a pending request when USB is disabled, then wraps an empty ring in one transfer')
    return cases


def verify_diagnostics(image, label):
    cpu = linked_fixture(image)
    cpu.mem_map(0xfc070000, 0x1000)
    stock.write_word(cpu, 0xfc07000c, 0x12345678)

    def word(value):
        return bytes((value >> shift) & 0x7f for shift in range(0, 35, 7))

    def request(command, body=b'', status=0):
        # Completion is simulated between replies. Each request still uses the
        # stock transmit code and its real packet writer.
        for at, value in ((stock.RING_BYTES, 0), (0x405D4424, 0), (0x800008F0, 0),
                          (0x800008F4, 0), (stock.DESCRIPTOR_LIST, stock.DESCRIPTOR),
                          (stock.DESCRIPTOR + 4, 0)):
            stock.write_word(cpu, at, value)
        cpu.mem_write(stock.RING_DATA, bytes(256))
        assert receive(cpu, 11, command=command, body=body) == 0
        assert tick(cpu) == 1
        length = stock.read_word(cpu, 0x405D4424)
        raw = cpu.mem_read(stock.RING_DATA, length)
        reply = bytes(byte for i in range(0, length, 4)
                      for byte in raw[i + 1:i + (4 if raw[i] == 4 else raw[i] - 3)])
        assert reply[:9] == b'\xf0\x7dMWL\x01\x0b' + bytes([command | 0x40, status])
        assert reply[-1] == 0xf7 and max(reply[1:-1]) < 0x80
        return reply[9:-1]

    place = request(0x22)
    assert len(place) == 10 and place[5:] == word(6148)
    assert request(0x23, status=2) == b''
    assert request(0x24, b'\0' * 9, status=2) == b''
    assert request(0x24, word(0) + b'\0\0\0\0\x10', status=2) == b''
    for offset, size in ((0, 0), (0, 129), (6148, 1), (6147, 2), (0xffffffff, 2)):
        assert request(0x24, word(offset) + word(size), status=4) == b''
    assert receive(cpu, 12, port=3, command=0x22) != 0
    assert receive(cpu, 12, command=0x21) != 0  # arbitrary memory reads are not part of the link
    log = bytearray()
    for offset in range(0, 6148, 128):
        size = min(128, 6148 - offset)
        payload = request(0x24, word(offset) + word(size))
        assert payload[:10] == word(offset) + word(size)
        packed = payload[10:]
        block = bytes(byte | (0x80 if packed[i] & (0x40 >> j) else 0)
                      for i in range(0, len(packed), 8) for j, byte in enumerate(packed[i + 1:i + 8]))
        assert len(block) == size
        log.extend(block)
    assert struct.unpack_from('>7I', log) == (0x4d574447, 2, 0x12345678, 1, 2, 0, 2)
    start = 132 + 96 * 32
    assert struct.unpack_from('>4IH', log, start) == (1, 1, 0, 0, 1)
    assert struct.unpack_from('>4IH', log, start + 92) == (2, 1, 0, int.from_bytes(label), 7)
    return ['DIAG describes the v2 log; LOG pages the complete stock-format buffer with no arbitrary reads',
            'Invalid LOG ranges and unmeasured audio load return explicit protocol statuses']


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run the linked USB verification without Python optimization.')
    image = sys.stdin.buffer.read()
    label = sys.argv[1].encode() if len(sys.argv) > 1 else b'MWU1'
    cases = verify_linked(image, label)
    if label == b'MWD1':
        cases.extend(verify_diagnostics(image, label))
    print(json.dumps(cases))
