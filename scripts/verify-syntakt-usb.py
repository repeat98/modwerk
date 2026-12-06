# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the stock USB MIDI writer in an isolated CPU with no host reads."""
from collections import Counter
import json
import struct
import sys

from unicorn import Uc, UC_ARCH_M68K, UC_HOOK_CODE, UC_MODE_BIG_ENDIAN
from unicorn.m68k_const import (
    UC_CPU_M68K_CFV4E, UC_M68K_REG_A7, UC_M68K_REG_D0, UC_M68K_REG_PC, UC_M68K_REG_SR,
)

MAIN = 0x40000400
STACK, RETURN = 0x47FFF000, 0x403FF000
MIDI_SEND, USB_PORT = 0x40106728, 2
MUTEX_TRY, USB_MUTEX = 0x400019F8, 0x454E4AB0
CURRENT_TASK, CALLER_TASK, OTHER_TASK = 0x454E49A8, 0x454E4A00, 0x454E4A40
MIDI_PRESENT, USB_MODE, USB_READY = 0x444E23F4, 0x405D441C, 0xFC0B01C4
RING_BYTES, RING_DATA = 0x405D4420, 0x4D614000
DESCRIPTOR_LIST, DESCRIPTOR = 0x405D4560, 0x8000C100
RING_CHECK, ACTIVE_CHECK, WAIT_EVENT, SUBMIT = 0x40004A8E, 0x40005A7E, 0x40001792, 0x40005D72
DESCRIPTOR_EVENT = 0x405D454C
LIMIT = 1000

# A synthetic Modwerk SysEx reply and its USB MIDI event packets on cable zero.
REPLY = bytes([0xF0, 0x7D, ord('M'), ord('W'), ord('L'), 1, 7, 0x41, 0, 1, 0xF7])
PACKETS = bytes([4, 0xF0, 0x7D, ord('M'), 4, ord('W'), ord('L'), 1, 4, 7, 0x41, 0, 6, 1, 0xF7, 0])
MAPPINGS = [
    (0x40000000, 0x400000), (0x405D3000, 0x2000), (0x444E2000, 0x1000), (0x454E4000, 0x1000),
    (0x47FFE000, 0x2000), (RING_DATA, 0x1000), (0x80000000, 0x10000), (0xFC0B0000, 0x1000),
]


def write_word(cpu, addr, value):
    cpu.mem_write(addr, struct.pack('>I', value))


def read_word(cpu, addr):
    return struct.unpack('>I', cpu.mem_read(addr, 4))[0]


def fixture(image):
    cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
    cpu.ctl_set_cpu_model(UC_CPU_M68K_CFV4E)
    for location, size in MAPPINGS:
        cpu.mem_map(location, size)
    cpu.mem_write(MAIN, image)
    for addr, value in [(MIDI_PRESENT, 1), (USB_MODE, 1), (USB_READY, 1), (CURRENT_TASK, CALLER_TASK)]:
        write_word(cpu, addr, value)
    return cpu


def run(cpu, entry, args, visits, *, stop_at=None, return_word=RETURN, limit=LIMIT):
    cpu.reg_write(UC_M68K_REG_SR, 0x2000)
    cpu.reg_write(UC_M68K_REG_A7, STACK)
    cpu.mem_write(STACK, struct.pack('>' + 'I' * (1 + len(args)), return_word, *args))

    def trace(machine, pc, _size, _context):
        visits[pc] += 1
        if pc == stop_at:
            machine.emu_stop()

    hook = cpu.hook_add(UC_HOOK_CODE, trace)
    try:
        cpu.emu_start(entry, RETURN, count=limit)
    finally:
        cpu.hook_del(hook)
    return cpu.reg_read(UC_M68K_REG_PC)


def send_case(image, *, mode=1, pending=0, descriptor=False, active=False):
    cpu = fixture(image)
    write_word(cpu, USB_MODE, mode)
    write_word(cpu, RING_BYTES, pending)
    if descriptor:
        write_word(cpu, DESCRIPTOR_LIST, DESCRIPTOR)
        if active:
            write_word(cpu, DESCRIPTOR + 4, 0x80)
    reply_at = STACK + 0x100
    cpu.mem_write(reply_at, REPLY)
    visits = Counter()
    # A real task can sleep here. Stop at the wait's entry before running the scheduler.
    pc = run(cpu, MIDI_SEND, [len(REPLY), reply_at, USB_PORT], visits, stop_at=WAIT_EVENT)
    return cpu, pc, visits


