#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Private OS 1.54 fragment probe; never boot or flash a unit.

Usage: python3 -B FILE --main /private/MAIN.raw --report /private/result.json
Only hashes and observations are written to the report. Firmware stays local.
This verifies the chosen caller/append fragment, not sequencer or UI behavior.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct
from test_note_bridge import NoteBridge, Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, reg
from test_velocity import expected as reference_velocity


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--main', type=Path, required=True)
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    raw = args.main.read_bytes()
    # The reviewed OS 1.54 MAIN identity from the machine profile, not stock bytes.
    if hashlib.sha256(raw).hexdigest() != '5c58bf9e3949ef09977c5fc007a61e8d026931f67f1621238379dfb8ee4d31a2':
        raise SystemExit('Refusing an unknown MAIN image.')
    site = json.loads((root / 'build.json').read_text())['releases']['1.54']['sites'][0]
    offset = int(site['addr'], 0) - 0x40000400
    if hashlib.sha256(raw[offset:offset + site['len']]).hexdigest() != site['stockSha256']:
        raise SystemExit('Refusing a MAIN whose note-stage guard differs from OS 1.54.')
    if Uc is None:
        raise SystemExit('Unicorn is required.')
    NoteBridge.setUpClass()
    records = []
    try:
        for track in range(8):
            for destination, amount in ((0, -8192), (21, -8192), (41, 0), (41, -8192), (42, 0)):
                for patched in (False, True):
                    cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
                    cpu.ctl_set_cpu_model(reg.UC_CPU_M68K_CFV4E)
                    for address, size in ((0x100000, 0x10000), (0x200000, 0x4000),
                                          (0x300000, 0x1000), (0x40000000, 0x300000),
                                          (0x421b6000, 0x1000), (0x421c9000, 0x1000),
                                          (0x421f4000, 0x2000)):
                        cpu.mem_map(address, size)
                    cpu.mem_write(0x40000400, raw)
                    cpu.mem_write(0x100000, NoteBridge.code)
                    if patched:
                        # Authored absolute JSR to the compiled module, same operation as build.json.
                        cpu.mem_write(int(site['addr'], 0), b'\x4e\xb9' + struct.pack('>I', NoteBridge.entry))
                    cpu.mem_write(0x421c9188 + 106 * track + 8, struct.pack('>H', destination << 8))
                    cpu.mem_write(0x421f4bac + 80 * track, struct.pack('>i', amount))
                    cpu.mem_write(0x300000 + 31, b'\x64')
                    sp, channel = 0x203000, 3  # Same channel for every track, deliberately.
                    cpu.mem_write(sp + 55, bytes([0x90 | channel]))
                    cpu.reg_write(reg.UC_M68K_REG_SR, 0x2000)
                    cpu.reg_write(reg.UC_M68K_REG_A7, sp)
                    cpu.reg_write(reg.UC_M68K_REG_A2, 0x300000)
                    cpu.reg_write(reg.UC_M68K_REG_D2, track)
                    cpu.reg_write(reg.UC_M68K_REG_D7, 60)
                    cpu.emu_start(0x400e198e, 0x400e19ac, count=10000)
                    expected_velocity = (64 if destination == 42 else 50 if destination == 41 and amount else 100) if patched else 100
                    observed = bytes(cpu.mem_read(0x421b6620, 4))
                    expected = bytes([3, 0x90 | channel, 60, expected_velocity])
                    if observed != expected or cpu.reg_read(reg.UC_M68K_REG_A7) != sp:
                        raise AssertionError(f'Caller/append fragment mismatch, track {track}, destination {destination}, patched {patched}')
                    records.append({'track': track, 'destination': destination, 'offset': amount,
                                    'patched': patched, 'velocity': expected_velocity})
        # Cross-check layout against the stock producer, not a mirrored fixture
        # address. Run only its final application fragment with a supplied wave.
        # No numerical correctness claim for stock EMAC arithmetic is made here.
        cpu.mem_write(0x10fe00, bytes.fromhex('a93c00000020'))  # authored MOVE.L #32,MACSR
        cpu.reg_write(reg.UC_M68K_REG_A7, sp)
        cpu.emu_start(0x10fe00, 0x10fe06, count=10)
        cpu.mem_write(0x421c9190, struct.pack('>H', 41 << 8))
        cpu.mem_write(0x421c9198, struct.pack('>H', 0x6000))
        cpu.reg_write(reg.UC_M68K_REG_A3, 0x421c9190)
        cpu.reg_write(reg.UC_M68K_REG_A2, 0x421f4bb4)
        cpu.reg_write(reg.UC_M68K_REG_D0, 0x40000000)
        cpu.emu_start(0x400ed6dc, 0x400ed732, count=100)
        destination, produced = struct.unpack('>ii', cpu.mem_read(0x421f4ba8, 8))
        if destination != 41 or not 0 < produced <= 16384:
            raise AssertionError('The stock LFO producer did not write the expected output record')
        cpu.mem_write(0x421b6620, b'\x00')
        cpu.reg_write(reg.UC_M68K_REG_A2, 0x300000)
        cpu.reg_write(reg.UC_M68K_REG_D2, 0)
        cpu.reg_write(reg.UC_M68K_REG_D7, 60)
        cpu.emu_start(0x400e198e, 0x400e19ac, count=10000)
        produced_velocity = cpu.mem_read(0x421b6623, 1)[0]
        if produced_velocity != reference_velocity(41, 100, produced):
            raise AssertionError('The bridge did not read the field written by the stock LFO producer')
        layout = {'stockOutputRecordRead': True, 'producedOffset': produced,
                  'velocity': produced_velocity, 'numericalEmacQualification': False}
    finally:
        NoteBridge.doClassCleanups()
    source = {str(path.relative_to(root)): hashlib.sha256(path.read_bytes()).hexdigest()
              for path in sorted((root / 'src').glob('*')) if path.is_file()}
    result = {'schemaVersion': 1, 'kind': 'synthetic-stock-fragment', 'firmware': '1.54',
              'mainSha256': hashlib.sha256(raw).hexdigest(), 'sourceFilesSha256': source,
              'casesPassed': len(records), 'cases': records, 'producerLayoutProbe': layout,
              'limits': ['No firmware boot or sequencer run.', 'LFO output is supplied synthetically.',
                         'No destination UI, hardware, timing or persistence evidence.']}
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(result, indent=2) + '\n')
    print(f'{len(records)} private caller/append cases and stock producer layout probe passed. No hardware qualification.')


if __name__ == '__main__':
    main()
