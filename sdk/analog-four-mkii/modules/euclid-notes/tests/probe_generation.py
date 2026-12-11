#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Check Scale Loom's generation guards on an exact private A4 emulator build."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

TRACK = 0x4066AC36
STRIDE = 0x3B1
PLAYING = 0x80006A88
RECORDING = 0x4188A49C
STOCK_SHA = '5aea489db3e747547f71d5e08a2d20253149fe6258defad60306402d2fc23cb5'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('stock', 'image', 'boot', 'peek', 'out'):
        parser.add_argument(f'--{name}', type=lambda path: Path(path).resolve(), required=True)
    parser.add_argument('--gate-control', action='store_true')
    parser.add_argument('--rhythm-turns', action='store_true')
    parser.add_argument('--fixed-pitch', action='store_true')
    parser.add_argument('--copy-settings', action='store_true')
    parser.add_argument('--reset-settings', action='store_true')
    parser.add_argument('--groove-controls', action='store_true')
    parser.add_argument('--shape-controls', action='store_true')
    parser.add_argument('--refined-controls', action='store_true')
    parser.add_argument('--audition-controls', action='store_true', help='requires the linked image map beside the image')
    parser.add_argument('--pitch-reroll', action='store_true')
    parser.add_argument('--boot-delay', type=int, default=0, metavar='MILLIONS',
                        help='extra startup instructions before the first panel event')
    args = parser.parse_args()
    if args.boot_delay < 0:
        parser.error('--boot-delay must be nonnegative')
    if args.reset_settings and not args.copy_settings:
        parser.error('--reset-settings requires --copy-settings')
    if args.pitch_reroll and not args.audition_controls:
        parser.error('--pitch-reroll requires --audition-controls')
    repo = Path(__file__).resolve().parents[5]
    if args.out == repo or repo in args.out.parents:
        parser.error('Keep emulator output outside the checkout.')
    if hashlib.sha256(args.stock.read_bytes()).hexdigest() != STOCK_SHA:
        parser.error('Expected the developer’s stock A4 MKII OS 1.56.')
    if args.audition_controls:
        image_map = args.image.with_suffix(args.image.suffix + '.map.json')
        if not image_map.is_file():
            parser.error('Audition checks require the linked image map beside the firmware.')
        pattern_address = int(json.loads(image_map.read_text())['euclid-notes:current_pattern'], 16)
    args.out.mkdir()
    env = dict(os.environ, DTEMU_FW=str(args.stock), DTEMU_A4_STOCK_PROFILE=str(args.stock))

    def drive(name, duration, snapshot, *events):
        output = args.out / f'{name}.snap'
        load = ['--load', snapshot] if snapshot else []
        if args.boot_delay:
            if not snapshot:
                duration += args.boot_delay
            events = [re.sub(r'@(\d+)M', lambda m: f'@{int(m[1]) + args.boot_delay}M', event)
                      for event in events]
        with (args.out / f'{name}.log').open('w') as log:
            # Periodic progress samples can step past a panel event on the same instruction boundary.
            subprocess.run([args.boot, args.image, '--instr', f'{duration}M', '--every', f'{duration}M',
                            '--save', output, *load, *events],
                           check=True, timeout=120, stdout=log, stderr=subprocess.STDOUT,
                           env=dict(env, DTBOOT_END_PNG=str(args.out / f'{name}.png')))
        return output

    def memory(snapshot, address=TRACK, length=6 * STRIDE):
        dump = subprocess.check_output([args.peek, snapshot, 'mem', hex(address), str(length)], text=True, env=env)
        return bytes.fromhex(' '.join(line.split(': ', 1)[1] for line in dump.splitlines()
                                      if re.match(r'^[0-9a-f]{8}: ', line)))

    def notes_page(start, count):
        return [arg for i in range(count) for arg in ('--press', f'NOTE@{start + i * 100}M')]

    if args.audition_controls:
        # Stock Clear Track removes both native trigs and the separate lock bank.
        loom = drive('loom', 3500, None, '--press', 'RECORD@2700M', '--press', 'FUNC@2800M:160M',
                     '--press', 'PLAY@2860M', '--press', 'RECORD@3000M', *notes_page(3100, 3))
        empty_flags = []
    else:
        loom = drive('loom', 3500, None, *notes_page(3100, 3))
        empty_flags = [arg for offset in range(0, 128, 4) for arg in
                       ('--poke', f'{TRACK + offset:x}=00000000')]
    empty = drive('empty', 200, loom, *empty_flags, '--press', 'NOTE@3550M')
    original = memory(empty)
    assert not any(original[i] & 3 for i in range(1, 128, 2))
    lock_flags = original[:1] + bytes([original[1] | 2]) + original[2:4]

    with ThreadPoolExecutor(max_workers=3) as bench:
        success = bench.submit(drive, 'generated', 350, empty, '--turn', '9:4@3800Mx1')
        playing = bench.submit(drive, 'playing', 350, empty, '--press', 'PLAY@3750M', '--turn', '9:4@3850Mx1')
        recording = bench.submit(drive, 'recording', 350, empty, '--press', 'RECORD@3750M', '--turn', '9:4@3850Mx1')
        locked = bench.submit(drive, 'locked', 350, empty, '--poke', f'{TRACK:x}={lock_flags.hex()}', '--turn', '9:4@3800Mx1')
        no_hits = bench.submit(drive, 'no-hits', 550, loom, *empty_flags, '--turn', '2:-16@3550Mx1',
                              '--press', 'NOTE@3700M', '--turn', '9:4@3850Mx1')

    generated = memory(success.result())
    hits = [step for step in range(64) if generated[2 * step + 1] & 1]
    assert hits == [0, 16, 32, 48], hits
    assert generated[STRIDE:] == original[STRIDE:]
    for step in range(64):
        fields = [offset + step for offset in (0x80, 0xc0, 0x100)]
        if step in hits:
            pitch, velocity, gate = (generated[index] for index in fields)
            assert 60 <= pitch <= 71 and pitch % 12 in (0, 2, 4, 5, 7, 9, 11)
            assert (velocity, gate) == (100, 6)
        else:
            assert all(generated[index] == original[index] for index in fields + [2 * step, 2 * step + 1])

    assert int.from_bytes(memory(playing.result(), PLAYING, 4), 'big')
    assert memory(playing.result()) == original
    assert int.from_bytes(memory(recording.result(), RECORDING, 4), 'big')
    assert memory(recording.result()) == original
    assert memory(locked.result()) == lock_flags + original[4:]
    assert memory(no_hits.result()) == original

    retry = drive('retry', 450, recording.result(), '--press', 'RECORD@4120M', '--turn', '9:4@4220Mx1')
    assert not int.from_bytes(memory(retry, RECORDING, 4), 'big')
    assert memory(retry) == generated, 'A refused attempt advanced the note generator'

    occupied = drive('occupied', 350, success.result(), '--turn', '9:4@4150Mx1')
    def assert_pitch_only(before, after):
        steps = [step for step in range(64) if before[step*2+1] & 1]
        changed = {i for i, (a, b) in enumerate(zip(before, after)) if a != b}
        assert changed and changed <= {0x80 + step for step in steps}, changed
        return [after[0x80 + step] for step in steps]

    if args.pitch_reroll:
        rerolled = memory(occupied)
        pitches = assert_pitch_only(generated, rerolled)
        assert all(p in (60,62,64,65,67,69,71) for p in pitches)
        assert all(before != after for before, after in zip((generated[0x80+s] for s in hits), pitches))
        after_reroll = drive('undo-after-reroll', 350, occupied, '--turn', '9:-4@4500Mx1')
        assert not any(memory(after_reroll)[i] & 3 for i in range(1, 128, 2))
        assert memory(after_reroll)[STRIDE:] == generated[STRIDE:]
    else:
        assert memory(occupied) == generated
    if args.audition_controls:
        gen = success.result()
        undone = drive('undone', 400, gen, '--turn', '9:-4@4150Mx1')
        undo_playing = drive('undo-playing', 450, gen, '--press', 'PLAY@4120M', '--turn', '9:-4@4300Mx1')
        undo_recording = drive('undo-recording', 450, gen, '--press', 'RECORD@4120M', '--turn', '9:-4@4300Mx1')
        assert memory(undo_playing) == memory(undo_recording) == generated
        after_stop = drive('undo-after-stop', 600, undo_playing, '--press', 'STOP@4560M', '--turn', '9:-4@4780Mx1')
        allowed = {offset + step for offset in (0x80, 0xc0, 0x100) for step in hits}
        allowed.update(2*step+1 for step in hits)
        for result in (undone, after_stop):
            data = memory(result)
            assert not any(data[i] & 3 for i in range(1, 128, 2))
            assert {i for i, (a, b) in enumerate(zip(data, generated)) if a != b} <= allowed
        replay = drive('regenerate-after-undo', 350, undone, '--turn', '9:4@4550Mx1')
        replayed = memory(replay)
        assert [i for i in range(64) if replayed[2*i+1] & 1] == hits
        assert replayed[STRIDE:] == generated[STRIDE:]
        note_edit = drive('stock-note-edit', 1300, gen, '--press', 'NOTE@4130M', '--press', 'RECORD@4250M',
                          '--press', 'T1@4380M:400M', '--nudge', '0:1@4450Mx5/30M',
                          '--press', 'RECORD@4790M', '--press', 'PERF@4880M', *notes_page(4980, 4))
        note_result = drive('undo-after-note-edit', 350, note_edit, '--turn', '9:-4@5450Mx1')
        assert memory(note_edit)[0x80] != generated[0x80]
        assert memory(note_result) == memory(note_edit)
        lock_edit = drive('stock-lock-edit', 1500, gen, '--press', 'FILTERS@4160M', '--press', 'RECORD@4290M',
                          '--press', 'T1@4430M:400M', '--nudge', '0:-1@4510Mx5/30M',
                          '--press', 'RECORD@4880M', '--press', 'PERF@4980M', *notes_page(5090, 4))
        lock_result = drive('undo-after-lock-edit', 400, lock_edit, '--turn', '9:-4@5650Mx1')
        lock_count = TRACK + 6*STRIDE + 0xe0
        assert memory(gen, lock_count, 4) == bytes(4)
        assert memory(lock_edit) == memory(lock_result) == generated
        assert int.from_bytes(memory(lock_edit, lock_count, 4), 'big') == 1
        assert memory(lock_result, lock_count, 4) == memory(lock_edit, lock_count, 4)
        if args.pitch_reroll:
            for name, edited, clock in (('note', note_result, 5800), ('lock', lock_result, 6050)):
                after = drive(f'reroll-after-{name}-edit', 350, edited, '--turn', f'9:4@{clock}Mx1')
                assert memory(edited) == memory(after)
                assert memory(edited, lock_count, 4) == memory(after, lock_count, 4)
            reroll_playing = drive('reroll-playing', 350, undo_playing, '--turn', '9:4@4600Mx1')
            reroll_recording = drive('reroll-recording', 350, undo_recording, '--turn', '9:4@4600Mx1')
            assert memory(reroll_playing) == memory(reroll_recording) == generated
        other_pattern = drive('away-pattern', 750, gen, '--press', 'BANK_A@4130M', '--press', 'T2@4300M')
        previous_pattern = drive('return-pattern', 1100, other_pattern, '--press', 'BANK_A@4880M',
                                 '--press', 'T1@5020M', '--press', 'PERF@5210M', *notes_page(5320, 4))
        pattern_result = drive('undo-after-pattern', 400, previous_pattern, '--turn', '9:-4@6000Mx1')
        pattern_a = memory(gen, pattern_address, 4)
        assert memory(other_pattern, pattern_address, 4) != pattern_a
        assert memory(previous_pattern, pattern_address, 4) == pattern_a
        assert memory(previous_pattern) == memory(pattern_result) == generated
        if args.pitch_reroll:
            pattern_reroll = drive('reroll-after-pattern', 350, pattern_result, '--turn', '9:4@6420Mx1')
            assert memory(pattern_reroll) == generated
            print('PASS pitch reroll changes only generated pitches and refuses after native edits, pattern changes, or during play/record')
        print('PASS Undo permits audition and retry, and refuses during play/record, after edits and after a pattern switch')
    switched = drive('track-2', 750, success.result(), '--press', 'TRACK2@4090M',
                     '--press', 'PERF@4180M', *notes_page(4280, 4))
    assert memory(switched) == generated
    cleared = drive('stock-cleared', 700, success.result(), '--press', 'RECORD@4120M',
                    '--press', 'FUNC@4190M:160M', '--press', 'PLAY@4250M', '--press', 'RECORD@4400M')
    after_clear = memory(cleared)
    assert not any(after_clear[step*2+1] & 3 for step in range(64))
    assert not int.from_bytes(memory(cleared, RECORDING, 4), 'big')
    assert after_clear[STRIDE:] == generated[STRIDE:]
    if args.gate_control:
        adjusted = drive('gate-edited', 250, empty, '--turn', '7:16@3800Mx1')
        assert memory(adjusted) == original
        longer = memory(drive('three-quarter-gates', 250, adjusted, '--turn', '9:4@4020Mx1'))
        assert longer[STRIDE:] == original[STRIDE:]
        assert [step for step in range(64) if longer[2*step+1] & 1] == hits
        for step in range(64):
            assert longer[0x100+step] == (10 if step in hits else original[0x100+step])
            assert longer[0x80+step] == generated[0x80+step]
            assert longer[0xc0+step] == generated[0xc0+step]
        print('PASS knob H changes the next generated native gates to three quarters of a step')
    if args.rhythm_turns:
        slow = drive('slow-rhythm-turns', 250, loom, *empty_flags,
                     '--turn', '2:4@3550Mx1', '--turn', '3:4@3650Mx1')
        fast = drive('fast-rhythm-turns', 250, slow, '--turn', '2:8@3800Mx1', '--turn', '3:8@3900Mx1')
        assert memory(slow) == original and memory(fast) == original
        quick = memory(drive('generated-fast-rhythm', 400, fast, '--press', 'NOTE@4050M', '--turn', '9:4@4150Mx1'))
        quick_hits = [step for step in range(64) if quick[step*2+1] & 1]
        assert quick_hits == [step for step in range(64) if ((step-5) % 64)*9 % 64 < 9], quick_hits
        assert quick[STRIDE:] == original[STRIDE:]
        print('PASS single and batched HITS/ROT turns generated nine hits rotated by five steps')
    if args.fixed_pitch:
        fixed_result = drive('fixed-pitch', 450, empty, '--turn', '4:4@3750Mx1',
                             '--turn', '8:4@3850Mx1', '--turn', '9:4@3950Mx1')
        fixed = memory(fixed_result)
        assert fixed[STRIDE:] == original[STRIDE:]
        assert [step for step in range(64) if fixed[step*2+1] & 1] == hits
        for step in range(64):
            assert fixed[0x80+step] == (61 if step in hits else original[0x80+step])
            assert fixed[0xc0+step] == generated[0xc0+step]
            assert fixed[0x100+step] == generated[0x100+step]
        if args.pitch_reroll:
            assert memory(drive('reroll-fixed', 350, fixed_result, '--turn', '9:4@4250Mx1')) == fixed
        print('PASS FIXED mode writes MIDI 61 on every hit with the planned velocity and gate length')
    if args.copy_settings:
        source = drive('copy-source', 600, loom, '--turn', '2:4@3550Mx1', '--turn', '3:4@3650Mx1',
                       '--press', 'NOTE@3750M', '--turn', '7:16@3830Mx1', '--turn', '4:4@3910Mx1',
                       '--turn', '8:4@3990Mx1')
        baseline = memory(loom)
        assert memory(source) == baseline
        copied = drive('settings-copied', 850, source, '--press', 'TRACK2@4150M',
                       '--press', 'PERF@4250M', *notes_page(4350, 4), '--turn', '1:4@4770Mx1')
        assert memory(copied) == baseline, 'Copy changed native pattern data'
        # T2's track record has an odd stride. Clear its flags via the stock panel.
        dest = drive('copy-clear-track', 700, copied, '--press', 'RECORD@5020M',
                     '--press', 'FUNC@5090M:160M', '--press', 'PLAY@5150M', '--press', 'RECORD@5300M')
        cleared_data = memory(dest)
        assert cleared_data[:STRIDE] == baseline[:STRIDE] and cleared_data[2*STRIDE:] == baseline[2*STRIDE:]
        copy_result = drive('copy-generate', 400, dest, '--turn', '9:4@5720Mx1')
        after = memory(copy_result)
        track = after[STRIDE:2*STRIDE]
        hit_steps = [step for step in range(64) if track[step*2+1] & 1]
        assert hit_steps == [step for step in range(64) if ((step-1)%64)*5%64 < 5], hit_steps
        assert all((track[0x80+step],track[0xc0+step],track[0x100+step]) == (61,100,10) for step in hit_steps)
        assert after[:STRIDE] == baseline[:STRIDE] and after[2*STRIDE:] == baseline[2*STRIDE:]
        print('PASS Copy preserves all native trigs and transfers T1 rhythm, fixed pitch and gates to T2')
        if args.reset_settings:
            reset = drive('settings-reset', 250, copy_result, '--turn', '3:4@6130Mx1')
            assert memory(reset) == after, 'Reset changed native trigs'
            reset_clear = drive('reset-clear-track', 700, reset, '--press', 'RECORD@6370M',
                                '--press', 'FUNC@6440M:160M', '--press', 'PLAY@6500M', '--press', 'RECORD@6650M')
            regenerated = memory(drive('reset-generate', 400, reset_clear, '--turn', '9:4@7100Mx1'))
            track = regenerated[STRIDE:2*STRIDE]
            hit_steps = [step for step in range(64) if track[step*2+1] & 1]
            assert hit_steps == [0, 16, 32, 48], hit_steps
            assert all(track[0x80+step] in (60,62,64,65,67,69,71) for step in hit_steps)
            assert all((track[0xc0+step],track[0x100+step]) == (100,6) for step in hit_steps)
            assert regenerated[:STRIDE] == baseline[:STRIDE] and regenerated[2*STRIDE:] == baseline[2*STRIDE:]
            print('PASS Reset preserves native trigs and restores default rhythm, scale, velocity and gates')
    if args.groove_controls:
        groove = drive('accent-and-hold', 400, loom, *empty_flags,
                       '--turn', '0:4@3550Mx1', '--turn', '4:4@3650Mx1')
        assert memory(groove) == original
        def groove_result(random):
            events = ['--turn', '2:4@4050Mx1'] if random else []
            fields = memory(drive('random-accent' if random else 'groove-generated', 500, groove,
                                  '--press', 'NOTE@3970M', *events, '--turn', '9:4@4190Mx1'))
            assert fields[STRIDE:] == original[STRIDE:]
            assert [step for step in range(64) if fields[step*2+1] & 1] == hits
            assert [fields[0x80+step] for step in hits] == [generated[0x80+hits[i//2*2]] for i in range(4)]
            assert all(fields[0x100+step] == 6 for step in hits)
            velocities = [fields[0xc0+step] for step in hits]
            if random:
                assert all(80 <= v <= 120 for v in velocities)
                if not (args.shape_controls or args.refined_controls):
                    assert velocities[1::2] == [120,120]
            else:
                assert velocities == [100,124,100,124]
        groove_result(False)
        groove_result(True)
        print('PASS pitch-hold pairs, accented native velocities and randomized velocity bounds')
    if args.refined_controls:
        controls = drive('refined-controls', 800, loom, *empty_flags, '--turn', '0:4@3550Mx1',
                         '--turn', '1:-16@3650Mx1', '--turn', '1:-16@3750Mx1',
                         '--press', 'NOTE@4050M', '--turn', '8:16@4150Mx1')
        assert memory(controls) == original
        refined_result = drive('refined-generated', 500, controls, '--turn', '9:4@4450Mx1')
        result = memory(refined_result)
        assert result[STRIDE:] == original[STRIDE:]
        assert [i for i in range(64) if result[2*i+1] & 1] == hits
        assert [result[0xc0+i] for i in hits] == [100,108,100,108]
        pitches = [result[0x80+i] for i in hits]
        assert all(p in (60,62,64,65,67,69,71) for p in pitches)
        assert all(1 <= abs(a-b) <= 4 for a,b in zip(pitches,pitches[1:]))
        if args.audition_controls:
            assert abs(pitches[-1]-pitches[0]) <= 4
            print('PASS JUMP limits the last-to-first interval on native trigs')
        if args.pitch_reroll:
            adjusted = drive('reroll-adjusted-settings', 1000, refined_result, '--press', 'PERF@4850M',
                             *notes_page(4960, 3), '--turn', '4:4@5270Mx1', '--turn', '2:-16@5380Mx1',
                             '--press', 'NOTE@5500M', '--turn', '9:4@5610Mx1')
            new_pitches = assert_pitch_only(result, memory(adjusted))
            assert new_pitches[:2] == [new_pitches[0]]*2 and new_pitches[2:] == [new_pitches[2]]*2
            assert 1 <= abs(new_pitches[0] - new_pitches[2]) <= 4
            assert all(p in (60,62,64,65,67,69,71) for p in new_pitches)
            print('PASS reroll honors HOLD and loop JUMP while retaining the existing rhythm and accents')
        print('PASS accelerated STR writes eight-point accents and JUMP samples distinct nearby scale notes')

        # Use the stock Scale menu to shorten T1, then grow it back to 64.
        length_menu = drive('length-menu', 1600, loom, '--turn', '2:16@3550Mx1', '--turn', '2:16@3650Mx1',
                            '--turn', '3:16@3750Mx1', '--turn', '3:16@3850Mx1', '--turn', '3:16@3950Mx1',
                            '--turn', '3:12@4050Mx1', '--turn', '3:4@4150Mx1',
                            '--press', 'FUNC@4350M:130M', '--press', 'PAGE@4400M', '--press', 'T8@4600M')
        short_preview = drive('short-preview', 1500, length_menu, '--press', 'RIGHT@5150M',
                              '--press', 'DOWN@5280M', '--press', 'DOWN@5410M', '--press', 'DOWN@5540M',
                              '--press', 'LEFT@5670M', '--press', 'T8@5800M', '--press', 'NO@5930M')
        short_result = drive('short-generated', 850, short_preview, '--press', 'RECORD@6650M',
                             '--press', 'FUNC@6750M:160M', '--press', 'PLAY@6810M', '--press', 'RECORD@6950M',
                             '--press', 'NOTE@7100M', '--turn', '9:4@7230Mx1')
        expanded = drive('expanded-length', 1650, short_result, '--press', 'FUNC@7500M:130M', '--press', 'PAGE@7550M',
                         '--press', 'RIGHT@7700M', '--press', 'UP@7830M', '--press', 'UP@7960M', '--press', 'UP@8090M',
                         '--press', 'LEFT@8220M', '--press', 'T16@8350M', '--press', 'NO@8490M')
        expanded_menu = drive('expanded-menu', 1150, expanded, '--press', 'PERF@9150M', *notes_page(9300, 3),
                              '--press', 'FUNC@9850M:130M', '--press', 'PAGE@9900M')
        restored = drive('restored-preview', 850, expanded_menu, '--press', 'RIGHT@10300M', '--press', 'UP@10430M',
                         '--press', 'LEFT@10560M', '--press', 'T16@10690M', '--press', 'NO@10820M')
        restored_result = drive('restored-generated', 900, restored, '--press', 'RECORD@11150M',
                                '--press', 'FUNC@11250M:160M', '--press', 'PLAY@11310M', '--press', 'RECORD@11450M',
                                '--press', 'NOTE@11600M', '--turn', '9:4@11730Mx1')
        for before, after, steps, pulses, rotation in (
                (short_preview, short_result, 8, 8, 7), (restored, restored_result, 64, 20, 31)):
            track = memory(after)
            written = [i for i in range(64) if track[2*i+1] & 1]
            expected = [i for i in range(steps) if ((i-rotation) % steps)*pulses % steps < pulses]
            assert written == expected, (steps, written, expected)
            assert track[STRIDE:] == memory(before)[STRIDE:]
        print('PASS native generation fits eight steps and restores 20 hits at rotation 31 on 64 steps')
    elif args.shape_controls:
        controls = drive('shape-controls', 800, loom, *empty_flags, '--turn', '0:4@3550Mx1',
                         '--turn', '1:-16@3650Mx1', '--turn', '1:-16@3750Mx1',
                         '--turn', '1:-16@3850Mx1', '--turn', '1:-16@3950Mx1',
                         '--press', 'NOTE@4050M', '--turn', '8:4@4150Mx1')
        assert memory(controls) == original
        result = memory(drive('shape-generated', 500, controls, '--turn', '9:4@4450Mx1'))
        assert result[STRIDE:] == original[STRIDE:]
        assert [i for i in range(64) if result[2*i+1] & 1] == hits
        assert [result[0xc0+i] for i in hits] == [100,108,100,108]
        pitches = [result[0x80+i] for i in hits]
        assert all(p in (60,62,64,65,67,69,71) for p in pitches)
        assert all(abs(a-b) <= 1 for a,b in zip(pitches,pitches[1:]))
        assert any(abs(generated[0x80+b]-generated[0x80+a])>1 for a,b in zip(hits,hits[1:]))
        print('PASS LOOM STR and VARY JUMP write eight-point accents and limit scale pitch jumps to one semitone')
    print('PASS hits, untouched rests and tracks, play/record/occupied/lock/zero-hit guards, and reproducible retry')
    print('Review the VARY status captures, including track-2.png and stock-cleared.png, in the output directory.')


if __name__ == '__main__':
    main()
