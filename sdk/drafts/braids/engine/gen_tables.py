#!/usr/bin/env python3
"""Copia Braids (pichenettes/eurorack, MIT, Emilie Gillet) a una carpeta de trabajo con las tablas que dependen de la
frecuencia de muestreo recalculadas para 44,1 kHz.   python3 -B gen_tables.py <eurorack> <destino>"""
import pathlib, re, shutil, sys
import numpy

SRC = pathlib.Path(sys.argv[1]).expanduser()
DST = pathlib.Path(sys.argv[2]).expanduser()
shutil.rmtree(DST, ignore_errors=True)
shutil.copytree(SRC / 'braids', DST / 'braids', ignore=shutil.ignore_patterns('hardware_design', 'bootloader', 'data', 'test', 'drivers'))
shutil.copytree(SRC / 'stmlib', DST / 'stmlib', ignore=shutil.ignore_patterns('third_party', 'test', 'programming', 'linker_scripts', 'tools'))

# las formulas de Braids, con la frecuencia de la Octatrack (la envolvente de 48 kHz no la usa la maquina)
code = (SRC / 'braids/resources/lookup_tables.py').read_text()
assert code.count('sample_rate = 96000') == 1
code = code.replace('sample_rate = 96000', 'sample_rate = 44100')
env = {'xrange': range}
# bell() usa indices de coma flotante, que numpy moderno no admite; esa tabla no depende de la frecuencia: se corta antes
code = code[:code.index('Bell envelopes for VOSIM')].rsplit('"""', 1)[0]
exec(code, env)

tables = {}
for key in ('lookup_tables', 'lookup_tables_signed', 'lookup_tables_32'):
    for name, values in env[key]:
        tables[name] = values
want = ('oscillator_increments', 'oscillator_delays', 'resonator_coefficient', 'resonator_scale', 'svf_cutoff',
        'svf_damp', 'svf_scale', 'bowing_envelope', 'blowing_envelope', 'flute_body_filter')
cc = (DST / 'braids/resources.cc').read_text()
h = (DST / 'braids/resources.h').read_text()
for name in want:
    m = re.search(r'(const (u?int\d+_t) lut_%s\[\] = \{)(.*?)(\};)' % name, cc, re.S)
    assert m, name
    old = [v for v in m.group(3).replace('\n', ' ').split(',') if v.strip()]
    new = [int(v) for v in numpy.array(tables[name]).astype(numpy.int64)]
    lo, hi = {'uint16_t': (0, 65535), 'int16_t': (-32768, 32767), 'uint32_t': (0, 2 ** 32 - 1)}[m.group(2)]
    new = [min(max(v, lo), hi) for v in new]
    cc = cc[:m.start(3)] + '\n' + ',\n'.join('  ' + ', '.join('%d' % v for v in new[i:i + 6]) for i in range(0, len(new), 6)) \
        + ',\n' + cc[m.end(3):]
    if len(new) != len(old):
        define = '#define LUT_%s_SIZE ' % name.upper()
        h, n = re.subn(re.escape(define) + r'\d+', define + str(len(new)), h)
        assert n == 1, name
    print('%-24s %5d -> %5d' % (name, len(old), len(new)))
# Los golpes de KICK, SNARE y CYMBAL decaen por muestra, contado para 96 kHz: a 44,1 kHz durarian 2,2 veces mas.
# Se aplica la caida dos veces por muestra y se parte el retardo por la mitad (queda a un 9 % del original).
ex = (DST / 'braids/excitation.h').read_text()
for old, new in (('    delay_ = delay;', '    delay_ = delay >> 1;'),
                 ('    state_ = (state_ * decay_ >> 12);', '    state_ = ((state_ * decay_ >> 12) * decay_ >> 12);')):
    assert ex.count(old) == 1, old
    ex = ex.replace(old, new)
(DST / 'braids/excitation.h').write_text(ex)
# La linea de retardo del peine: a 44,1 kHz bastan la mitad de muestras para llegar igual de grave, y son 8 KB
# menos por pista
dh = (DST / 'braids/digital_oscillator.h').read_text()
old = 'static const size_t kCombDelayLength = 8192;'
assert dh.count(old) == 1
(DST / 'braids/digital_oscillator.h').write_text(dh.replace(old, 'static const size_t kCombDelayLength = 4096;'))
(DST / 'braids/resources.cc').write_text(cc)
(DST / 'braids/resources.h').write_text(h)
