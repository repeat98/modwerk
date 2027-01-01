# SPDX-License-Identifier: GPL-3.0-or-later
"""Digitakt II procedure, with a simulated link only."""
import importlib.util
import json
from pathlib import Path
import struct
import tempfile
import unittest
from unittest.mock import patch


def script(name):
    path = Path(__file__).resolve().parents[2] / 'scripts' / ('digitakt-ii-' + name + '.py')
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


bench = script('bench')
emu = script('rehearse')


class Bench(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def test_artifacts(self):
        module = 'test'
        data = b'MWRM' + bytes(24) + bytes.fromhex(bench.sha(module.encode())[:8]) + b'payload'
        self.assertIn('module', bench.target(data, bench.sha(data), module, None))
        for bad in (data[:32], b'MWRE' + data[4:]):
            with self.assertRaises(ValueError):
                bench.target(bad, bench.sha(bad), module, None)
        with self.assertRaises(ValueError):
            bench.target(data, bench.sha(data), 'other', None)
        with patch.object(bench.link, 'ramboot_args'):
            digest = bench.sha(b'linked')
            receipt = dict(sha256=digest, run=dict(bytes=10, crc32='12345678'), files=['digitakt-ii-test.elemod'])
            self.assertEqual(bench.target(b'linked', digest, module, receipt)['run'], receipt['run'])
            with self.assertRaises(ValueError):
                bench.target(b'linked', digest, 'other', receipt)
            with self.assertRaises(ValueError):
                bench.target(b'other', digest, module, receipt)
            with self.assertRaises(ValueError):
                bench.target(b'linked', digest, module, dict(receipt, sha256='wrong'))

    def test_saved_set_and_pagination(self):
        state = (4 << 8) | 2
        ids = [0] * 20
        ids[12], ids[16:19] = 3, [0x12345678, 42, state]
        rows = [struct.pack('>IBBxx16s', i, i != 3, i != 3, bytes([i + 1])*16) for i in range(4)]

        def page(command, first, port):
            self.assertEqual(command, 'set')
            return bench.link.pack7(struct.pack('>II', 4, state) + b''.join(rows[first:first+3]))

        h = dict(phase=0, known=True, active=bytes(32))
        with patch.object(bench.link, 'ok', side_effect=page), patch.object(bench.link, 'hello', return_value=h), \
                patch.object(bench.link, 'ask_ident_once', return_value=ids):
            initial = bench.inventory({})
            self.assertEqual(len(initial['modules']), 4)
            self.assertFalse(initial['modules']['00000003']['live'])
            with self.assertRaises(ValueError):
                bench.inventory(dict(run=dict(crc32='00000000', bytes=42)))
            rows[3] = rows[1]
            with self.assertRaises(ValueError):
                bench.inventory({})
            h['phase'] = 5
            with self.assertRaises(ValueError):
                bench.inventory({})

    def test_measurement(self):
        raw = [40, 55, 60, 12, 9000, 100, 200, 566667, 750, 0]
        def read(*_):
            return 0, 0, 0, b''.join(bench.link.u32(n) for n in raw)
        with patch.object(bench.link, 'exchange', side_effect=read):
            self.assertEqual(bench.headroom(bench.sample(None))['freeCycles'], 100000)
            raw[7] += 1
            with self.assertRaises(ValueError):
                bench.headroom(bench.sample(None))
            raw[8] = 749
            with self.assertRaises(ValueError):
                bench.sample(None)

    def test_repeated_window_is_not_a_soak(self):
        row = dict(windows=3, frames=2250, dspPeak=5, cpuPeak=7)
        with patch.object(bench.link, 'MidiLine'), patch.object(bench.time, 'sleep'), \
                patch.object(bench, 'sample', return_value=row):
            with self.assertRaisesRegex(ValueError, 'stalled'):
                bench.monitor(1, self.root / 'samples')

    def test_trial_uses_current_loader_session_and_undoes_only_its_transaction(self):
        before = dict(phase=0, last=41, session=b's')
        running = dict(phase=5, current=42, session=b's', active=bytes.fromhex(bench.sha(b'pkg')))
        with patch.object(bench.link, 'ask_ident_once', return_value=[0]*20), \
                patch.object(bench.link, 'hello', side_effect=[before, running, running, running]), \
                patch.object(bench.link, 'stage_and_publish', return_value=(42, b's')) as stage, \
                patch.object(bench.link, 'submit') as submit:
            with bench.trial(b'pkg'):
                stage.assert_called_once_with(b'pkg', b's', 42, before, bench.PORT)
            self.assertEqual([c.args[:2] for c in submit.call_args_list],
                             [('enter', 0), ('rollback', 42), ('leave', 42)])

    def test_undo_own_trial_even_when_the_check_raises(self):
        h = dict(current=1, session=b's', phase=5, active=bytes.fromhex(bench.sha(b'pkg')))
        with patch.object(bench.link, 'ask_ident_once', return_value=[0]*20), \
                patch.object(bench.link, 'hello', return_value=h), patch.object(bench.link, 'load', return_value=(1, b's')), \
                patch.object(bench.link, 'submit') as submit:
            with self.assertRaises(RuntimeError), bench.trial(b'pkg'):
                raise RuntimeError('failed measurement')
            self.assertEqual([c.args[0] for c in submit.call_args_list], ['enter', 'rollback', 'leave'])
            submit.reset_mock()
            with self.assertRaises(ValueError), bench.trial(b'pkg'):
                h['current'] = 2
            submit.assert_not_called()

    def test_rehearsal(self):
        log = ('ready_at=123\nend cf_icount=456 error=None\nframes=1 audio_seconds=0.1\n'
               'dsp_busy max=42 frames_never_idle=0\nnonzero_replies=1 missing_blocks=0 halted=None\n')
        audio = self.root / 'render.wav.q31'
        audio.write_bytes(bytes(8))
        self.assertEqual(emu.verify(log, audio, {}), 1)
        with self.assertRaises(ValueError):
            emu.verify(log, audio, dict(audible=True))
        for fault in ['frames_never_idle', 'missing_blocks']:
            with self.assertRaises(ValueError):
                emu.verify(log.replace(fault + '=0', fault + '=1'), audio, {})
        for op in ['frame:../../escape', 'save:prior', 'down:2,turn:3', 'wait:123456']:
            with self.assertRaises(ValueError):
                emu.actions(dict(actions=[op, 'frame:check'], frameSha256='0'*64))
    def test_trial_refuses_active_panel(self):
        with patch.object(bench.link, 'ask_ident_once', return_value=[1]*20), patch.object(bench.link, 'load') as load:
            with self.assertRaisesRegex(ValueError, 'Panel active'), bench.trial(b'pkg'):
                self.fail('unexpected install')
            load.assert_not_called()

    def test_pcm_size_counts_blocks(self):
        log = ('ready_at=123\nend cf_icount=456 error=None\nframes=1 audio_seconds=0.1\n'
               'dsp_busy max=42 frames_never_idle=0\nnonzero_replies=1 missing_blocks=0 halted=None\n')
        audio = self.root / 'render.wav.q31'
        audio.write_bytes(bytes(256))
        self.assertEqual(emu.verify_render(log, audio, {}), 1)
        audio.write_bytes(bytes(248))
        with self.assertRaises(ValueError):
            emu.verify_render(log, audio, {})

    def test_no_trig_after_lost_identity_or_changed_screen(self):
        case = {'auditionScreen': {'sha256': 'x' * 64}}
        with patch.object(bench.link, 'ok') as key, patch.object(bench.link, 'ask_ident_once', return_value=None):
            with self.assertRaisesRegex(ValueError, 'identity lost'):
                bench.audition(1, case, self.root)
            key.assert_not_called()
        ident = [0] * 20
        ident[4] = 1
        with patch.object(bench.link, 'ok') as key, patch.object(bench.link, 'ask_ident_once', return_value=ident), \
                patch.object(bench.link, 'screen', return_value=bytes(1024)):
            with self.assertRaisesRegex(ValueError, 'Unexpected panel'):
                bench.audition(1, case, self.root)
            key.assert_not_called()
