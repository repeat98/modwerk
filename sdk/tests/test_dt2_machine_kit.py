# SPDX-License-Identifier: GPL-3.0-or-later
"""Digitakt II machine dispatch must follow the kit that owns the track."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


class MachineKit(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
    def test_types_across_kit_changes(self):
        machine = Path(__file__).resolve().parents[1] / 'machines/digitakt-ii'
        program = r"""
#include <assert.h>
#include "machine-frame.c"

const struct dt2_machine *const core_machines[DT2_MACHINE_COUNT] = {0};
unsigned int core_voice_lead(unsigned int track) { return track; }

int main(void)
{
    static uint8_t a[16 * 0x450], b[16 * 0x450];
    a[0xa2] = 9;
    b[0x450 + 0xa2] = 9;
    b[15 * 0x450 + 0xa2] = 7;

    assert((uintptr_t)kit_sounds(0x41000000) == 0x41000034);
    assert((uintptr_t)kit_sounds(0x41005574) == 0x410055a8);
    assert(!kit_sounds(0) && !kit_sounds(0x40000001));
    assert(!kit_sounds(0x47fffffe) && !kit_sounds(UINT32_MAX));
    assert(machine_type(0, 0) == 0 && machine_type(b, 16) == 0);
    for (unsigned i = 0; i < 16; ++i) {
        assert(machine_type(a, i) == (i == 0 ? 9 : 0));
        assert(machine_type(b, i) == (i == 1 ? 9 : i == 15 ? 7 : 0));
        assert(machine_type(a, i) == (i == 0 ? 9 : 0));
    }
}
"""
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'machine-kit'
            subprocess.run(['cc', '-std=c11', '-O2', '-Wno-int-to-pointer-cast',
                            '-I', machine / 'include', '-I', machine / 'elekloader/modwerk',
                            '-x', 'c', '-', '-o', exe], input=program, text=True, check=True)
            subprocess.run([exe], cwd=work, check=True)


if __name__ == '__main__':
    unittest.main()
