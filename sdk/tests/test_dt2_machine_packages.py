# SPDX-License-Identifier: GPL-3.0-or-later
"""Build original synthetic machines, then exercise the normal loader and the private transport."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / 'sdk/machines/digitakt-ii/tools/build_package.py'


@unittest.skipUnless(all(shutil.which(x) for x in ('node', 'cc', 'm68k-elf-gcc')), 'needs Node and ColdFire tools')
class MachinePackages(unittest.TestCase):
    def test_machine_slots_with_the_real_loader(self):
        with tempfile.TemporaryDirectory() as work:
            folder = Path(work)
            legacy, shared = folder / 'legacy', folder / 'shared'
            for driver in (legacy, shared):
                flags = ['-DMODWERK_DT2_SHARED_MACHINE_SLOTS'] if driver == shared else []
                subprocess.run(['cc', '-std=c11', '-O1', '-DRUNTIME_POOL_BYTES=0xa0000', *flags,
                                '-Isdk/machines/digitakt-ii/include', '-Isdk/runtime/loader', '-Isdk/runtime/upload',
                                'sdk/runtime/loader/loader.c', 'sdk/runtime/upload/sha256.c',
                                'sdk/tests/dt2_machine_packages_host.c', '-o', driver], cwd=ROOT, check=True)
            machine_slots = [('analog-drums', 8, 0x200e0000, 0x8000), ('elastic', 9, 0x200e8000, 0x9000),
                             ('oneshot-xfade', 10, 0x200f1000, 0x2000), ('granello', 7, 0x200f3000, 0x5000)]
            for index, (name, kind, start, length) in enumerate(machine_slots):
                source = folder / name
                (source / 'src').mkdir(parents=True)
                (source / 'modwerk.module.json').write_text(json.dumps(dict(
                    machine='digitakt-ii', category='machines', id=name)))
                (source / 'src/p.sharc').write_text(f'.code {start}\nentry:\n  RTS\n')
                (source / 'src/m.c').write_text(f"""
#include <mk2/machines.h>
void tick(void *p) {{ (void)p; }}
void frame(int16_t *p, int n) {{ (void)p; (void)n; }}
static const char *names[] = {{"ONE", "TWO", 0}};
const struct dt2_machine test = {{
    .type = {kind}, .strings = {{"Unit", "UNIT", 0}},
    .knobs = {{{{ .name = "Mode", .label = "MODE", .values = names }}}}
}};
""")
                doc = dict(sources=['src/m.c'], claims=['machine:%d' % kind],
                           subscribe=[dict(event='ev_tick', fn='tick', order=50),
                                      dict(event='ev_frame_params', fn='frame', order=50)],
                           contribute=[dict(to='core_machines', order=50, data='00000000',
                                            relocs=[[0, 'abs32', 'sym:test', 0]])],
                           sharc=dict(source='src/p.sharc', players=[dict(type=kind, entry='entry')]),
                           releases={'1.17': {}})
                (source / 'build.json').write_text(json.dumps(doc))
                package = source / 'preview.mwrm'
                cmd = [sys.executable, '-B', TOOL, source, '-o', package]
                self.assertNotEqual(subprocess.run(cmd, capture_output=True).returncode, 0)
                self.assertFalse(package.exists())
                subprocess.run([*cmd, '--machine-preview'], check=True)
                args = [package, str(index), str(length), str(start)]
                self.assertEqual(subprocess.check_output([shared, *args, '1']).strip(), b'ok')
                admitted = index < 2
                self.assertEqual(subprocess.check_output([legacy, *args, str(int(admitted))]).strip(),
                                 b'ok' if admitted else b'refused')
                (source / 'src/p.sharc').write_text(f'.code {start+32}\nentry:\n  RTS\n')
                error = subprocess.run([*cmd, '--machine-preview'], capture_output=True)
                self.assertNotEqual(error.returncode, 0)
                self.assertIn(b'slot entry', error.stderr)
