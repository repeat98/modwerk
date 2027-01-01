# SPDX-License-Identifier: GPL-3.0-or-later
"""Private USB rehearsals keep the public and development controllers distinct."""
import json
from pathlib import Path
import runpy
import tempfile
import unittest

CANDIDATE = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/digitakt-ii-candidate.py'))


class MachineCandidate(unittest.TestCase):
    def test_distinct_version_and_explicit_opt_in(self):
        with tempfile.TemporaryDirectory() as root:
            file = Path(root) / 'base.json'
            file.write_text('{"release": {}}')
            with self.assertRaises(ValueError):
                CANDIDATE['machine_recipe'](file, '0.3.1')
            self.assertEqual(json.loads(file.read_text()), {'release': {}})
            CANDIDATE['machine_recipe'](file, '0.4.0')
            self.assertEqual(json.loads(file.read_text()), {'release': {}, 'usbMachines': 1})
            CANDIDATE['machine_recipe'](file, '0.4.0', 2)
            self.assertEqual(json.loads(file.read_text()), {'release': {}, 'usbMachines': 2})

    def test_both_halves_and_no_development_tools(self):
        symbols = ['dt2_fx_packet', 'dt2_fx_status', 'core_fx_setup_tick', 'mw_spiral', 'dt2_transfer_draw']
        build = {'dt2_inserts': {'version': 3, 'slots': list(range(14)), 'sends': True}}
        package = {'symbols': symbols, 'build': build}
        verify = CANDIDATE['verify']
        verify(package)
        with self.assertRaises(ValueError):
            verify(package, True)
        build['dt2_machine_preview'] = 1
        with self.assertRaises(ValueError):
            verify(package, True)
        symbols.extend(['dt2_player_admit', 'dt2_player_switch', 'dt2_player_frame', 'dt2_player_record',
                        'dt2_player_enabled', 'dt2_player_tick', 'dt2_player_views', 'dt2_player_wire_type'])
        verify(package, True)
        with self.assertRaises(ValueError):
            verify(package)
        for hook in ('mw_link_ramboot_go', 'dt2_test_machine', 'mw_link_enc', 'mw_link_key'):
            with self.subTest(hook=hook), self.assertRaises(ValueError):
                verify(dict(package, symbols=symbols + [hook]), True)
        with self.assertRaises(ValueError):
            verify(package, 2)
        build['dt2_machine_preview'] = 2
        verify(package, 2)
        del build['dt2_machine_preview']
        with self.assertRaises(ValueError):
            verify(package, True)
