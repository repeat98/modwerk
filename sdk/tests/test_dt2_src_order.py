# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the actual startup list with a host allocator and module records."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


class SrcOrder(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'needs a C compiler')
    def test_machine_list(self):
        machine = Path(__file__).resolve().parents[1] / 'machines' / 'digitakt-ii'
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'menu'
            for empty in (0, 1):
                subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror',
                                '-I', str(machine / 'include'), '-I', str(machine / 'elekloader/modwerk'),
                                '-DEMPTY=' + str(empty), '-x', 'c', '-', '-o', str(exe)], input=FIXTURE,
                               text=True, check=True)
                subprocess.run([exe], check=True)


FIXTURE = r"""
#include <assert.h>
#include <string.h>
#include "machines.c"

#if EMPTY
const struct dt2_machine *const core_machines[DT2_MACHINE_COUNT] = {0};
#else
static const struct dt2_machine a = {.type = 10, .stands_for = 0};
static const struct dt2_machine b = {.type = 7, .stands_for = 1};
static const struct dt2_machine c = {.type = 8, .stands_for = 5};
const struct dt2_machine *const core_machines[DT2_MACHINE_COUNT] = {&a, &c, &b, 0};
#endif
uint32_t STOCK_MACHINE_GROUP(uint32_t type) {
    return type > 6 ? 0 : type == 5 ? 2 : 1;
}
static uint32_t buffer[12];
static int fail;
void *OP_NEW(uint32_t size) {
    assert(!EMPTY && size <= sizeof buffer);
    return fail ? NULL : buffer;
}

int main(void) {
    assert(core_machine_group(4) == 1 && core_machine_group(5) == 2);
    assert(core_machine_group(9) == 0);
    assert(core_machine_group(7) == (EMPTY ? 0 : 1));
    assert(core_machine_group(8) == (EMPTY ? 0 : 2));
    uint32_t stock[] = {0, 1, 2, 3, 6, 4, 5};
    for (int n = 6; n <= 7; ++n) {
        for (fail = 0; fail <= 1; ++fail) {
            struct type_vector v = {stock, stock + n, stock + n};
            core_machine_list_extend(&v);
            if (EMPTY || fail) {
                assert(v.begin == stock && v.end == stock + n && v.capacity == v.end);
            } else {
                assert(v.begin == buffer && v.end == buffer + n + 3 && v.capacity == v.end);
                assert(!memcmp(v.begin, stock, 6 * sizeof(*stock)));
                assert(buffer[6] == 7 && buffer[7] == 10 && buffer[n+2] == 8);
                if (n == 7) assert(buffer[8] == 5);
                assert(core_machine_kit_type(10) == 10 && core_machine_kit_type(9) == 0);
            }
        }
    }
}
"""

if __name__ == '__main__':
    unittest.main()
