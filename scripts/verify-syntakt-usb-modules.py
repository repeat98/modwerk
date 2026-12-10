# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the linked MWT1 image through its USB and +Drive paths."""
from collections import Counter
from hashlib import sha256
from importlib import import_module
import json
from pathlib import Path
import struct
import sys

from unicorn import UC_HOOK_CODE
from unicorn.m68k_const import UC_M68K_REG_A7, UC_M68K_REG_D0, UC_M68K_REG_PC, UC_M68K_REG_SR

stock = import_module('verify-syntakt-usb')
linked = import_module('verify-syntakt-usb-identity')


def pack7(raw):
    packed = bytearray()
    for at in range(0, len(raw), 7):
        group = raw[at:at + 7]
        packed.append(sum(0x40 >> i for i, b in enumerate(group) if b & 0x80))
        packed.extend(b & 0x7f for b in group)
    return packed


def unpack7(packed):
    return bytes(b | (0x80 if mask & (0x40 >> k) else 0)
                 for at in range(0, len(packed), 8)
                 for mask in [packed[at]]
                 for k, b in enumerate(packed[at + 1:at + 8]))


class ModuleProbe:
    def __init__(self, image, card):
        self.cpu = linked.linked_fixture(image)
        self.seq = 0
        self.reads = []
        self.writes = []
        for at, size in [(0x43bd8000, 0x1000), (0x444ba000, 0x1000), (0x47ff8000, 0x6000),
                         (0xfc070000, 0x9000)]:
            self.cpu.mem_map(at, size)
        stock.write_word(self.cpu, 0x444ba6fc, 1)
        stock.write_word(self.cpu, 0x444ba720, 0x400000)
        stock.write_word(self.cpu, 0xfc07000c, 0x12345678)

        def mmc(machine, pc, _size, _context):
            if pc not in (0x4010f612, 0x4010f7f8):
                return
            sp = machine.reg_read(UC_M68K_REG_A7)
            end, lba, length, buf = struct.unpack('>4I', machine.mem_read(sp, 16))
            assert length == 512 and buf % 16 == 0
            assert 0x02400000 <= lba * 512 < 0x03400000
            assert machine.reg_read(UC_M68K_REG_SR) & 0x0700 == 0
            if pc == 0x4010f612:
                self.reads.append(lba)
                machine.mem_write(buf, card.get(lba, bytes(length)))
            else:
                self.writes.append(lba)
                card[lba] = bytes(machine.mem_read(buf, length))
            machine.reg_write(UC_M68K_REG_A7, sp + 4)
            machine.reg_write(UC_M68K_REG_D0, 0)
            machine.reg_write(UC_M68K_REG_PC, end)

        self.cpu.hook_add(UC_HOOK_CODE, mmc, begin=0x4010f612, end=0x4010f7f8)

    def tick(self):
        return linked.tick(self.cpu, 6_000_000)

    def request(self, command, payload=b'', port=stock.USB_PORT):
        self.seq = (self.seq + 1) & 0x7f
        message = b'\xf0\x7dMWL\x01' + bytes([self.seq, command]) + payload + b'\xf7'
        buf = stock.STACK + 0x100
        self.cpu.mem_write(buf, bytes(message))
        visits = Counter()
        assert linked.run(self.cpu, 0x40103a4c, [buf, len(message), port], visits, limit=10000) == stock.RETURN
        if port != stock.USB_PORT:
            assert visits[0x40104cb6] == 1
            assert self.tick() == 0
            return None
        assert visits[0x40104cb6] == 0
        assert self.tick() == 1
        packets = bytes(self.cpu.mem_read(stock.RING_DATA, stock.read_word(self.cpu, stock.RING_BYTES)))
        reply = bytes(b for i in range(0, len(packets), 4)
                      for b in packets[i + 1:i + 1 + (3 if packets[i] == 4 else packets[i] - 4)])
        assert reply[:8] == message[:7] + bytes([command | 0x40]) and reply[-1] == 0xf7
        # A USB transfer completion retires the descriptor and ring bytes.
        for addr in [stock.RING_BYTES, 0x405d4424, 0x800008f0, 0x800008f4]:
            stock.write_word(self.cpu, addr, 0)
        self.cpu.mem_write(stock.DESCRIPTOR, bytes(64))
        stock.write_word(self.cpu, stock.DESCRIPTOR_LIST, stock.DESCRIPTOR)
        return reply[8], reply[9:-1]

    def frame(self, cmd, tx=0, session=bytes(32), body=b''):
        frame = b'MWUP' + struct.pack('>HHII', 1, cmd, tx, len(body)) + session + body
        group = lambda n: bytes((n >> (7 * i)) & 127 for i in range(5))
        for at in range(0, len(frame), 96):
            assert self.request(0x31, group(at) + pack7(frame[at:at + 96])) == (0, b'')
        status, payload = self.request(0x32, group(len(frame)))
        raw = unpack7(payload)
        assert status == 0 and len(raw) == 144 and raw[:4] == b'MWUR'
        return raw

    def command(self, cmd, tx=0, session=bytes(32), body=b'', result=0):
        reply = self.frame(cmd, tx, session, body)
        assert struct.unpack_from('>I', reply, 16)[0] == result, (cmd, reply[16:32].hex())
        return reply

    def trial(self, package, result=0):
        hello = self.command(0)
        tx = struct.unpack_from('>I', hello, 32)[0] + 1
        session, base = hello[80:112], hello[48:80]
        status, saved = self.request(0x34)
        assert status == 0
        baseline = unpack7(saved)[8:]
        bundle = b'MWMS' + struct.pack('>HHII', 1, 1, 84 + ((len(package) + 3) & ~3), 0)
        bundle += base + baseline + struct.pack('>I', len(package)) + package + bytes((-len(package)) % 4)
        self.command(1, session=session)
        self.command(2, tx, session, base + sha256(bundle).digest() + hello[28:32] + struct.pack('>I', len(bundle)))
        self.command(3, tx, session, bytes(4) + bundle)
        self.command(4, tx, session, result=result)
        if result == 0:
            self.command(5, tx, session)
        return tx, session

    def diag(self):
        status, payload = self.request(0x22)
        assert status == 0
        return struct.unpack('>4I', unpack7(payload))


