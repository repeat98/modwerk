# SPDX-License-Identifier: GPL-3.0-or-later
"""Compose the four real EP0 slots on the host. Model a driver that only looks in the first AudioControl."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.append(str(Path(__file__).resolve().parent))
import test_usb_function as usb

# Feed the real compose routine a series of profile switches, ending with Undo.
# The stream is four MIDI-only configurations, then four (length, count, block)
# tuples per profile. No stock code or device access.
HOST = r"""
#include <stdint.h>
#include <stdio.h>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif
#define MW_HOST
#define UF_REG(a) registers[((a) >> 2) & 255]
static uint32_t registers[256];
#define UF_CALL(handler) ((void)(handler), 0u)
#define UF_UNCACHED(p) (p)
#define UF_IMAGE_ADDRESS(p) ((void)(p), 0x40300000u)
#include "usb_function.c"
const struct uf_base_configuration modwerk_cfg_native = {NATIVE, 4, 0};
uint8_t modwerk_cfg_fs[512], modwerk_cfg_hs[512], modwerk_cfg_os_fs[512], modwerk_cfg_os_hs[512];
volatile uint32_t modwerk_cfg_len_fs, modwerk_cfg_len_hs;
uint32_t modwerk_machine_lock(void) { return 0; }
void modwerk_machine_unlock(uint32_t s) { (void)s; }
uint32_t modwerk_machine_mask(void) { return 0; }
void modwerk_machine_unmask(uint32_t s) { (void)s; }
int modwerk_machine_usb_disk(void) { return 0; }
int modwerk_machine_stopped(void) { return 1; }
static uintptr_t volatile row[] = {0};
uintptr_t volatile *const modwerk_runtime_event_row[RUNTIME_SITE_EVENTS] = {
    [MODWERK_EV_USB_BUS_END - RUNTIME_EVENTS] = row};

