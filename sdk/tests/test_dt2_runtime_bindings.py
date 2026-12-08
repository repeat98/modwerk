"""The Digitakt II's OS 1.17 runtime-loader bindings (#2525) are not linked into any base yet, so no base build
compiles them. These checks keep them compiling against the loader's current machine contract, and keep them
unlinked and fail closed until the shared glue (#2443) and a unit qualify them."""
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
BINDINGS = ROOT / 'sdk/machines/digitakt-ii/elekloader/base/runtime-os117.c'
BASE = ROOT / 'sdk/machines/digitakt-ii/elekloader/base.json'
LOADER = ROOT / 'sdk/runtime/loader/loader.c'
INCLUDES = ['-I', ROOT / 'sdk/runtime/loader', '-I', ROOT / 'sdk/runtime/upload']
FLAGS = ['-mcpu=54455', '-Os', '-ffreestanding', '-nostdlib', '-std=gnu11', '-Wall', '-Wextra', '-Werror']
sys.path.insert(0, str(ROOT / 'sdk/runtime'))
from m68k_codegen import check_mcf54455  # noqa: E402

# What a base supplies beside the loader and its machine bindings: libgcc, the C library's two, the upload digest.
SUPPLIED = {'__clzsi2', 'memcpy', 'memset', 'mu_sha256'}


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for item in value.values():
            yield from strings(item)
    elif isinstance(value, list):
        for item in value:
            yield from strings(item)


class Dt2RuntimeBindings(unittest.TestCase):
    def test_no_base_links_them_yet(self):
        named = [s for s in strings(json.loads(BASE.read_text())) if 'runtime-os117' in s]
        self.assertEqual(named, [], 'linking the DT2 runtime bindings needs #2443 and a qualified unit run first')

    def test_stopped_reads_the_unit_read_flag(self):
        # RB01 (#2641): 0x43164f94 is 0 only when stopped; any other value must refuse.
        text = BINDINGS.read_text()
        self.assertIn('#define PLAYING 0x43164f94u', text)
        function = re.search(r'int modwerk_machine_stopped\(void\)\s*\{[^}]*\}', text)
        self.assertIsNotNone(function)
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            source = '#include <stdint.h>\nstatic uint32_t flag, bad_address;\n'
            source += '#define PLAYING 0x43164f94u\n'
            source += 'static uint32_t readword(uint32_t a) { if (a != PLAYING) bad_address = 1; return flag; }\n'
            source += '#define U32(a) readword(a)\n' + function.group(0)
            source += '\nint main(void) { uint32_t values[] = {0, 1, 2, 0x80000000u, 0xffffffffu};'
            source += 'for (unsigned i=0; i<5; ++i) { flag=values[i]; if (modwerk_machine_stopped() != (i==0) || bad_address) return 1; } return 0; }'
            for name, code, expected in [('actual', source, 0), ('inverted', source.replace('== 0u', '!= 0u'), 1),
                                         ('wrong-address', source.replace('U32(PLAYING)', 'U32(PLAYING + 4u)'), 1)]:
                (tmp / (name + '.c')).write_text(code)
                subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', tmp / (name + '.c'), '-o', tmp / name], check=True)
                self.assertEqual(subprocess.run([tmp / name]).returncode, expected)

    def test_lock_raises_to_level_4_and_never_lowers(self):
        # Time slice at level 1, frame interrupt at 5 (OS 1.17 ICR writes): the lock must sit in [1, 4].
        lock = re.search(r'uint32_t modwerk_machine_lock\(void\)\n\{(.*?)\n\}', BINDINGS.read_text(), re.S)
        self.assertIsNotNone(lock)
        self.assertIn('if ((sr & 0x0700u) < 0x0400u)', lock.group(1))
        self.assertIn('(sr & ~0x0700u) | 0x0400u', lock.group(1))
        self.assertNotIn('0x2700', lock.group(1))
        self.assertIn('move.w #0x2700,%%sr', BINDINGS.read_text())  # the short mask stays at 7

    def test_too_many_spans_fail_closed(self):
        self.assertEqual(BINDINGS.read_text().count('if (n >= max) return max + 1u;'), 1)