def verify_module_probe(image, package, base_sha):
    card = {}
    probe = ModuleProbe(image, card)
    assert probe.request(1) == (0, b'\x16\x01\x2aMWT1')
    assert probe.request(0x22, port=3) is None
    assert probe.diag() == (1, 0, 0, 0) and len(probe.reads) == 2 and not probe.writes
    hello = probe.command(0)
    assert hello[48:80].hex() == base_sha
    session = hello[80:112]
    stock.write_word(probe.cpu, 0x43bd8424, 1)
    probe.command(1, session=session, result=2)
    stock.write_word(probe.cpu, 0x43bd8424, 0)
    tx, session = probe.trial(package[:-1] + bytes([package[-1] ^ 1]), result=9)
    probe.command(9, tx, session)
    assert not probe.writes

    tx, session = probe.trial(package)
    probe.command(9, tx, session)
    assert probe.diag()[2] > 0 and not probe.writes
    probe.command(1, session=session)
    probe.command(7, tx, session)
    probe.command(9, tx, session)
    value = probe.diag()[2]
    assert value == probe.diag()[2] and not probe.writes

    tx, session = probe.trial(package)
    probe.command(6, tx, session)
    probe.command(9, tx, session)
    assert [lba * 512 for lba in probe.writes] == [0x02400000, 0x02bffe00]
    boot = ModuleProbe(image, card)
    status, generation, value, pending = boot.diag()
    assert (status, generation, pending) == (0, 1, 0) and not boot.writes
    assert boot.diag()[2] > value
    return ['Linked MWT1 uses the stock task and USB send path',
            'DIN passes through; native transport state refuses a playing upload',
            'Altered module refused; RAM Trial and Undo write no sectors',
            'Keep writes only the first bank and its commit; reboot restores and runs the same probe']


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('Run the linked MWT1 verification without Python optimization.')
    image = sys.stdin.buffer.read()
    print(json.dumps(verify_module_probe(image, Path(sys.argv[1]).read_bytes(), sys.argv[2])))
