#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Private full-image panel regression; requires reviewed, patched digiemu.

Uses native panel events and read-only parameter/text inspection, never parameter
injection. All firmware, snapshots, cards, reports and PNGs stay in --out, which
must be new and outside the repository. This is not hardware qualification.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

REVISION = 'c1b5735835923e328f8b4950d6ba927875e5b669'
ROOT = Path(__file__).resolve().parents[4]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--emulator', type=Path, required=True)
    parser.add_argument('--firmware', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    emulator, firmware, out = (p.resolve() for p in (args.emulator, args.firmware, args.out))
    if out.exists() or out.is_relative_to(ROOT):
        parser.error('--out must be new and outside the repository')
    env = {**os.environ, 'GIT_CONFIG_GLOBAL': os.devnull, 'GIT_CONFIG_NOSYSTEM': '1', 'GIT_TERMINAL_PROMPT': '0'}
    revision = subprocess.check_output(['git', '-C', str(emulator), 'rev-parse', 'HEAD'], env=env, text=True).strip()
    if revision != REVISION or subprocess.check_output(['git', '-C', str(emulator), 'status', '--porcelain', '--untracked-files=no'], env=env):
        parser.error('use the clean reviewed digiemu revision ' + REVISION)
    sys.path.insert(0, str(emulator))
    from emu.bootstrap import first_run
    from emu.fwcheck import prepare
    from emu.fwcompare import parse_script
    from emu.panel import png_bytes, read
    from emu.session import Session, run_script
    from unicorn import UcError, m68k_const as reg

    out.mkdir(mode=0o700, parents=True)
    os.environ['DIGIEMU_DEVICES'] = str(emulator / 'devices')
    paths, _device = prepare(str(firmware), str(out))
    first_run(paths, options={'ddr': 128 * 1024 * 1024},
              progress=lambda e: print(e.text, flush=True) if e.kind == 'done' else None)
    os.environ.update(paths.env())
    session = Session(paths.gui, paths.syx, audio=False, hle=False, ddr=128 * 1024 * 1024)
    card = session.ev.get('esdhc').card
    if not card.path or Path(card.path).resolve() != Path(paths.card).resolve():
        session.close()
        raise AssertionError('The session did not bind its private namespace card')
    rows, frames, texts = [], [], []
    def destinations():
        return [int.from_bytes(session.m.uc.mem_read(0x421c9190 + 106 * t, 2), 'big') >> 8 for t in range(8)]
    initial = destinations()
    def latch(uc, address, size, data):
        frame = read(session.m, session.profile.fb_front)
        if frame is not None:
            frames.append((session.now_ms(), frame))
    def text_call(uc, address, size, data):
        sp = uc.reg_read(reg.UC_M68K_REG_A7)
        pointer = int.from_bytes(uc.mem_read(sp + 36, 4), 'big')
        try:
            text = bytes(uc.mem_read(pointer, 8)).split(b'\0')[0].decode('ascii')
        except (UnicodeDecodeError, UcError):
            return
        if text in ('VEL', 'REL', 'ABS', 'ERR'):
            texts.append(text)
    session.at(session.profile.panel_diff, latch)
    session.at(0x400c29f4, text_call)
    # Encoder units are digiemu's units, not a physical detent count. The
    # stock chooser applies fine resolution and acceleration: verify readback.
    plan = ('wait 500\npress TRK\ntap 9\nrelease TRK\ntap LFO\ntap D\n'
            + 'turn D 8 650\n' * 10
            + 'snap absolute-chooser\ntap D\nwait 650\nsnap absolute-compact\n'
            + 'tap D\n' + 'turn D -1 650\n' * 3
            + 'snap relative-chooser\ntap D\nwait 650\nsnap relative-compact\n'
            + 'press TRK\ntap 10\nrelease TRK\nsnap other-midi-track\n'
            + 'press TRK\ntap 1\nrelease TRK\ntap LFO\nsnap audio-lfo\n')
    try:
        for step in parse_script(plan):
            if step[0] == 'tap' and step[1] == 'D':
                texts.clear()
            for label, ms in run_script(session, [step]):
                values = destinations()
                if label == 'relative-chooser':
                    # Reopening the chooser resets stock's fine-turn accumulator.
                    # Seek with bounded real events, never by writing the value.
                    for _ in range(32):
                        if values[0] == 41:
                            break
                        if values[0] != 42:
                            raise AssertionError('The chooser skipped relative mode')
                        session.turn(session.encoder('D'), -1, after_ms=650)
                        values = destinations()
                    ms = session.ms
                if label.startswith('absolute-') and values[0] != 42:
                    raise AssertionError('Native encoder events did not select slot 42')
                if label.startswith('relative-') and values[0] != 41:
                    raise AssertionError('Native encoder events did not select slot 41')
                if values[1:] != initial[1:]:
                    raise AssertionError('Another MIDI track destination changed')
                if label.endswith('-compact'):
                    mode = 'ABS' if label.startswith('absolute-') else 'REL'
                    if 'VEL' not in texts or mode not in texts or 'ERR' in texts:
                        raise AssertionError('Wrong native MIDI compact label: ' + repr(texts))
                candidates = [(t, f) for t, f in frames if ms - 250 <= t <= ms + .001]
                frame = max(candidates, key=lambda x: sum(b.bit_count() for b in x[1]))[1] if candidates else session.screen_at(ms)
                if frame is None:
                    raise AssertionError('No native LCD frame')
                png = png_bytes(frame, scale=6)
                (out / (label + '.png')).write_bytes(png)
                rows.append({'capture': label, 'destinations': values, 'pngSha256': hashlib.sha256(png).hexdigest()})
            if session.halted:
                raise RuntimeError(session.halted)
        report = {'firmwareSha256': hashlib.sha256(firmware.read_bytes()).hexdigest(),
                  'emulatorRevision': revision, 'hle': False, 'hardware': False,
                  'plan': plan, 'inputs': session.inputs, 'checks': rows,
                  'limitations': ['No live MIDI, timing, persistence or hardware qualification.']}
        (out / 'panel-report.json').write_text(json.dumps(report, indent=2) + '\n')
        print('Native chooser/compact-label regression passed. No hardware qualification.')
    finally:
        session.close()


if __name__ == '__main__':
    main()
