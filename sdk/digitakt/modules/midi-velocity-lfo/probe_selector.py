#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Private OS 1.54 selector-fragment regression, not a boot or hardware test.

The stock allocator is replaced by a bounded synthetic heap. All metadata,
parameter-map initialization, vector/list construction and chooser stepping
run from the developer's image. No stock bytes/tables are saved or printed.
"""
import argparse
import hashlib
import json
from pathlib import Path
import struct
from test_selector_bridge import SelectorBridge as Bridge, reg
from unicorn import UC_HOOK_CODE

ROOT = Path(__file__).resolve().parent
MAIN_SHA256 = '5c58bf9e3949ef09977c5fc007a61e8d026931f67f1621238379dfb8ee4d31a2'


def word(cpu, address):
    return struct.unpack('>I', cpu.mem_read(address, 4))[0]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--main', type=Path, required=True)
    parser.add_argument('--report', type=Path, required=True)
    args = parser.parse_args()
    raw = args.main.read_bytes()
    if hashlib.sha256(raw).hexdigest() != MAIN_SHA256:
        raise SystemExit('Refusing an unknown MAIN image.')
    build = json.loads((ROOT / 'build.json').read_text())
    sites = [s for s in build['releases']['1.54']['sites'] if s['target'] != 'mvl_note_hook']
    for site in sites:
        offset = int(site['addr'], 0) - 0x40000400
        if hashlib.sha256(raw[offset:offset + site['len']]).hexdigest() != site['stockSha256']:
            raise SystemExit('Refusing a mismatched selector patch guard.')
    Bridge.setUpClass()
    try:
        def machine(patched):
            cpu = Bridge.cpu()
            cpu.mem_write(0x40000400, raw)
            if patched:
                for site in sites:
                    pointer = struct.pack('>I', Bridge.symbols[site['target']])
                    data = pointer if site['op'] == 'ptr' else bytes.fromhex('4ef9') + pointer
                    data += bytes.fromhex('4e71') * ((site['len'] - len(data)) // 2)
                    cpu.mem_write(int(site['addr'], 0), data)
            # OS allocator boundary only: real vector/string operations run.
            heap = [0x304000]
            cpu.mem_write(0x400d43a8, bytes.fromhex('4e75'))
            cpu.mem_write(0x400d43b4, bytes.fromhex('4e75'))
            def alloc(uc, address, size, data):
                n = word(uc, uc.reg_read(reg.UC_M68K_REG_A7) + 4)
                pointer = heap[0]
                heap[0] += (n + 15) & ~15
                if not n or heap[0] >= 0x30f000:
                    raise AssertionError('Synthetic heap exhausted or invalid allocation')
                uc.reg_write(reg.UC_M68K_REG_D0, pointer)
            cpu.hook_add(UC_HOOK_CODE, alloc, begin=0x400d43a8, end=0x400d43a8)
            Bridge.call(cpu, 0x40078b20)  # real stock parameter-map initialization
            # A minimal parameter context with stock audio/MIDI mapping methods.
            cpu.mem_write(0x300100, struct.pack('>I', 0x300200))
            return cpu

        def options(cpu, midi):
            # Stock thunks remove their context argument before mapping the slot.
            cpu.mem_write(0x300250, struct.pack('>I', 0x4000f4ea if midi else 0x4000f3e4))
            Bridge.call(cpu, 0x40011348, 0x300100, 0x0e00, a0=0x300300)
            vector = word(cpu, 0x300300)
            begin, end = struct.unpack('>II', cpu.mem_read(vector, 8))
            if end < begin or (end - begin) % 4 or end - begin > 53 * 4:
                raise AssertionError('Invalid stock destination vector')
            return list(struct.unpack('>' + 'I' * ((end - begin) // 4), cpu.mem_read(begin, end - begin)))

        stock, patched = machine(False), machine(True)
        stock_midi, new_midi = options(stock, True), options(patched, True)
        if [x for x in new_midi if x not in (164, 165)] != stock_midi:
            raise AssertionError('The module changed stock MIDI destinations/order')
        if new_midi.count(164) != 1 or new_midi.count(165) != 1 or new_midi[-2:] != [164, 165]:
            raise AssertionError('The two velocity rows are missing, duplicated or out of order')
        if options(stock, False) != options(patched, False):
            raise AssertionError('The module changed audio-track destinations')
        # Every previously valid slot/id/flags lookup must remain identical.
        for slot in (*range(41), *range(43, 56)):
            if Bridge.call(stock, 0x40078fa6, slot) != Bridge.call(patched, 0x40078fa6, slot):
                raise AssertionError('A stock MIDI slot changed its mapping')
        for ui_id in (*range(164), 166, 0xffffffff):
            for address in (0x40078d80, 0x400790ea):
                if Bridge.call(stock, address, ui_id) != Bridge.call(patched, address, ui_id):
                    raise AssertionError('A stock parameter id changed its slot or flags')
        # Restore the MIDI context after the audio exclusion check.
        patched.mem_write(0x300250, struct.pack('>I', 0x4000f4ea))
        stock.mem_write(0x300250, struct.pack('>I', 0x4000f4ea))
        # This stock predicate returns an 8-bit bool; upper D0 is not part of its ABI.
        for slot in (41, 42):
            if Bridge.call(stock, 0x40011910, 0x300100, 55, slot << 8) & 0xff:
                raise AssertionError('The proposed destination slot was not unused in stock')
            if (Bridge.call(patched, 0x40011910, 0x300100, 55, slot << 8) & 0xff) != 1:
                raise AssertionError('Stock destination validation rejected a new mode')
        # Use the actual MIDI writer and reader, not a guessed legacy codec.
        # Compare whole decoded records, including invalid-byte delegation.
        project_cases = 0
        for slot in (*range(44), 127, 255):
            raw = bytearray(struct.pack('>53H', *(((i * 3 + 7) % 128) << 8 for i in range(53))) + bytes(6))
            raw[8:10] = struct.pack('>H', slot << 8)
            stock.mem_write(0x304000, bytes(raw))
            stock.mem_write(0x304200, bytes(108))
            if Bridge.call(stock, 0x4007a122, 0x304200, 0x304000) != 1:
                raise AssertionError('The real MIDI writer rejected the synthetic record')
            blob = bytes(stock.mem_read(0x304200, 108))
            stock.mem_write(0x304400, bytes(112))
            patched.mem_write(0x304200, blob)
            patched.mem_write(0x304600, bytes(112))
            if Bridge.call(stock, 0x4007a0c2, 0x304400, 0x304200) != 1 or Bridge.call(patched, 0x4007a0c2, 0x304600, 0x304200) != 1:
                raise AssertionError('The real MIDI reader rejected the saved record')
            before = bytes(stock.mem_read(0x304400, 112))
            after = bytes(patched.mem_read(0x304600, 112))
            expected = bytearray(before)
            if slot in (41, 42):
                if before[8:10] != bytes(2):
                    raise AssertionError('Stock removal does not fall back to NONE')
                expected[8:10] = struct.pack('>H', slot << 8)
            if after != bytes(expected):
                raise AssertionError('The MIDI project reader changed unrelated fields')
            project_cases += 1
        steps = []
        for current, delta, expected in ((32, 1, 41), (41, 1, 42), (42, -1, 41),
                                         (41, -1, 32), (42, 1, 42), (0, -1, 0),
                                         (32, 8, 42), (42, -8, 26)):
            value = Bridge.call(patched, 0x400119aa, 0x300100, current << 8,
                                (delta << 8) & 0xffffffff, 0x0e00)
            if value != expected << 8:
                raise AssertionError(f'Unexpected chooser step {current}/{delta}: {value >> 8}')
            steps.append({'from': current, 'delta': delta, 'to': expected})
        # Real stock string construction/destruction, with the synthetic heap.
        rows = []
        for ui_id, label in ((164, 'VEL REL'), (165, 'VEL ABS')):
            patched.mem_write(0x300500, struct.pack('>II', 0, ui_id))
            Bridge.call(patched, 'mvl_destination_row', 0x300600, 0x300500, a0=0x300400)
            pointer = word(patched, 0x300400)
            text = bytes(patched.mem_read(pointer, 8)).split(b'\0')[0].decode('ascii')
            if text != label:
                raise AssertionError('The stock string constructor did not produce the row label')
            Bridge.call(patched, 0x40179470, 0x300400)
            rows.append(label)
        # Execute the actual MIDI callback registration, not the separate audio
        # callback. Capture authored two-row drawing at stock ABI boundaries.
        patched.emu_start(0x40152d12, 0x40152d1e, count=10)
        callback = word(patched, 0x4197d3c8)
        if callback != Bridge.symbols['mvl_destination_label']:
            raise AssertionError('The compact-label callback was not registered')
        patched.mem_write(0x400c29f4, bytes.fromhex('4e75'))
        patched.mem_write(0x400c19b2, bytes.fromhex('4e75'))
        labels = []
        def text_call(uc, address, size, data):
            sp = uc.reg_read(reg.UC_M68K_REG_A7)
            argv = struct.unpack('>9I', uc.mem_read(sp + 4, 36))
            if argv[0] != 0x300900 or argv[2] != 18 or argv[3] not in (22, 30) or argv[4:6] != (1, 0):
                raise AssertionError('The label adapter changed MIDI text coordinates/flags')
            labels.append(bytes(uc.mem_read(argv[8], 8)).split(b'\0')[0].decode('ascii'))
        patched.hook_add(UC_HOOK_CODE, text_call, begin=0x400c29f4, end=0x400c29f4)
        for track in range(8, 16):
            patched.mem_write(0x4197c6b4, struct.pack('>I', track))
            for slot, label in ((41, 'VEL REL'), (42, 'VEL ABS')):
                Bridge.call(patched, callback, 0x300800, slot << 8, 0x300900, 10, 20)
                if labels[-2:] != ['VEL', label.split()[1]]:
                    raise AssertionError('The MIDI text-call setup received the wrong two-row label')
        source = hashlib.sha256()
        for path in sorted((ROOT / 'src').glob('*')):
            source.update(path.name.encode() + b'\0' + path.read_bytes())
        receipt = {'moduleVersion': '0.1.0-experimental', 'mainSha256': MAIN_SHA256,
                   'authoredSourceSha256': source.hexdigest(),
                   'stockMidiChoicesPreserved': True, 'audioChoicesUnchanged': True,
                   'stockDestinationValidationPassed': True, 'midiProjectRoundTrips': project_cases,
                   'newChoices': rows, 'stockChooserSteps': steps, 'compactLabelTextCallsPassed': len(labels),
                   'limitations': ['Synthetic allocator and minimal parameter contexts.',
                                   'No boot, rendered panel, actual encoder events, project save/reload or hardware evidence.']}
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(receipt, indent=2) + '\n')
        args.report.chmod(0o600)
        print('Private stock selector list, lookup, chooser-step and string-construction probes passed. No hardware qualification.')
    finally:
        Bridge.doClassCleanups()


if __name__ == '__main__':
    main()
