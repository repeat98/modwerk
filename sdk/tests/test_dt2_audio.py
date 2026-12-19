# SPDX-License-Identifier: GPL-3.0-or-later
"""Only a synthetic audio endpoint. Do not select or record a host device in CI."""
from pathlib import Path
import struct
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'machines/digitakt-ii/tools'))
import dt2_audio as audio


class StereoCapture(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.take = Path(temp.name) / 'main.wav'
        self.device = dict(name='Elektron Digitakt II', max_input_channels=2, default_samplerate=48000)

    def test_exact_input_only(self):
        mic = dict(self.device, name='System microphone')
        self.assertEqual(audio.endpoint([mic, self.device]), 1)
        for devices in ([mic], [self.device, self.device], [dict(self.device, max_input_channels=0)]):
            with self.assertRaises(ValueError):
                audio.endpoint(devices)

    def capture(self, samples):
        class Stream:
            def __init__(self, **args):
                self.callback = args['callback']

            def __enter__(self):
                self.callback(samples, len(samples)//4, None, None)
                return self

            def stop(self):
                pass

            def __exit__(self, *args):
                pass

        sd = SimpleNamespace(query_devices=lambda: [self.device], RawInputStream=Stream)
        with patch.dict(sys.modules, sounddevice=sd), patch.object(audio, 'time') as clock:
            clock.monotonic.side_effect = [1., 2.]
            with audio.capture(self.take, 1) as result:
                pass
            return result

    def test_reports_pcm_and_never_overwrites(self):
        raw = struct.pack('<hh', -2000, 3000) * 48000
        result = self.capture(raw)
        self.assertEqual(result['frames'], 48000)
        self.assertEqual(result['peak'], [2000/32768, 3000/32768])
        with self.assertRaises(ValueError):
            self.capture(raw)
        self.assertTrue(self.take.is_file())

    def test_silent_channel_is_a_partial_take(self):
        with self.assertRaisesRegex(ValueError, 'silent'):
            self.capture(struct.pack('<hh', -2000, 0) * 48000)
        self.assertFalse(self.take.exists())
        self.assertTrue(self.take.with_suffix('.partial.wav').is_file())
