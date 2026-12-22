# SPDX-License-Identifier: GPL-3.0-or-later
"""The private machine sees the controller and the current SRC draw, even without an audio interrupt."""
import importlib.util
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
DT2 = ROOT / 'sdk/machines/digitakt-ii'
spec = importlib.util.spec_from_file_location('dt2_machine_ui', DT2 / 'tools/build_package.py')
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)

DRIVER = r"""
#include <assert.h>
#include "machine-packages.c"
volatile uint32_t core_machine_sample_views, dt2_fx_ready;
const struct dt2_machine *const core_machines[DT2_MACHINE_COUNT] = {0};
void core_machine_forget_knobs(uint32_t type) { (void)type; }

static unsigned char screen[64];
void refresh(void *p) {
    assert(p == screen);
    screen[0x20]++;
}

int main(void) {
    struct runtime_module m = {0};
    m.hook[RUNTIME_TICK] = (uintptr_t)module_tick;
    assert(!dt2_player_tick(&m, screen)); /* ordinary runtime module */
    for (unsigned i = 0; i < DT2_USB_PLAYERS; ++i) {
        uint32_t mirror = 0;
        m.id = slots[i].id;
        resident[i].views = &mirror;
        screen[0x20] = 0;
        core_machine_sample_views = 8;
        assert(dt2_player_tick(&m, screen));
        dt2_player_views();
        assert(!screen[0x20] && !mirror);
        dt2_fx_ready = 1u << (DT2_FX_SLOTS + i);
        assert(dt2_player_tick(&m, 0) && !screen[0x20]);
        assert(dt2_player_tick(&m, screen) && screen[0x20] == 1);
        dt2_player_views();
        assert(mirror == 8);
        ++core_machine_sample_views;
        dt2_player_views();
        assert(mirror == 9);
        dt2_fx_ready = 0;
        resident[i].views = 0;
        dt2_player_views();
        assert(dt2_player_tick(&m, screen) && screen[0x20] == 1);
    }
}
"""


@unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
class MachineUI(unittest.TestCase):
    def test_controller_and_view_follow_the_ready_slot(self):
        adapter = builder.core_adapters([dict(event='ev_tick', fn='refresh')], True)
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'machine-ui'
            subprocess.run(['cc', '-std=c11', '-O1', '-I', DT2 / 'include', '-I', DT2 / 'elekloader/base',
                            '-I', ROOT / 'sdk/runtime/loader', '-I', ROOT / 'sdk/runtime/upload',
                            '-x', 'c', '-', '-o', exe], input=adapter + DRIVER, text=True, check=True)
            subprocess.run([exe], check=True)
