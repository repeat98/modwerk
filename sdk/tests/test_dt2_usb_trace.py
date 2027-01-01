# SPDX-License-Identifier: GPL-3.0-or-later
"""Synthetic MIDI and audio only. Never open a host device."""
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'machines/digitakt-ii/tools'))
import dt2_audio
import dt2_link as link
import dt2_usb_trace as usb


class TraceTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / 'dt2-usb.json'

    def test_ident_counters_and_no_extra_requests(self):
        sent = []
        counts = iter([100, 118])

        def reply():
            return (sent[-1][:7] + bytes([0x41, 0]) + link.u32(1) + link.u32(next(counts))
                    + b'private-payload' + bytes([247]))

        line = SimpleNamespace(drain=lambda: None, send=sent.append, poll=reply)
        with usb.observe(self.path):
            link.exchange(line, 'ident')
            link.exchange(line, 'ident')
        self.assertEqual(len(sent), 2)
        doc = json.loads(self.path.read_text())
        self.assertEqual([x['received'] for x in doc['identities']], [100, 118])
        self.assertEqual(doc['identities'][-1]['unaccounted'], 17)
        self.assertNotIn('private-payload', self.path.read_text())
        with self.assertRaises(FileExistsError), usb.observe(self.path):
            self.fail('previous trace overwritten')

    def test_midi_timeout_precedes_close_even_when_audio_continues(self):
        class Input:
            def __init__(self, **kwargs):
                self.push = kwargs['callback']

            def __enter__(self):
                self.push(bytes(8192), 2048, None, None)
                return self

            def stop(self):
                self.push(bytes(8192), 2048, None, None)

            def __exit__(self, *exc):
                pass

        device = dict(name='Digitakt II', max_input_channels=2, default_samplerate=48000)
        sd = SimpleNamespace(RawInputStream=Input, query_devices=lambda: [device])
        line = SimpleNamespace(drain=lambda: None, send=lambda _: None)
        wav = self.path.with_suffix('.wav')
        with patch.dict(sys.modules, sounddevice=sd), self.assertRaises(link.LinkError):
            with usb.observe(self.path) as trace, dt2_audio.capture(wav, 3, trace):
                link.exchange(line, 'load', timeout=0)
        self.assertIsNone(link.exchange_observer.get())
        self.assertFalse(wav.exists())
        self.assertTrue(wav.with_suffix('.partial.wav').exists())
        doc = json.loads(self.path.read_text())
        events = doc['events']
        self.assertEqual([e['phase'] for e in events], [
            'opening', 'started', 'send', 'timeout', 'stopRequested', 'stopped', 'closed'])
        self.assertEqual(events[4]['frames'], 2048)
        self.assertEqual(doc['inputFrames'], 4096)
        self.assertEqual(doc['failure'], 'LinkError')

    def test_bounded_history_and_first_audio_warning(self):
        with usb.observe(self.path) as trace:
            trace.callback(128, True)
            trace.mark('started')
            first = trace.first_warning
            for i in range(1000):
                trace.midi('send', 'load', i % 128)
            trace.callback(128, True)
        doc = json.loads(self.path.read_text())
        self.assertEqual(doc['requests'], 1000)
        self.assertEqual(len(doc['events']), 48)
        self.assertIn('started', doc['audioUs'])
        self.assertEqual(doc['firstWarningUs'], first)
        self.assertIsNone(doc['failure'])
