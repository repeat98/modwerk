# SPDX-License-Identifier: GPL-3.0-or-later
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'machines/digitakt-ii/tools'))
from dt2_usb_trace import Trace


class AudioTimeline(unittest.TestCase):
    def test_device_capture_estimate_and_callback_delivery_stay_separate(self):
        trace = Trace()
        with patch.object(trace, 'now', return_value=200000):
            trace.callback(2048, False, SimpleNamespace(inputBufferAdcTime=991.0, currentTime=991.085))
            trace.callback(2048, False, SimpleNamespace(inputBufferAdcTime=991.043, currentTime=991.085))
        self.assertEqual(trace.report()['inputBlocks'], [
            dict(frame=0, frames=2048, estimatedInputUs=115000, deliveredUs=200000),
            dict(frame=2048, frames=2048, estimatedInputUs=158000, deliveredUs=200000)])

    def test_bounded_and_no_timestamp_guessed(self):
        trace = Trace()
        for i in range(3000):
            trace.callback(2048, False)
        for adc in (0, float('nan'), float('inf'), 9, 21):
            trace.callback(2048, False, SimpleNamespace(inputBufferAdcTime=adc, currentTime=20))
        blocks = trace.report()['inputBlocks']
        self.assertEqual(len(blocks), 256)
        self.assertEqual(blocks[0]['frame'], (3005-256)*2048)
        self.assertTrue(all('estimatedInputUs' not in b for b in blocks))

    def test_only_complete_gaps_during_audio_count(self):
        trace = Trace()
        with patch.object(trace, 'now', side_effect=[1, 2, 4, 5, 6, 8, 530008, 540000, 540077, 541000, 541001, 541002]):
            trace.midi('reply', 'load', 1)
            trace.midi('send', 'ident', 2)
            trace.midi('reply', 'ident', 2)
            trace.mark('started')
            trace.midi('send', 'load', 3)
            self.assertIsNone(trace.report()['shortestAudioReplyGapUs'])
            trace.midi('reply', 'load', 3)
            trace.midi('send', 'ident', 4)
            self.assertEqual(trace.report()['shortestAudioReplyGapUs'], 530000)
            trace.midi('reply', 'ident', 4)
            trace.midi('send', 'load', 5)
            trace.mark('stopRequested')
            trace.midi('reply', 'load', 5)
            trace.midi('send', 'key', 6)
        self.assertEqual(trace.report()['shortestAudioReplyGapUs'], 77)
        self.assertEqual(trace.events[-1]['afterReplyUs'], 1)
