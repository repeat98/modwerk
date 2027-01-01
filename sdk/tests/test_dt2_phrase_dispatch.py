# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the ColdFire entry guards without stock firmware or an attached unit."""
from itertools import product
from pathlib import Path
import json
import re
import shutil
import subprocess
import tempfile
import unittest

DT2 = Path(__file__).resolve().parents[1] / 'machines/digitakt-ii'
ASM = DT2 / 'elekloader/modwerk'


def dispatch(file, entry, grid, linked, usb, midi_linked=False, midi_usb=False):
    """Walk only the instructions before the saved-register frame or stock path."""
    source = (ASM / file).read_text()
    macro = re.search(r'\.macro\s+IF_NO_PHRASE target(.*?)\.endm', source, re.S)
    if macro:
        source = re.sub(r'(?m)^\s*IF_NO_PHRASE (\w+)$',
                        lambda m: macro[1].replace(r'\target', m[1]), source)
    lines = [line.strip() for line in re.sub(r'/\*.*?\*/', '', source, flags=re.S).splitlines()
             if line.strip()]
    pc = lines.index(entry + ':') + 1
    table = {'ev_seq_grid': grid, 'ev_seq_audio_phrase': linked, 'ev_seq_midi_phrase': midi_linked}
    events = json.loads((DT2 / 'events.json').read_text())['events']
    index = {e['event']: e['index'] for e in events}
    # loader.c starts site rows after four core events.
    rows = {4 * (index['ev_seq_audio_phrase'] - 4): usb, 4 * (index['ev_seq_midi_phrase'] - 4): midi_usb}
    stack, a0, zero = [], 'caller', None
    for _ in range(40):
        line = lines[pc]
        pc += 1
        if line.endswith(':'):
            continue
        op, arg = line.split(None, 1)
        if op == 'tst.l':
            zero = not (rows[a0] if arg == '(%a0)' else table[arg])
        elif op in ('beq.s', 'bne.s'):
            if zero == (op == 'beq.s'):
                pc = lines.index('1:', pc) + 1 if arg == '1f' else lines.index(arg + ':') + 1
        elif line.split() == ['move.l', '%a0,-(%sp)']:
            stack.append(a0)
        elif line.split() == ['movea.l', '(%sp)+,%a0']:
            a0 = stack.pop()  # MOVEA preserves the flags from TST.
        elif op == 'movea.l':
            a0 = int(re.fullmatch(r'modwerk_runtime_event_row\+(\d+),%a0', arg)[1])
        elif (op, arg) in [('lea', '-16(%sp),%sp'), ('move.l', '%d0,-(%sp)'),
                            ('jmp', '0x400d8204'), ('jsr', '0x4013a98c')]:
            if stack or a0 != 'caller':
                raise AssertionError('unbalanced guard')
            return op == 'lea'
        else:
            raise AssertionError(line)
    raise AssertionError('guard did not terminate')


class PhraseDispatch(unittest.TestCase):
    def test_entry_points(self):
        for grid, linked, usb in product((False, True), repeat=3):
            for file, entry in [('seq-note-entry.s', 'core_seq_note_step'),
                                ('seq-note-entry.s', 'step_empty'),
                                ('seq-phrase-entry.s', 'core_seq_phrase_submit')]:
                with self.subTest(entry=entry, grid=grid, linked=linked, usb=usb):
                    self.assertEqual(dispatch(file, entry, grid, linked, usb),
                                     linked or usb or (grid and entry == 'core_seq_note_step'))

    def test_midi_entry_points(self):
        for audio, linked, usb in product((False, True), repeat=3):
            for file, entry, wants_audio in [('seq-note-entry.s', 'core_seq_midi_step', False),
                                             ('seq-phrase-entry.s', 'core_seq_phrase_submit', True)]:
                with self.subTest(entry=entry, audio=audio, linked=linked, usb=usb):
                    self.assertEqual(dispatch(file, entry, True, False, audio, linked, usb),
                                     linked or usb or (audio and wants_audio))


class MidiPhrase(unittest.TestCase):
    def test_host(self):
        compiler = shutil.which('cc') or shutil.which('gcc') or shutil.which('clang')
        if not compiler:
            self.skipTest('no host C compiler')
        with tempfile.TemporaryDirectory() as folder:
            program = Path(folder) / 'seq-midi'
            subprocess.run([compiler, '-std=gnu11', '-Wall', '-Wextra', '-Werror', '-DDT2_SEQ_MIDI_HOST',
                            '-I', str(DT2 / 'include'), str(ASM / 'tests/seq-midi-test.c'), str(ASM / 'seq-midi.c'),
                            '-o', str(program)], check=True)
            subprocess.run([str(program)], check=True)

    def test_key_note_host(self):
        compiler = shutil.which('cc') or shutil.which('gcc') or shutil.which('clang')
        if not compiler:
            self.skipTest('no host C compiler')
        with tempfile.TemporaryDirectory() as folder:
            program = Path(folder) / 'key-note'
            subprocess.run([compiler, '-std=gnu11', '-Wall', '-Wextra', '-Werror', '-DDT2_KEY_NOTE_HOST',
                            str(ASM / 'tests/key-note-test.c'), str(ASM / 'key-note.c'), '-o', str(program)], check=True)
            subprocess.run([str(program)], check=True)


if __name__ == '__main__':
    unittest.main()
