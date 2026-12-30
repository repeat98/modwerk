# SPDX-License-Identifier: GPL-3.0-or-later
"""The Digitakt II USB tool must wait for player readback on both activation and restoration."""
import hashlib
import importlib.util
from pathlib import Path
import unittest
from unittest import mock

path = Path(__file__).resolve().parents[1] / 'machines/digitakt-ii/tools/dt2_link.py'
spec = importlib.util.spec_from_file_location('dt2_link', path)
link = importlib.util.module_from_spec(spec)
spec.loader.exec_module(link)


def status(word):
    # The final packet may have gone out even when no acknowledgement comes back.
    return bytes(90) + link.u32(1) + bytes(5) + link.u32(word) + link.u32(0x10009000)


class MachineLink(unittest.TestCase):
    def test_waits_for_both_machines_then_effects(self):
        replies = [0xd0000003, 0xd0000002, 0xe0000004, 0xe0000000]
        with mock.patch.object(link, 'ok', side_effect=map(status, replies)) as read, \
                mock.patch.object(link.time, 'sleep'):
            self.assertEqual(link.wait_ready('port'), 1)
            self.assertEqual(read.call_count, len(replies))

    def test_no_save_on_failure_or_unknown_reply(self):
        for word in (0xd0010002, 0xd0020000, 0xd0000000, 0xd0000004, 0, 0x80000000, 0xe0004000):
            with self.subTest(word=hex(word)), mock.patch.object(link, 'ok', return_value=status(word)), \
                    self.assertRaises(SystemExit):
                link.wait_ready('port', activating=True, machine=True)

    def test_no_success_from_send_cursor(self):
        with mock.patch.object(link, 'ok', return_value=status(0xd0000002)), \
                mock.patch.object(link.time, 'sleep'), mock.patch.object(link.time, 'monotonic', side_effect=range(8)), \
                self.assertRaisesRegex(SystemExit, 'busy'):
            link.wait_ready('port', activating=True)

    def test_ram_check_waits_for_both_replies_and_never_saves(self):
        pkg = b'MWRM\x00\x09' + bytes(70) + b'\x40\x00\x00\x00'
        before = dict(phase=0, generation=4, active=b'base')
        live = dict(phase=5, current=7, generation=5, active=hashlib.sha256(pkg).digest(), session=b's')
        for failed in (False, True):
            activation = [0xd0000002, 0xd0020000 if failed else 0xe0000000]
            replies = activation + ([] if failed else [0xd0000002, 0xe0000000])
            verbs = []

            def send(command, *args, **kwargs):
                self.assertEqual(read.call_count, 2)
                verbs.append(command)
                return before

            with self.subTest(failed=failed), mock.patch.object(link, 'hello', side_effect=[before, live]), \
                    mock.patch.object(link, 'load', return_value=(7, b's')), mock.patch.object(link.time, 'sleep'), \
                    mock.patch.object(link, 'submit', side_effect=send), \
                    mock.patch.object(link, 'ok', side_effect=map(status, replies)) as read:
                if failed:
                    with self.assertRaisesRegex(SystemExit, 'sound chip'):
                        link.change_module('test', pkg, 'port')
                else:
                    link.change_module('test', pkg, 'port')
                self.assertEqual(verbs, ['enter', 'rollback', 'leave'])
                self.assertEqual(read.call_count, len(replies))