def verify(image):
    cpu, pc, visits = send_case(image, mode=0)
    assert pc == RETURN and visits[SUBMIT] == 0 and not any(cpu.mem_read(RING_DATA, len(PACKETS)))
    assert read_word(cpu, USB_MUTEX) == 0

    cpu, pc, visits = send_case(image, pending=4092)
    assert pc != RETURN and visits[RING_CHECK] > 1 and visits[WAIT_EVENT] == visits[SUBMIT] == 0
    assert not any(cpu.mem_read(RING_DATA, len(PACKETS))) and read_word(cpu, USB_MUTEX) == CALLER_TASK

    cpu, pc, visits = send_case(image)
    assert pc == WAIT_EVENT and visits[SUBMIT] == 0
    assert read_word(cpu, cpu.reg_read(UC_M68K_REG_A7) + 4) == DESCRIPTOR_EVENT
    assert read_word(cpu, USB_MUTEX) == CALLER_TASK

    cpu, pc, visits = send_case(image, descriptor=True, active=True)
    assert pc != RETURN and visits[ACTIVE_CHECK] > 1 and visits[WAIT_EVENT] == visits[SUBMIT] == 0
    assert read_word(cpu, USB_MUTEX) == CALLER_TASK

    cpu, pc, visits = send_case(image, descriptor=True)
    assert pc == RETURN and visits[SUBMIT] == 1 and visits[WAIT_EVENT] == 0
    assert cpu.mem_read(RING_DATA, len(PACKETS)) == PACKETS and read_word(cpu, RING_BYTES) == len(PACKETS)
    assert read_word(cpu, DESCRIPTOR + 8) == RING_DATA and read_word(cpu, DESCRIPTOR + 32) == len(PACKETS)
    assert read_word(cpu, USB_MUTEX) == 0

    for owner, result, after in [(OTHER_TASK, 0, OTHER_TASK), (0, 1, CALLER_TASK)]:
        cpu = fixture(image)
        write_word(cpu, USB_MUTEX, owner)
        assert run(cpu, MUTEX_TRY, [USB_MUTEX], Counter()) == RETURN
        assert cpu.reg_read(UC_M68K_REG_D0) == result and read_word(cpu, USB_MUTEX) == after

    return [
        'USB MIDI disabled returns without queueing',
        'Full MIDI ring spins while holding the USB mutex',
        'Descriptor exhaustion reaches the event wait while holding the USB mutex',
        'An active descriptor on the free list spins while holding the USB mutex',
        'Room and a ready descriptor queue one complete reply and release the mutex',
        'The native try-lock refuses a busy USB mutex without waiting',
        'The native try-lock acquires an idle USB mutex',
    ]


def linked_fixture(image):
    cpu = fixture(image)
    cpu.mem_map(0x46000000, 0x10000)
    assert run(cpu, 0x400004B2, [], Counter(), stop_at=0x400004BA, limit=100000) == 0x400004BA
    write_word(cpu, DESCRIPTOR_LIST, DESCRIPTOR)
    return cpu


def receive(cpu, seq, *, port=USB_PORT, command=1):
    data = bytes([0xf0, 0x7d, ord('M'), ord('W'), ord('L'), 1, seq, command, 0xf7])
    buf = STACK + 0x100
    cpu.mem_write(buf, data)
    visits = Counter()
    assert run(cpu, 0x40103A4C, [buf, len(data), port], visits) == RETURN
    return visits[0x40104CB6]


def tick(cpu):
    ctrl = STACK + 0x200
    cpu.mem_write(ctrl + 0x20, b'\x35')
    visits = Counter()
    assert run(cpu, 0x4000A220, [], visits, stop_at=0x4000A226, return_word=ctrl) == 0x4000A226
    assert cpu.reg_read(UC_M68K_REG_D0) & 0xff == 0x35
    assert not cpu.reg_read(UC_M68K_REG_SR) & 0x0700
    assert visits[WAIT_EVENT] == 0 and visits[ACTIVE_CHECK] <= 1
    assert visits[0x40005E58] == 0  # endpoint tripwire polling
    return visits[SUBMIT]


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
        ('busy USB mutex', USB_MUTEX, OTHER_TASK, 0),
        ('pending ring data', RING_BYTES, 4092, 0),
        ('empty descriptor pool', DESCRIPTOR_LIST, 0, DESCRIPTOR),
        ('active descriptor', DESCRIPTOR + 4, 0x80, 0),
        ('open stock SysEx', 0x405D440C, 0xf0, 0),
        ('busy endpoint', 0x800008F4, DESCRIPTOR, 0),
    ]
    cases = []
    packets = identity_packets(7)
    for name, addr, blocked, ready in states:
        cpu = linked_fixture(image)
        assert receive(cpu, 7) == 0 and receive(cpu, 9) == 0  # first request owns the slot
        write_word(cpu, addr, blocked)
        assert tick(cpu) == 0 and read_word(cpu, addr) == blocked, name
        assert not any(cpu.mem_read(RING_DATA, len(packets))), name
        assert read_word(cpu, USB_MUTEX) == (OTHER_TASK if addr == USB_MUTEX else 0), name
        write_word(cpu, addr, ready)
        assert tick(cpu) == 1 and cpu.mem_read(RING_DATA, len(packets)) == packets, name
        assert read_word(cpu, USB_MUTEX) == 0 and tick(cpu) == 0, name
        cases.append('Defers and then sends once with ' + name)

    cpu = linked_fixture(image)
    assert receive(cpu, 7, port=3) and receive(cpu, 8, command=0x22)
    assert tick(cpu) == 0
    cases.append('DIN and other commands continue through the stock router')

    cpu = linked_fixture(image)
    assert receive(cpu, 7) == 0
    write_word(cpu, USB_MODE, 0)
    assert tick(cpu) == 0
    write_word(cpu, USB_MODE, 1)
    assert tick(cpu) == 0 and receive(cpu, 127) == 0
    write_word(cpu, 0x405D4424, 4092)  # empty ring whose cursor is near the end
    packets = identity_packets(127)
    assert tick(cpu) == 1 and cpu.mem_read(RING_DATA, len(packets)) == packets
    assert read_word(cpu, 0x405D4424) == len(packets)
    cases.append('Discards a pending request when USB is disabled, then wraps an empty ring in one transfer')
    return cases


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run the USB preflight without Python optimization so its checks are enabled.')
    check = verify_linked if sys.argv[1:] == ['--linked'] else verify
    print(json.dumps(check(sys.stdin.buffer.read())))
