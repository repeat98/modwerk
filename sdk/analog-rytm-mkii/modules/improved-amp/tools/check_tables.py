#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-only
"""The envelope tables and knob texts against curves.json, on this computer (needs a C compiler).

    check_tables.py            src/improved-amp.c holds the tables the generators print; every knob text reads its
                               curve's time, none twice on one knob, 6 characters at most
    check_tables.py --write    puts the generators' tables into src/improved-amp.c first
"""
import json
import pathlib
import re
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent / 'src' / 'improved-amp.c'
INCLUDE = HERE.parents[3] / 'machines' / 'analog-rytm-mkii' / 'include'
TABLES = {'atk_table.py': ('atk_rate', 'improved_amp_flt_atk'),
          'dec_table.py': ('improved_amp_amp_dec', 'improved_amp_flt_dec', 'improved_amp_hold_steps')}
KNOBS = {56: 'amp-atk', 58: 'amp-dec', 50: 'filter-atk', 51: 'filter-dec-rel', 53: 'filter-dec-rel'}


def body(text, name):
    m = re.search(r'\b%s\[128\][^{;]*\{(.*?)\};' % name, text, re.S)
    assert m, name + ' not found'
    return m


def text_of(ms):
    if not ms:
        return '0'
    if ms < 9.75:
        return '%.1fms' % ms
    return '%.0fms' % ms if ms < 1999.5 else '%.1fs' % (ms / 1000)


def main():
    src = SRC.read_text()
    for tool, names in TABLES.items():
        out = subprocess.run([sys.executable, HERE / tool], capture_output=True, text=True, check=True).stdout
        for name in names:
            want, have = body(out, name).group(1), body(src, name)
            if '--write' in sys.argv:
                src = src[:have.start(1)] + want + src[have.end(1):]
            elif want.split() != have.group(1).split():
                sys.exit('%s in src/improved-amp.c is not what %s prints (--write puts it there)' % (name, tool))
    SRC.write_text(src) if '--write' in sys.argv else None
    with tempfile.TemporaryDirectory() as d:
        c = pathlib.Path(d) / 't.c'
        c.write_text('#include <stdio.h>\nstatic char hot_store;\n#include "%s"\n'
                     'volatile uint32_t improved_amp_hot[40];\n'
                     'int main(void) { static const int ids[] = {56, 58, 50, 51, 53};\n'
                     'for (int i = 0; i < 5; i++) for (int v = 0; v < 128; v++) { char b[32] = "";\n'
                     'struct core_text t = {0, ids[i], v << 8, b}; improved_amp_params.text(&t);\n'
                     'printf("%%d %%d %%s\\n", ids[i], v, b); } (void)hot_store; return 0; }\n' % SRC)
        exe = pathlib.Path(d) / 't'
        subprocess.run(['cc', '-w', '-O1', '-o', exe, c, '-I', SRC.parent, '-I', INCLUDE, '-DSEQ_PATTERN_AT=0', '-DPATTERNS_AT=0',
                        '-DSPEED_PULSES_AT=0'], check=True)
        lines = [x.split() for x in subprocess.run([exe], capture_output=True, text=True, check=True).stdout.splitlines()]
    curves, bad = json.loads((HERE / 'curves.json').read_text()), 0
    for knob, name in KNOBS.items():
        texts = [t for k, _, t in lines if int(k) == knob]
        want = [text_of(x) for x in curves[name]]
        if knob == 58:
            want[127] = 'INF'
        for v, (t, w) in enumerate(zip(texts, want)):
            ms = curves[name][v]
            unit = .1 if t.endswith('ms') and '.' in t else 1 if t.endswith('ms') else 100
            near = ms >= 30 and t != 'INF' and abs(float(t.rstrip('ms')) * (1 if t.endswith('ms') else 1000) - ms) <= unit / 2 + ms / 1000
            if t != w and not near:              # above 30 ms a time that ends on a half may round either way
                bad += 1
                print('knob %d value %d reads %s, its curve says %s (%.4f ms)' % (knob, v, t, w, curves[name][v]))
        if len(texts) != 128 or len(set(texts)) != 128 or max(map(len, texts)) > 6:
            bad += 1
            print('knob %d: %d texts, %d different, longest %d' % (knob, len(texts), len(set(texts)), max(map(len, texts))))
        if '-v' in sys.argv:
            print(knob, name, ' '.join(texts))
    print('texts: %s' % ('%d wrong' % bad if bad else 'all as the curves say, none twice, 6 characters at most'))
    sys.exit(bool(bad))


if __name__ == '__main__':
    main()
