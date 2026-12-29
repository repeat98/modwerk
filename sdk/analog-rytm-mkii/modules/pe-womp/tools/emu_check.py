#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""PE WOMP in rytm-emu (emulator only: its cost counts instructions, not the unit's stalls).

    python3 -B tools/emu_check.py IMAGE.syx [--emu DIR] [--voices N] [--wav OUT.wav]   (OUT: the 12-channel USB audio)

IMAGE must be built on the Modwerk base's digital voices. In a scratch folder it boots IMAGE on a blank card, chooses
PE WOMP by MIDI (CC 15 on each track's channel) on N tracks with one physical voice each (BD, SD, RS, BT, LT, MT, CH,
CY), sets every knob to its dearest end, plays a note on each track twice a second, and reads:

  select   choosing the machine plays nothing until a note
  sound    the notes reach the voices' USB audio channels
  meter    the render's cost per block from the base's mw_voice_meter (all N voices together)
"""
import array
import os
import pathlib
import subprocess
import sys
import tempfile
import wave

BLOCK_TICKS = 88000
SLOT = 38
CHANNELS = [0, 1, 2, 4, 5, 6, 8, 10]        # BD SD RS BT LT MT CH CY: one physical voice each


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    image = pathlib.Path(sys.argv[1]).resolve()
    arg = lambda name, d: sys.argv[sys.argv.index(name) + 1] if name in sys.argv else d
    emu = pathlib.Path(arg('--emu', '~/.cache/modwerk-upstream/rytm-emu')).expanduser() / 'target' / 'release'
    voices = int(arg('--voices', '1'))
    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        card = str(tmp / 'card.img')
        env = dict(os.environ, DTEMU_FW=str(image))

        def boot(*args):
            return subprocess.run([str(emu / 'dtboot'), str(image), '--every', '999G', '--card', card, *args],
                                  capture_output=True, text=True, env=env)

        def press(key, at):
            return ['--press', f'{key}@{at}M:12M']

        def midi(hexs, at):
            return ['--usb-midi', f'{hexs}@{at}M']

        def peek(snap, addr, n):
            out = subprocess.run([str(emu / 'dtpeek'), str(snap), 'mem', f'{addr:x}', str(n)],
                                 capture_output=True, text=True, env=env).stdout
            return bytes.fromhex(''.join(line.split(':', 1)[1] for line in out.splitlines() if ':' in line))

        def word(snap, addr):
            return int.from_bytes(peek(snap, addr, 4), 'big')

        def find(snap, hexstr):
            out = subprocess.run([str(emu / 'dtpeek'), str(snap), 'find', hexstr],
                                 capture_output=True, text=True, env=env).stdout.split()
            return int(out[0], 16) if out and all(c in '0123456789abcdef' for c in out[0]) else None

        # Format the card and dismiss the notices (as BD ANALOG's emu_check does), then choose PE WOMP and set the
        # knobs by MIDI: CC 15 the machine, CC 7 + sound index each knob (every knob at its dearest: DEC, DEP, DLY, ATK, SNP and GLT 127).
        boot('--instr', '9G', '--card-save', *press('YES', 3900), *press('NO', 6001), *press('NO', 6503))
        setup, at = [], 12000
        for ch in CHANNELS[:voices]:
            setup += midi('b%x0f%02x' % (ch, SLOT), at)
            at += 40
            for cc, v in ((18, 127), (19, 127), (20, 127), (21, 127), (22, 127), (23, 127), (16, 100)):
                setup += midi('b%x%02x%02x' % (ch, cc, v), at)
                at += 10
        sel = tmp / 'sel.snap'
        boot('--instr', '14G', *press('NO', 9201), *press('NO', 10001), *press('NO', 10801), *press('NO', 11601),
             *setup, '--save', str(sel))
        results = []
        def voices_peak(path):
            # the USB audio stream: MAIN L/R, then the eight voices
            with wave.open(str(path)) as w:
                n, a = w.getnchannels(), array.array('h', w.readframes(w.getnframes()))
            return max((max((abs(v) for v in a[c::n]), default=0) for c in range(2, 10)), default=0)

        wav0 = tmp / 'sel.wav'
        boot('--load', str(sel), '--instr', '14500M', '--usb-wav', str(wav0))
        quiet = voices_peak(wav0)
        results.append(('select', quiet < 300, f'peak {quiet} of 32767 before any note'))

        notes = []
        for k in range(6):
            t = 14600 + 500 * k
            for ch in CHANNELS[:voices]:
                notes += midi('9%x%02x7f' % (ch, 48 + 5 * k), t)
                notes += midi('8%x%02x00' % (ch, 48 + 5 * k), t + 200)
        wav = pathlib.Path(arg('--wav', str(tmp / 'play.wav')))
        play = tmp / 'play.snap'
        r = boot('--load', str(sel), '--instr', '17700M', *notes, '--usb-wav', str(wav), '--save', str(play))
        peak = voices_peak(wav)
        results.append(('sound', peak > 1000 and 'fault' not in r.stdout.lower(), f'peak {peak} of 32767 on the voices'))

        meter = find(play, 'ab0cc0de')
        if meter is not None:
            at = meter + 4 + 12 * (SLOT - 34)
            n, ticks, top = (word(play, at + 4 * i) for i in range(3))
            results.append(('meter', n > 0, f'{n} blocks, mean {ticks / max(n, 1) / BLOCK_TICKS:.1%}, '
                                            f'dearest {top / BLOCK_TICKS:.1%} of a block, {voices} voice(s)'))
        else:
            results.append(('meter', False, 'mw_voice_meter not found'))

    for name, ok, note in results:
        print(f'{"PASS" if ok else "FAIL"}  {name:8s} {note}')
    sys.exit(0 if all(ok for _, ok, _ in results) else 1)


if __name__ == '__main__':
    main()