@unittest.skipUnless(shutil.which('m68k-elf-gcc') and shutil.which('m68k-elf-ld'), 'no ColdFire toolchain')
class Dt2RuntimeBindingsBuild(unittest.TestCase):
    def compile(self, source, out):
        return subprocess.run(['m68k-elf-gcc', *FLAGS, *INCLUDES, '-c', source, '-o', out], capture_output=True, text=True)

    def test_compiler_targets_the_instruments_cpu(self):
        result = subprocess.run(
            ['m68k-elf-gcc', *FLAGS, '-dM', '-E', '-x', 'c', '-'],
            input='', capture_output=True, text=True, check=True)
        self.assertIn('#define __mcf_cpu_54455 1', result.stdout)

    def test_they_meet_the_loaders_machine_contract(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            for source, name in ((BINDINGS, 'bindings.o'), (LOADER, 'loader.o')):
                result = self.compile(source, tmp / name)
                self.assertEqual(result.returncode, 0, result.stderr)
            check_mcf54455([tmp / 'bindings.o', tmp / 'loader.o'])
            subprocess.run(['m68k-elf-ld', '-r', tmp / 'loader.o', tmp / 'bindings.o', '-o', tmp / 'both.o'], check=True)
            nm = subprocess.run(['m68k-elf-nm', '-u', tmp / 'both.o'], capture_output=True, text=True, check=True)
            missing = {line.split()[-1] for line in nm.stdout.splitlines() if line.strip()} - SUPPLIED
            self.assertEqual(missing, set(), 'machine functions the loader calls and the DT2 bindings lack')


# Every combination of the four tasks that share spans, with the other 13 all, none or 64 fixed random sets created, and
# every current task, against the loader's RUNTIME_PAUSED: paused() fits, covers
# every byte the loader must scan, adds only words of the kernel's task records, and refuses (max + 1) when short.
SPAN_HARNESS = r"""
static unsigned created, current_task;
static uint32_t readword(uint32_t a)
{
    if (a == CURRENT_TCB) return tasks[current_task].tcb;
    for (unsigned i = 0; i < TASKS; ++i) {
        if (!(created >> i & 1u)) continue;
        if (a == tasks[i].tcb + 8u) return 1;
        if (a == tasks[i].tcb + TCB_SP) return tasks[i].stack + 16u + 8u * i;
    }
    return 0;
}
static int covered(const struct runtime_span *s, unsigned n, uintptr_t lo, uintptr_t hi)
{
    for (unsigned k = 0; k < n; ++k) if ((uintptr_t)s[k].from <= lo && hi <= (uintptr_t)s[k].to) return 1;
    return 0;
}
static int in_record(uintptr_t a)
{
    for (unsigned i = 0; i < TASKS; ++i) if (a >= tasks[i].tcb && a < tasks[i].tcb + TCB_STRIDE) return 1;
    return 0;
}
static int extra_only_records(const struct runtime_span *e, unsigned m, uintptr_t lo, uintptr_t hi)
{
    for (uintptr_t a = lo; a < hi;) {
        uintptr_t next = 0;
        for (unsigned k = 0; k < m; ++k)
            if ((uintptr_t)e[k].from <= a && a < (uintptr_t)e[k].to && (uintptr_t)e[k].to > next) next = (uintptr_t)e[k].to;
        if (next) a = next;
        else if (in_record(a)) a += 2;
        else return 0;
    }
    return 1;
}
static unsigned special(void)
{
    unsigned bits = 0;
    for (unsigned i = 0; i < TASKS; ++i)
        if (tasks[i].stack + tasks[i].size == tasks[i].tcb || (i && tasks[i].tcb == tasks[i - 1].tcb + TCB_STRIDE)
            || (i + 1 < TASKS && tasks[i + 1].tcb == tasks[i].tcb + TCB_STRIDE)) bits |= 1u << i;
    return bits;
}
int main(void)
{
    struct runtime_span s[RUNTIME_PAUSED + 1], e[2 * TASKS + 1];
    struct runtime_context ctx;
    unsigned long cases = 0, worst = 0, bad = 0;
    unsigned sp = special(), others[66], seed = 2525;
    others[0] = ~sp & ((1u << TASKS) - 1u), others[1] = 0;
    for (unsigned r = 2; r < 66; ++r) seed = seed * 1103515245u + 12345u, others[r] = (seed >> 7) & ~sp & ((1u << TASKS) - 1u);
    if (__builtin_popcount(sp) != 4) { printf("expected four sharing tasks\n"); return 1; }
    for (unsigned sub = 0; sub < 1u << TASKS; sub = (sub - sp) & sp) {
        for (unsigned r = 0; r < 66; ++r) {
            created = sub | others[r];
            for (current_task = 0; current_task < TASKS; ++current_task) {
                if (!(created >> current_task & 1u)) continue;
                memset(&ctx, 0, sizeof ctx);
                ctx.registers[15] = tasks[current_task].stack + 32u;
                unsigned n = modwerk_machine_paused(s, RUNTIME_PAUSED, &ctx), m = 0;
                ++cases;
                if (n > RUNTIME_PAUSED) { ++bad; continue; }
                if (n > worst) worst = n;
                e[m++] = (struct runtime_span){(const uint8_t *)ctx.registers, (const uint8_t *)(ctx.registers + 16)};
                for (unsigned i = 0; i < TASKS; ++i) {
                    if (!(created >> i & 1u)) continue;
                    uint32_t saved = i == current_task ? ctx.registers[15] : readword(tasks[i].tcb + TCB_SP);
                    e[m++] = (struct runtime_span){(const uint8_t *)(uintptr_t)saved, (const uint8_t *)(uintptr_t)(tasks[i].stack + tasks[i].size)};
                    if (i != current_task)
                        e[m++] = (struct runtime_span){(const uint8_t *)(uintptr_t)(tasks[i].tcb + TCB_REGISTERS), (const uint8_t *)(uintptr_t)(tasks[i].tcb + TCB_SP + 4u)};
                }
                for (unsigned k = 0; k < m; ++k) if (!covered(s, n, (uintptr_t)e[k].from, (uintptr_t)e[k].to)) ++bad;
                for (unsigned k = 1; k < n; ++k) if (!extra_only_records(e, m, (uintptr_t)s[k].from, (uintptr_t)s[k].to)) ++bad;
                for (unsigned max = 1; max < n; ++max) if (modwerk_machine_paused(s, max, &ctx) != max + 1u) ++bad;
            }
        }
        if (sub == sp) break;
    }
    printf("%lu cases, at most %lu spans, %lu failures\n", cases, worst, bad);
    return bad != 0;
}
"""


@unittest.skipUnless(shutil.which('cc'), 'no host C compiler')
class Dt2PausedSpans(unittest.TestCase):
    def test_every_task_set_fits_and_covers(self):
        source = BINDINGS.read_text()
        consts = source[source.index('#define CURRENT_TCB'):source.index('#define CODE_FROM')]
        part = source[source.index('static const struct { uint32_t tcb'):source.index('/* No DSP code')]
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            (tmp / 'spans.c').write_text('#include "loader.h"\n#include <stdio.h>\n#include <string.h>\n'
                                         'static uint32_t readword(uint32_t);\n#define U32(a) readword(a)\n'
                                         + consts + part + SPAN_HARNESS)
            subprocess.run(['cc', '-std=gnu11', '-O2', '-Wall', '-Werror', *INCLUDES, tmp / 'spans.c', '-o', tmp / 'spans'],
                           check=True)
            run = subprocess.run([tmp / 'spans'], capture_output=True, text=True, timeout=120)
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
            self.assertIn('at most 32 spans, 0 failures', run.stdout)


if __name__ == '__main__':
    unittest.main()
