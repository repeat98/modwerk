# SPDX-License-Identifier: GPL-3.0-or-later
"""The scoped controller write lease against the actual loader ledger (host).

Real prepared owner, geometry-derived canonical extent, exact package SHA
binding, reviewed entry/continuation offsets and the running task's stack.
Synthetic ACKs only: no DSP transport, physical timing or alias split.
"""
import importlib.util
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
POLICY = ROOT / 'sdk/machines/octatrack/module-adapters/controller-policy'

LEDGER = ('#include "loader.c"\n'  # the loader with its private owner ledger reachable
          'struct runtime_owner *test_owner_identity(unsigned i) { return &owner_identity[i]; }\n'
          'struct runtime_module *test_owned(unsigned i) { return owned[i]; }\n'
          'void test_owner_epoch_step(void); void test_owner_epoch_step(void) { owner_epoch = owner_epoch + 1u; }\n')
INCLUDES = ('-I', ROOT / 'sdk/runtime/loader', '-I', ROOT / 'sdk/runtime/upload', '-I', POLICY, '-I', POLICY.parent / 'resident-runtime')


@unittest.skipUnless(shutil.which('cc'), 'host C compiler unavailable')
class ControllerWriteLease(unittest.TestCase):
    def test_resolver_binds_owned_image_policy_continuations_and_stack(self):
        with tempfile.TemporaryDirectory() as temp:
            binary = Path(temp) / 'lease'
            ledger = Path(temp) / 'ledger.c'
            ledger.write_text(LEDGER)
            compiled = subprocess.run(['cc', '-std=c99', '-Wall', '-Wextra', '-Werror', '-pedantic', *INCLUDES,
                                       POLICY / 'test_controller_write_lease.c', ledger,
                                       ROOT / 'sdk/runtime/upload/sha256.c', '-o', binary], capture_output=True, text=True)
            self.assertEqual(compiled.returncode, 0, compiled.stderr)
            ran = subprocess.run([binary], capture_output=True, text=True)
            self.assertEqual(ran.returncode, 0, ran.stderr)

    @unittest.skipUnless(shutil.which('m68k-elf-gcc') and importlib.util.find_spec('unicorn'), 'ColdFire GCC or Unicorn unavailable')
    def test_a_steady_pair_is_short_on_the_coldfire(self):
        """The same program, built for the ColdFire. Every leased track runs this pair each frame, so digests and records
        at 2 mod 4 must not be compared and copied a byte at a time. The board's own queries are stubs here, so the unit
        runs some more."""
        from unicorn import Uc, UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, UC_HOOK_CODE
        from unicorn import m68k_const as m
        with tempfile.TemporaryDirectory() as temp:
            temp = Path(temp)
            (temp / 'ledger.c').write_text(LEDGER)
            (temp / 'assert.h').write_text('void failed(int);\n#define assert(x) ((x) ? (void)0 : failed(__LINE__))\n')
            (temp / 'string.h').write_text('#include <stddef.h>\nvoid *memcpy(void *, const void *, size_t);\n'
                                           'void *memset(void *, int, size_t);\nint memcmp(const void *, const void *, size_t);\n')
            (temp / 'start.c').write_text('int main(void); int line; void done(void) { for (;;) {} }\n'
                                          'void failed(int at) { line = at; done(); }\nvoid start(void) { line = main(); done(); }\n'
                                          '#include <stddef.h>\n'
                                          'void *memcpy(void *to, const void *from, size_t n) { char *a = to; const char *b = from; while (n--) *a++ = *b++; return to; }\n'
                                          'void *memset(void *to, int v, size_t n) { char *a = to; while (n--) *a++ = (char)v; return to; }\n'
                                          'int memcmp(const void *x, const void *y, size_t n) { const char *a = x, *b = y; for (; n--; ++a, ++b) if (*a != *b) return 1; return 0; }\n')
            subprocess.run(['m68k-elf-gcc', '-mcpu=54455', '-O2', '-std=c99', '-ffreestanding', '-fno-builtin', '-fomit-frame-pointer',
                            '-fno-tree-loop-distribute-patterns', '-nostdlib', '-Ttext=0x40000000', '-Wl,-e,start', '-I', temp, *INCLUDES,
                            temp / 'start.c', POLICY / 'test_controller_write_lease.c', temp / 'ledger.c',
                            ROOT / 'sdk/runtime/upload/sha256.c', '-lgcc', '-o', temp / 'lease.elf'], check=True)
            subprocess.run(['m68k-elf-objcopy', '-O', 'binary', temp / 'lease.elf', temp / 'lease.bin'], check=True)
            names = subprocess.run(['m68k-elf-nm', temp / 'lease.elf'], check=True, capture_output=True, text=True).stdout
            at = {row.split()[2]: int(row.split()[0], 16) for row in names.splitlines()}
            cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
            cpu.ctl_set_cpu_model(m.UC_CPU_M68K_CFV4E)
            cpu.mem_map(0x40000000, 0x800000)
            cpu.mem_write(0x40000000, (temp / 'lease.bin').read_bytes())
            cpu.reg_write(m.UC_M68K_REG_A7, 0x407ff000)
            pcs = []
            cpu.hook_add(UC_HOOK_CODE, lambda uc, pc, size, user: pcs.append(pc))
            cpu.emu_start(at['start'], at['done'], count=10000000)
            self.assertEqual(int.from_bytes(cpu.mem_read(at['line'], 4), 'big'), 0, 'the line of the assertion that failed')
            self.assertEqual((pcs.count(at['steady_from']), pcs.count(at['steady_to'])), (1, 1))
            steady = pcs.index(at['steady_to']) - pcs.index(at['steady_from'])
            print('\na steady Begin and End: %d ColdFire instructions' % steady)
            self.assertLess(steady, 1500)
            trusted = pcs.index(at['trusted_to']) - pcs.index(at['trusted_from'])
            print('a later pair in the same frame interrupt: %d ColdFire instructions' % trusted)
            self.assertLess(trusted, steady)


if __name__ == '__main__':
    unittest.main()
