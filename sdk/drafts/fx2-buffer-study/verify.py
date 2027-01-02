#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Offline FX2 placement experiment. No edits to firmware, packages or board policy."""
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
SDK = ROOT / 'sdk'
MACHINE = SDK / 'machines/octatrack'
ELEK = MACHINE / 'elekloader'
ADAPTER = MACHINE / 'module-adapters'
sys.path[:0] = [str(p) for p in (ELEK, ADAPTER, SDK / 'tests', SDK / 'octatrack/tools')]
import build_core as base
import dsp_gate as gate
import dsp_packages
import resident_dsp
import resident_source
import test_resident_placement as placement

# One contiguous area in each core's own boot-clear range.
HEAD = (0x30000, 0x38000)
WORDS = (72, 16)
END = (0x38000, 0x40000)
RING = 15870


def share_write(source):
    """Move BASE into private P, sharing the slot-record writer's value assembly."""
    dispatch = '        cmp     #<7,a\n        beq     setbase\n'
    branch = '        bra     coldops\n'
    slot = 'mwslotop:\n'
    value = '        move    a1,r1\n        move    x:(r0+7),a\n'
    for marker in (dispatch, branch, slot, '; BASE (7)', '; PEEK (8)'):
        if source.count(marker) != 1:
            raise ValueError(f'Review the receiver at {marker!r}')
    start, stop = source.index('; BASE (7)'), source.index('; PEEK (8)')
    handler = source[start:stop]
    prefix, shared = handler.split(value)
    if source[source.index(slot):start].count(value + shared) != 1:
        raise ValueError('BASE and slot writes no longer end the same way')
    source = source[:start] + source[stop:]
    source = source.replace(dispatch, '').replace(branch, dispatch + branch)
    return source.replace(slot, prefix + '        bra     storevalue\n' + slot).replace(
        value + shared, 'storevalue:\n' + value + shared, 1)


def measure(work):
    os.environ['ELEKLOADER_DSP_ASM'] = str(gate.tool('dsp_asm'))
    base.firmware_codec.use_elekloader()
    from elekloader.sdk import build
    ob = dsp_packages.Octabam(str(SDK / 'octabam'))
    loader = resident_source.load_loader()
    payloads = json.loads(loader.METADATA.read_text())['payloads']
    assert sorted((p['tag'], p['core']) for p in payloads) == [('A', 0), ('B', 1)]
    for payload in payloads:
        tag, core = payload['tag'], payload['core']
        hooks = resident_dsp.place_resident(ob, tag, payload['effectEnd'], str(work),
                                            dsp_packages.assemble, resident_dsp.ALLOWED[tag])
        control = resident_dsp.receiver_control(hooks)
        reset = resident_dsp.receiver_reset(hooks)

        def place(source):
            def render(table, cold):
                # Long operands, only their widths matter for sizing.
                return loader.receiver_source(source, (0x700, 0x701), table, tag=tag, ids=base.FX_IDS,
                                              hook_control=control, hook_reset=reset, cold=cold)
            code, labels, table, window = loader.place_receiver(
                lambda path: build.dsp_assemble(path, str(work)), work, tag,
                render, payload['sharedEnd'], hooks['origin'])
            if core == 0:
                packets(work, payload['sharedEnd'], code, labels, table, window)
            return len(window), table - loader.SAVED

        original = loader.RECEIVER.read_text()
        old, before = place(original)
        size, after = place(share_write(original)) if core == 0 else (old, before)
        stop = loader.WINDOW[tag] + size
        start = END[core] - WORDS[core]
        print(f'{tag} receiver {old} -> {size}, P arena {before} -> {after}, '
              f'gap before {start:#x} = {start - stop} words', flush=True)
        assert loader.WINDOW[tag] + loader.WINDOW_WORDS == END[core]
        assert HEAD[core] + 0x4000 + RING <= loader.WINDOW[tag]
        assert stop <= start and after >= max(p['words'] for p in payload['packages'])
        assert after >= 1602
    loader.private_source_directory.cleanup()


def planner(work):
    packages = json.loads((ROOT / 'src/engine/assets/octatrack-module-packages.json').read_text())
    fx = next(p for p in packages['packages'] if p['id'] == 'everb')
    digest = hashlib.sha256((ROOT / 'public' / fx['path']).read_bytes()).digest()
    assert digest.hex() == fx['sha256'] and fx['buffer'] == RING and fx['cyclesKind'] == 'executed'
    for name, text in placement.generated().items():
        (work / name).write_text(text)
    header = [f'#define RING {RING}u', 'static unsigned char digest[] = {' + ','.join(map(str, digest)) + '};']
    for name, locations in [('original', HEAD), ('proposed', [e - n for e, n in zip(END, WORDS)])]:
        spans = [f'{{{addr},{WORDS[c]},{c},MW_HOOK_X}}' for c, addr in enumerate(locations)]
        header.append('static const struct mw_hook_span ' + name + '[] = {' + ','.join(spans) + '};')
    (work / 'fixture.h').write_text('\n'.join(header) + '\n')
    runtime, policy = ADAPTER / 'resident-runtime', ADAPTER / 'controller-policy'
    exe = work / 'placement'
    subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', '-pedantic',
                    f'-DMODWERK_FX_IDS={base.FX_IDS}', *['-I' + str(d) for d in (work, ELEK, runtime, policy)],
                    work / 'buffers.c', runtime / 'stock_hooks.c', runtime / 'stock_hook_resources.c',
                    policy / 'controller_policy.c', HERE / 'placement.c', '-o', exe], check=True)
    subprocess.run([exe], check=True)
    cost = (7 * fx['cycles'] + 3) // 4
    for extra in (0, base.STOCK_CYCLES[4]):
        total = 4 * (cost + extra)
        print(f'4 x {cost} plus 4 x {extra} FX1 = {total}, '
              f'cycles left A/B {[budget - total for budget in base.DSP_ALLOWANCE]}')


