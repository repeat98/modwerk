#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Host checks for LEVEL's real controller and project storage, no hardware."""
from pathlib import Path
import os
import subprocess
import tempfile
import unittest

HERE = Path(__file__).resolve().parent

class LevelCc(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = tempfile.TemporaryDirectory(prefix='midi-level-host-')
        cls.addClassCleanup(cls.work.cleanup)
        cls.binary = Path(cls.work.name) / 'level'
        subprocess.run([os.environ.get('CC', 'cc'), '-std=c99', '-DMM_SHARED_BANK_EVENTS',
                        '-DMM_CANONICAL_NAMES', '-DMM_LEVEL_CC', '-Werror=implicit-function-declaration',
                        str(HERE / 'template/test_level.c'), '-o', str(cls.binary)], check=True)

    def run_case(self, mode):
        with tempfile.TemporaryDirectory(prefix='midi-level-files-') as tmp:
            root = Path(tmp)
            for name in ['A', 'B', 'COPY']:
                project = root / name
                project.mkdir()
                (project / 'channels.bin').write_bytes(bytes([1]) * 1024)
            result = subprocess.run([str(self.binary), str(root), mode], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_native_context_adapter_blocks_prompts_editors_audio_and_modifiers(self):
        binary=Path(self.work.name)/'platform'
        subprocess.run([os.environ.get('CC','cc'),'-std=c99',str(HERE/'template/test_level_platform.c'),'-o',str(binary)],check=True,capture_output=True)
        subprocess.run([str(binary)],check=True)

    def test_persistent_level_display_stays_inside_native_lev_area(self): self.run_case('level-display')

    def test_setup_page_shows_level_assignment_and_push_hint(self): self.run_case('setup-hint')

    def test_trig_one_and_unrelated_keys_pass_before_and_after_selector(self): self.run_case('key-routing')

    def test_off_range_track_channel_and_stock_context_passthrough(self): self.run_case('routing')
    def test_selector_confirm_cancel_press_turn_and_context_loss(self): self.run_case('selector')
    def test_stopped_autosave_reload_banks_project_isolation_and_copy(self): self.run_case('persist-copy')
    def test_extension_validation_and_legacy_reset(self): self.run_case('extension-validation')
    def test_unused_extension_preserves_legacy_recovery_crc(self): self.run_case('legacy-crc')

if __name__ == '__main__': unittest.main(verbosity=2)