int main(void) {
#ifdef _WIN32
    /* Both pipes carry binary descriptors. The Windows CRT otherwise translates 0x0a and 0x1a. */
    if (_setmode(_fileno(stdin), _O_BINARY) < 0 || _setmode(_fileno(stdout), _O_BINARY) < 0) return 4;
#endif
    uint8_t *slots[] = {modwerk_cfg_fs, modwerk_cfg_hs, modwerk_cfg_os_fs, modwerk_cfg_os_hs};
    struct modwerk_usb_profile_block b[4];
    uint8_t data[4][512];
    struct modwerk_usb_profiles p = {
        {MODWERK_USB_SPEED_PROFILES_ABI, UF_PROFILE_RECORD, 0, 0, UF_ENDPOINTS,
         (void*)&b[0], (void*)&b[1], (void*)&b[2], (void*)&b[3]}, 1, 0, 0};
    for (unsigned k = 0; k < 4; ++k)
        if (fread(slots[k], 1, NATIVE, stdin) != NATIVE) return 1;
    for (;;) {
        int present = getchar();
        if (present == EOF) return 0;
        if (present == 2) {
            UF_REG(UF_OTGSC) = UF_SESSION_VALID;
            modwerk_usb_function_ms_os();
            modwerk_usb_function_bus_end();
            modwerk_usb_function_tick(1);
        }
        if (present == 3) {
            UF_REG(UF_OTGSC) = 0;
            modwerk_usb_function_tick(1);
        }
        for (unsigned k = 0; present && k < 4; ++k) {
            b[k].interfaces = getchar();
            b[k].length = getchar();
            b[k].descriptors = data[k];
            if (b[k].length > UF_ROOM || fread(data[k], 1, b[k].length, stdin) != b[k].length ||
                !uf_block(data[k], b[k].length, b[k].interfaces, UF_ENDPOINTS)) return 2;
        }
        row_record = present ? (uintptr_t)&p : 0;
        uf_compose();
        for (unsigned k = 0; k < 4; ++k) {
            unsigned n = (k & 1) ? modwerk_cfg_len_hs : modwerk_cfg_len_fs;
            if (n > UF_SLOT || fwrite(slots[k], 1, n, stdout) != n) return 3;
        }
    }
}
"""


class AudioOrder(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'host C compiler unavailable')
    def test_ms_os_request_keeps_interface_order_until_unplug(self):
        speeds = [(high, other) for other in (False, True) for high in (False, True)]
        native = [usb.functions.configuration(usb.base, usb.duplex_descriptors, *s) for s in speeds]
        size = len(native[0])
        data = bytearray(b''.join(native))
        expected = []

        def append(command, layout, inputs=None, midi_first=True):
            data.append(command)
            for speed in speeds:
                cfg = usb.usb_audio_configurable.adaptive_input(
                    usb.functions.configuration(usb.base, usb.duplex_descriptors, *speed, layout, audio_input=inputs))
                data.extend((cfg[4] - 4, len(cfg) - size))
                data.extend(cfg[size:])
                expected.append(cfg if midi_first else cfg[:41] + cfg[size:] + cfg[41:size])

        layout = next(iter(usb.functions.AUDIO_LAYOUTS))
        append(1, layout, midi_first=False)  # a previous audio-first configuration
        append(2, layout)  # Microsoft OS 2.0 request before the next composition
        for variant in usb.functions.AUDIO_LAYOUTS:
            for inputs in (None, *usb.duplex_descriptors.IN_LAYOUT):
                append(1, variant, inputs)
            data.append(0)  # Undo to MIDI only
            expected.extend(native)
        append(3, layout, midi_first=False)  # a new cable session uses the default again
        result = self.compose(size, data)
        pos = 0
        for cfg in expected:
            self.assertEqual(result[pos:pos + len(cfg)], cfg)
            pos += len(cfg)
        self.assertEqual(pos, len(result))

    @staticmethod
    def compose(size, data):
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'compose'
            subprocess.run(['cc', '-std=c99', '-Wall', '-Wextra', '-Werror', *usb.SANITIZE,
                            '-DMODWERK_RUNTIME_EVENTS', '-DRUNTIME_MODULES=128u', f'-DNATIVE={size}',
                            '-I', usb.OT / 'module-adapters', '-I', usb.OT / 'elekloader', '-I', usb.OT / 'include',
                            '-I', usb.ROOT / 'sdk/runtime/loader', '-I', usb.ROOT / 'sdk/runtime/upload',
                            '-x', 'c', '-', '-o', exe], input=HOST.encode(), check=True)
            return subprocess.run([exe], input=data, stdout=subprocess.PIPE, check=True).stdout

    def assert_audio_first(self, cfg):
        first, current = None, None
        terminals, clocks, streams = {}, set(), set()
        for d in usb.functions.records(cfg):
            if d[1] == 4:
                current = d[2]
                if first is None and d[5:7] == bytes((1, 1)):
                    first = current
            if d[1] == 0x24 and current == first:
                if d[2] == 10:
                    clocks.add(d[3])
                if d[2] in (2, 3):
                    terminals[d[3]] = d[7 if d[2] == 2 else 8]
            if d[1] == 0x24 and current in (5, 6) and d[2] == 1:
                streams.add(d[3])
        self.assertEqual(streams, {18, 19} if cfg[4] == 7 else {18})
        self.assertTrue(streams <= terminals.keys(), (first, terminals, streams))
        self.assertEqual(clocks, {16})
        self.assertEqual(set(terminals.values()), clocks)

    def test_linked_twin_slots(self):
        for layout in usb.functions.AUDIO_LAYOUTS:
            text = usb.functions.assembly(usb.base, usb.duplex_descriptors, layout, slots=True)
            for name in ('fs', 'hs', 'os_fs', 'os_hs'):
                slot = text.split('modwerk_cfg_' + name + ':\n    .byte ')[1].splitlines()[0]
                self.assert_audio_first(bytes(int(value, 16) for value in slot.split(', ')))

    @unittest.skipUnless(shutil.which('cc'), 'host C compiler unavailable')
    def test_profile_changes_and_undo(self):
        slots = [(high, other) for other in (False, True) for high in (False, True)]
        def config(speed, layout=None, inputs=None):
            return usb.functions.configuration(usb.base, usb.duplex_descriptors, *speed, layout, audio_input=inputs)
        native = [config(speed) for speed in slots]
        size = len(native[0])
        data = bytearray(b''.join(native))
        expected = []
        for layout in usb.functions.AUDIO_LAYOUTS:
            for inputs in (None, *usb.duplex_descriptors.IN_LAYOUT):
                data.append(1)
                for speed in slots:
                    cfg = usb.usb_audio_configurable.adaptive_input(config(speed, layout, inputs))
                    block = cfg[size:]
                    data.extend((cfg[4] - 4, len(block)))
                    data.extend(block)
                    expected.append((layout, cfg))
            data.append(0)
            expected.extend((None, cfg) for cfg in native)
        result = self.compose(size, data)
        pos = 0
        for layout, original in expected:
            cfg = result[pos:pos + len(original)]
            pos += len(original)
            if layout:
                self.assert_audio_first(cfg)
                # Same IADs, interface numbers, MIDI collection reference, entities and endpoints.
                self.assertEqual(cfg, original[:41] + original[size:] + original[41:size])
            else:
                self.assertEqual(cfg, original)
        self.assertEqual(pos, len(result))