DEAR = (0, 100, 90, 127, 127, 127, 64, 127, 1, 64, 64)
N = 40960


def voice(i):
    rows = {0: DEAR, 720: (127, 95, 50, 16, 95, 120, 26, 0, 0, 100, 30), 1470: DEAR}
    return gate.Instance(gate.burst(N // 2, N, amp=0.46, seed=10 + i),
                         gate.tone(173 + 50 * i, 0.18, N), rows=rows,
                         split=(0, 1, 5, 15)[i % 4], core=i // 4)


def canaries(asm, core):
    # dsp_host separates X and Y. Model the physical alias by putting markers in Y.
    # Run each address map as core 0 so -dumpy reads that map.
    start, stop, n = HEAD[core], END[core], WORDS[core]
    dump = asm.work / 'markers.bin'
    inst = voice(2)
    reference = gate.run(asm, [inst]).outputs[0]
    assert len(reference[0]) == N and any(reference[0][N // 2:])
    for seed in (0x123400, 0x654300):
        head = [seed + i for i in range(n)]
        tail = [seed + i for i in range(0x4000 - RING)]
        records = [(gate.Y, start, head), (gate.Y, start + RING, tail),
                   (gate.Y, start + 0x4000 + RING, tail)]
        image = asm.image(extra=records, x={0x256: start})
        for frames in (128 * gate.FRAMES, N):
            test = inst if frames == N else gate.Instance(inst.left[:frames], inst.right[:frames], knobs=DEAR)
            run = gate.run(asm, [test], image=image, extra=['-dumpy', f'{start:x},{stop:x},{dump}'])
            y = list(struct.unpack('<32768I', dump.read_bytes()))
            assert y[:n] != head
            if frames == 128 * gate.FRAMES:
                assert not any(y[:RING])
            else:
                assert run.outputs[0] == reference
            assert y[RING:0x4000] == tail and y[0x4000 + RING:] == tail
    print(f'{start:#x} old head overwritten, key bus and both block tails intact, audio identical')


def stress(asm):
    def image(head):
        return asm.image(x={0x256: 0x4000, 0x258: 0x8000, 0x25a: head, 0x25c: head + 0x4000})
    insts = [voice(i) for i in range(8)]

    def run(group):
        out = gate.run(asm, group, image=image(HEAD[0]), image_b=image(HEAD[1]),
                       dirty=0x5a, guard=RING, extra=['-guard-shared'])
        assert out.stdout.count('stray write regions') == len(group), out.stdout[-1500:]
        assert not any(out.clobbers) and not any(out.stray), out.stdout[-1500:]
        return out

    full = run(insts)
    assert full.layout == [(i // 4, i % 4) for i in range(8)]
    for i, inst in enumerate(insts):
        if full.harness_word(i):
            quiet = [x if k == i else gate.Instance([0] * N, rows=x.rows, split=x.split, core=x.core)
                     for k, x in enumerate(insts)]
            expected = run(quiet).outputs[i]
        else:
            expected = run([inst]).outputs[0]
        assert len(expected[0]) == N and any(expected[0][N // 2:]) and full.outputs[i] == expected, i
    print(f'8 voices over {N} frames, isolation matched, peak instructions/sample {full.meters}')


def packets(work, origin, code, labels, table, window):
    """Call the whole resident frame entry, including its first-frame window copy."""
    wrapper = gate.assemble(f"""init:
        rts
proc:
        move    #>$1000,r6
        move    #>${origin + labels['frame']:x},r1
        nop
        jsr     (r1)
        rts
""", work, name='entry')
    program = code + [0] * (table - len(window)) + window
    dump = work / 'packet.bin'
    for op, address, count in [(7, 0x255, 8), (12, 0x7fb0, 64)]:
        for index in (0, count - 1, count):
            packet = [0x4c44, 1, op, 0, index, 0xabcd, 0, 0x32] + [0] * 56
            packet[3] = (-sum(packet)) & 0xffff
            image = wrapper.image(extra=[(gate.P, origin, program), (gate.X, 0x1320, packet)])
            gate.run(wrapper, [gate.Instance([0] * 16)], image=image,
                     extra=['-dumpy', f'0,8000,@{dump}'])
            x = struct.unpack('<32768I', dump.read_bytes())
            assert x[0x1320] == 0, (op, index, 'unconsumed')
            writes = [i for i in range(count + 1) if x[address + i] == 0x32abcd]
            assert writes == ([index] if index < count else []), (op, index, writes)
    print(f'BASE and SLOT boundary writes and refusals passed ({len(window)} window words)')


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Run with Python assertions enabled')
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        measure(work)
        planner(work)
        asm = gate.assemble(SDK / 'octatrack/modules/everb/everb.asm', work, name='everb')
        for core in (0, 1):
            canaries(asm, core)
        stress(asm)
