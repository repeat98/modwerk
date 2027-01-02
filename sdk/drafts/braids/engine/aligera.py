#!/usr/bin/env python3
"""Aligera la copia de Braids que deja gen_tables.py, sin cambiar lo que calcula (14-12-2026).
  - no hay entrada de sincronia en la Octatrack: se quita de todos los bucles (SQSY y SWSY conservan la suya interna);
  - la fase y el incremento van en registros durante el bloque, no en memoria a cada muestra;
  - los bloques pueden ser de 32 muestras; lo que avanzaba una vez por bloque se ajusta a su tamano.
  python3 -B aligera.py <arbol con braids/ y stmlib/>"""
import pathlib, re, sys

T = pathlib.Path(sys.argv[1])


def functions(text, cls):
    """(inicio del cuerpo, fin del cuerpo, nombre) de cada metodo `void cls::Render...(...) {`"""
    out = []
    for m in re.finditer(r'\nvoid %s::(Render\w*)\(([^)]*)\) \{\n' % cls, text):
        out.append((m.group(1), m.start() + 1, m.end(), text.index('\n}\n', m.end()) + 1))
    return out


def rewrite(text, cls, edit):
    for name, head, a, b in reversed(functions(text, cls)):
        h, body = edit(name, text[head:a], text[a:b])
        text = text[:head] + h + body + text[b:]
    return text


def sub(text, old, new, count=1):
    assert text.count(old) == count, (old, text.count(old))
    return text.replace(old, new)


# ---- la lectura interpolada de una onda, que es lo que mas se repite en Braids: escrita para ColdFire, mismos bits ----------
h = T / 'stmlib/utils/dsp.h'
t = h.read_text()


def inline(signature, code):
    global t
    a = t.index(signature + ' {')
    b = t.index('\n}\n', a) + 3
    t = t[:a] + signature + ' {\n' + code + '}\n' + t[b:]


inline('inline int16_t Interpolate824(const int16_t* table, uint32_t phase)', """  int32_t a, b; uint32_t i = phase;
  asm("lsr.l %[k],%[i]\\n\\tmvs.w (%[t],%[i].l*2),%[a]\\n\\tmvs.w 2(%[t],%[i].l*2),%[b]\\n\\tsub.l %[a],%[b]\\n\\t"
      "lsr.l #8,%[p]\\n\\tmvz.w %[p],%[p]\\n\\tmuls.l %[p],%[b]\\n\\tswap %[b]\\n\\tadd.l %[b],%[a]"
      : [i] "+d"(i), [a] "=&d"(a), [b] "=&d"(b), [p] "+d"(phase) : [t] "a"(table), [k] "d"(24) : "cc");
  return a;
""")
inline('inline int16_t Interpolate88(const int16_t* table, uint16_t index)', """  int32_t a, b; uint32_t p = index, i = p;
  asm("lsr.l #8,%[i]\\n\\tmvs.w (%[t],%[i].l*2),%[a]\\n\\tmvs.w 2(%[t],%[i].l*2),%[b]\\n\\tsub.l %[a],%[b]\\n\\t"
      "mvz.b %[p],%[p]\\n\\tmuls.l %[p],%[b]\\n\\tasr.l #8,%[b]\\n\\tadd.l %[b],%[a]"
      : [i] "+d"(i), [a] "=&d"(a), [b] "=&d"(b), [p] "+d"(p) : [t] "a"(table) : "cc");
  return a;
""")
h.write_text(t)
# ---- analog_oscillator ------------------------------------------------------------------------------------------------
f = T / 'braids/analog_oscillator.cc'
s = f.read_text()


def analog(name, head, body):
    if name == 'Render':
        return head, body
    head = 'template<bool SI, bool SO>\n' + head.replace('int16_t* buffer', 'int16_t* __restrict buffer')
    body = body.replace('if (*sync_in) {', 'if (SI && *sync_in) {').replace('sync_in++;', 'if (SI) sync_in++;')
    body = body.replace('if (*sync_in++) {', 'if (SI && *sync_in++) {').replace('if (sync_out) {', 'if (SO) {')
    body = re.sub(r'\bphase_increment_;', 'phase_increment_now;', body)
    if 'uint32_t phase = phase_;' not in body:
        body = re.sub(r'\bphase_\b', 'ph', body)
        body = '  uint32_t ph = this->phase_;\n' + body + '  this->phase_ = ph;\n'
    if re.search(r'\bhigh_\b', body):
        body = '  bool hi = this->high_;\n' + re.sub(r'\bhigh_\b', 'hi', body).replace('this->hi;', 'this->high_;') + '  this->high_ = hi;\n'
    if 'phase_increment_now' in body:
        body = '  const uint32_t phase_increment_now = this->phase_increment_;\n' + body
    return head, body


# el triangulo, en cinco instrucciones: los mismos 16 bits que (fase << 1) ^ signo, + 32768
TRI = ('    phase_16 = phase >> 16;\n    triangle = (phase_16 << 1) ^ (phase_16 & 0x8000 ? 0xffff : 0x0000);\n'
       '    triangle += 32768;\n')
EQ = '(static_cast<int32_t>((phase << 1) ^ static_cast<uint32_t>(static_cast<int32_t>(phase) >> 31) ^ 0x80000000u) >> %d)'
s = sub(s, TRI + '    *buffer = triangle >> 1;\n', '    const int32_t half = %s;\n' % (EQ % 17))
s = sub(s, TRI + '    *buffer++ += triangle >> 1;\n', '    *buffer++ = half + %s;\n' % (EQ % 17))
s = sub(s, TRI, '    triangle = %s;\n' % (EQ.replace('(phase << 1)', '((phase << 1) & 0xfffe0000u)') % 16), 2)
s = sub(s, '    uint16_t phase_16;\n', '', 2)
s = sub(s, '    int16_t triangle;\n    \n', '', 1)

s = rewrite(s, 'AnalogOscillator', analog)
s = sub(s, '  RenderFn fn = fn_table_[shape_];\n', '')
s = sub(s, '  (this->*fn)(sync_in, buffer, sync_out, size);\n', '''  switch (shape_) {
    case OSC_SHAPE_SAW:
      if (sync_in) RenderSaw<true, false>(sync_in, buffer, sync_out, size);
      else if (sync_out) RenderSaw<false, true>(sync_in, buffer, sync_out, size);
      else RenderSaw<false, false>(sync_in, buffer, sync_out, size);
      break;
    case OSC_SHAPE_SQUARE:
      if (sync_in) RenderSquare<true, false>(sync_in, buffer, sync_out, size);
      else if (sync_out) RenderSquare<false, true>(sync_in, buffer, sync_out, size);
      else RenderSquare<false, false>(sync_in, buffer, sync_out, size);
      break;
    case OSC_SHAPE_VARIABLE_SAW: RenderVariableSaw<false, false>(sync_in, buffer, sync_out, size); break;
    case OSC_SHAPE_CSAW: RenderCSaw<false, false>(sync_in, buffer, sync_out, size); break;
    case OSC_SHAPE_TRIANGLE: RenderTriangle<false, false>(sync_in, buffer, sync_out, size); break;
    case OSC_SHAPE_SINE: RenderSine<false, false>(sync_in, buffer, sync_out, size); break;
    case OSC_SHAPE_TRIANGLE_FOLD: RenderTriangleFold<false, false>(sync_in, buffer, sync_out, size); break;
    case OSC_SHAPE_SINE_FOLD: RenderSineFold<false, false>(sync_in, buffer, sync_out, size); break;
    default: RenderBuzz<false, false>(sync_in, buffer, sync_out, size); break;
  }
''')
# la tabla de metodos ya no se usa; Render pasa al final, detras de las plantillas
a = s.index('/* static */\nAnalogOscillator::RenderFn'); b = s.index('};\n', a) + 3
s = s[:a] + s[b:]
a = s.index('void AnalogOscillator::Render(\n'); b = s.index('\n}\n', a) + 3
render = s[a:b]
s = s[:a] + s[b:]
s = sub(s, '}  // namespace braids', render + '\n}  // namespace braids')
f.write_text(s)
h = T / 'braids/analog_oscillator.h'
t = h.read_text()
t = re.sub(r'  void (Render\w+)\(const uint8_t\*, int16_t\*, uint8_t\*, size_t\);',
           r'  template<bool SI, bool SO> void \1(const uint8_t*, int16_t*, uint8_t*, size_t);', t)
t = sub(t, '  static RenderFn fn_table_[];\n', '')
h.write_text(t)

# ---- digital_oscillator -----------------------------------------------------------------------------------------------
f = T / 'braids/digital_oscillator.cc'
s = f.read_text()
s = sub(s, 'if (*sync++ || *sync++) {', 'if (0) {')
s = s.replace('if (*sync++) {', 'if (0) {')


def digital(name, head, body):
    if name == 'Render':
        return head, body
    head = head.replace('int16_t* buffer', 'int16_t* __restrict buffer')
    loop = body.index('while (size')
    # fase e incremento en registros (donde el bucle los usaba como miembros)
    if re.search(r'\bphase_\b', body[loop:body.rindex('  }\n')]):
        if name in ('RenderBowed', 'RenderBlown', 'RenderFluted'):
            body = sub(body, '    phase_ += phase_increment_;\n', '')          # la fase no se usa en los modelos fisicos
        elif 'phase_ = phase' not in body:
            body = re.sub(r'\bphase_\b', 'ph', body)
            if not re.search(r'\bphase_increment_ (=|>>=|<<=)', body):
                body = re.sub(r'\bphase_increment_\b', 'pinc', body)
                body = '  const uint32_t pinc = this->phase_increment_;\n' + body
            body = '  uint32_t ph = this->phase_;\n' + body + '  this->phase_ = ph;\n'
    return head, body


s = rewrite(s, 'DigitalOscillator', digital)
# lo que avanzaba una vez por bloque de 24, a la misma velocidad con bloques de 32
s = sub(s, '  filtered_pitch = (15 * filtered_pitch + pitch) >> 4;\n',
        '  filtered_pitch = size > 24 ? (235 * filtered_pitch + 21 * pitch) >> 8 : (15 * filtered_pitch + pitch) >> 4;\n')
s = sub(s, '  smoothed_parameter_ = (3 * smoothed_parameter_ + (parameter_[0] << 1)) >> 2;\n',
        '  smoothed_parameter_ = size > 24 ? (22 * smoothed_parameter_ + 10 * (parameter_[0] << 1)) >> 5\n'
        '      : (3 * smoothed_parameter_ + (parameter_[0] << 1)) >> 2;\n')
s = sub(s, '(Random::GetWord() & 0xffff) < 0x4000', '(Random::GetWord() & 0xffff) < (size > 24 ? 0x5555u : 0x4000u)')
# ---- los algoritmos mas caros -------------------------------------------------------------------------------------------
# Tablas de ondas: en vez de leer 2 o 4 ondas y fundirlas en cada muestra (dos veces), la onda fundida (129 puntos) se
# calcula solo cuando cambian TIMB o COLR y se guarda en la memoria de retardos de la pista, que estos modelos no usan.
# Es la misma cuenta en otro orden: el redondeo cambia en pocas unidades de 16 bits.
s = sub(s, 'void DigitalOscillator::RenderWavetables(\n', """// delay_lines_.ks: [0..128] la onda fundida; [130..] de que se hizo
static const int16_t* BlendWaves(int16_t* ks, bool fresh, const uint8_t* a, const uint8_t* b, uint16_t x) {
  uint32_t* key = reinterpret_cast<uint32_t*>(ks + 132);
  const uint32_t ka = reinterpret_cast<uint32_t>(a), kb = reinterpret_cast<uint32_t>(b);
  if (fresh || key[0] != ka || key[1] != kb || key[2] != x) {
    key[0] = ka, key[1] = kb, key[2] = x;
    const int32_t mix = x;
    for (int16_t* p = ks; p != ks + 129; ++p) {
      const int32_t u = *a++;
      *p = (u << 8) + ((static_cast<int32_t>(*b++) - u) * mix >> 8) - 32768;
    }
  }
  return ks;
}

static const int16_t* BlendWaves4(int16_t* ks, bool fresh, const uint8_t* const w[2][2], uint16_t x, uint16_t y) {
  uint32_t* key = reinterpret_cast<uint32_t*>(ks + 132);
  const uint32_t ka = reinterpret_cast<uint32_t>(w[0][0]), kb = static_cast<uint32_t>(x) << 16 | y;
  if (fresh || key[0] != ka || key[1] != kb) {
    key[0] = ka, key[1] = kb, key[2] = 0x10000;
    const uint8_t *a = w[0][0], *b = w[0][1], *c = w[1][0], *d = w[1][1];
    const int32_t mx = x, my = y;
    for (int16_t* p = ks; p != ks + 129; ++p) {
      int32_t u = *a++, v = *c++;
      u = (u << 8) + ((static_cast<int32_t>(*b++) - u) * my >> 8);
      v = (v << 8) + ((static_cast<int32_t>(*d++) - v) * my >> 8);
      *p = u + ((v - u) * (mx >> 1) >> 15) - 32768;
    }
  }
  return ks;
}

void DigitalOscillator::RenderWavetables(
""")


def piece(name, start, end, new):
    """cambia en el metodo `name` lo que va de `start` a `end` (incluidos)"""
    global s
    head = s.index('void DigitalOscillator::%s(' % name)
    stop = s.index('\n}\n', head)
    a = s.index(start, head); b = s.index(end, a) + len(end)
    assert b <= stop + 3, name
    s = s[:a] + new + s[b:]


LOOP2 = """  while (size--) {
    // 2x naive oversampling.
    ph += phase_increment;
    int32_t sample = Interpolate824(table, ph >> 1) >> 1;
    ph += phase_increment;
    sample += Interpolate824(table, ph >> 1) >> 1;
    *buffer++ = sample;
  }
"""
piece('RenderWavetables', '  while (size--) {', '    *buffer++ = sample;\n  }\n',
      '  // con TIMB moviendose a cada bloque sale mejor fundir al vuelo; la tabla se hace cuando se queda quieto\n'
      '  uint32_t* want = reinterpret_cast<uint32_t*>(delay_lines_.ks + 140);\n'
      '  const uint32_t asked = reinterpret_cast<uint32_t>(wave[0]) ^ static_cast<uint32_t>(static_cast<uint16_t>(wave_pointer)) << 16;\n'
      '  const bool moving = init_ || *want != asked;\n  *want = asked;\n'
      '  if (moving) {\n    while (size--) {\n      ph += phase_increment;\n'
      '      int32_t sample = Crossfade(wave[0], wave[1], ph >> 1, wave_pointer) >> 1;\n      ph += phase_increment;\n'
      '      sample += Crossfade(wave[0], wave[1], ph >> 1, wave_pointer) >> 1;\n      *buffer++ = sample;\n    }\n'
      '    if (init_) reinterpret_cast<uint32_t*>(delay_lines_.ks + 132)[0] = 0;\n    init_ = false;\n    this->phase_ = ph;\n    return;\n  }\n'
      '  const int16_t* table = BlendWaves(delay_lines_.ks, false, wave[0], wave[1], wave_pointer);\n' + LOOP2)
piece('RenderWaveMap', '  while (size--) {', '    *buffer++ = sample;\n  }\n',
      '  const int16_t* table = BlendWaves4(delay_lines_.ks, init_, wave, wave_xfade[0], wave_xfade[1]);\n  init_ = false;\n' + LOOP2)
piece('RenderWaveParaphonic', '  while (size) {', '    size -= 2;\n  }\n',
      """  const int16_t* table = BlendWaves(delay_lines_.ks, init_, wave_1, wave_2, wave_xfade);
  init_ = false;
  const uint32_t phase_increment_1 = phase_increment[0];
  const uint32_t phase_increment_2 = phase_increment[1];
  const uint32_t phase_increment_3 = phase_increment[2];
  while (size--) {
    phase_0 += phase_increment_0;
    int32_t sample = Interpolate824(table, phase_0 >> 1);
    phase_1 += phase_increment_1;
    sample += Interpolate824(table, phase_1 >> 1);
    phase_2 += phase_increment_2;
    sample += Interpolate824(table, phase_2 >> 1);
    phase_3 += phase_increment_3;
    sample += Interpolate824(table, phase_3 >> 1);
    *buffer++ = sample >> 2;
  }
""")
# WAVE LINE: las dos ultimas zonas solo funden wave_1 y wave_2, fijas en el bloque; en las dos primeras, con TIMB quieto
# wave_0 y wave_1 son la misma onda y no hay nada que fundir
WL = """%s
      sample += Mix(first, second, balance);
      phase += phase_increment;
"""
p3 = ['Interpolate824(table, phase >> 1)', 'Interpolate824(table, (phase >> 1) & 0xfe000000)', 'Interpolate824(table, (phase >> 1) & 0xf8000000)']


def lines(a, b):
    one = '      first = %s;\n      second = %s;\n      sample += Mix(first, second, balance);\n      phase += phase_increment;\n' % (a, b)
    return '    while (size--) {\n      int32_t sample = 0;\n      int16_t first, second;\n' + one + one + '      *buffer++ = sample >> 1;\n    }\n'


piece('RenderWaveLine', '  if (parameter_[1] < 8192) {\n', '  if (parameter_[1] < 8192) {\n',
      '  const bool still = wave_0 == wave_1;\n'
      '  if (parameter_[1] < 8192 && still) {\n    const uint8_t* table = wave_1;\n'
      + lines(p3[1], p3[0]) +
      '  } else if (parameter_[1] >= 8192 && parameter_[1] < 16384 && still) {\n'
      '    const int16_t* table = BlendWaves(delay_lines_.ks, init_, wave_1, wave_2, smooth_xfade);\n    init_ = false;\n'
      + lines('Interpolate824(wave_1, phase >> 1)', p3[0]) +
      '  } else if (parameter_[1] < 8192) {\n')
piece('RenderWaveLine', '  } else if (parameter_[1] < 24576) {\n', '\n  phase_ = phase;',
      '  } else {\n    const int16_t* table = BlendWaves(delay_lines_.ks, init_, wave_1, wave_2, smooth_xfade);\n    init_ = false;\n'
      '    if (parameter_[1] < 24576) {\n' + lines(p3[0], p3[1]) + '    } else {\n' + lines(p3[1], p3[2]) + '    }\n  }\n  phase_ = phase;')
# HARMONICS: las 28 divisiones del reparto de armonicos, solo cuando cambian TIMB, COLR o el tono; los armonicos callados
# no se calculan; la fase de cada armonico se suma, no se multiplica
piece('RenderHarmonics', '  int32_t target_amplitude[kNumAdditiveHarmonics];\n', '  int32_t target_amplitude[kNumAdditiveHarmonics];\n',
      '  int32_t* target_amplitude = reinterpret_cast<int32_t*>(delay_lines_.ks);\n'
      '  uint32_t* key = reinterpret_cast<uint32_t*>(delay_lines_.ks + 64);\n'
      '  const uint32_t key_0 = static_cast<uint32_t>(parameter_[0]) << 16 | parameter_[1];\n')
piece('RenderHarmonics', '  int32_t peak = (', '  int32_t peak = (',
      '  if (init_ || key[0] != key_0 || key[1] != phase_increment) {\n  init_ = false;\n  key[0] = key_0, key[1] = phase_increment;\n  int32_t peak = (')
piece('RenderHarmonics', '    amplitude[i] = state_.hrm.amplitude[i];\n  }\n', '    amplitude[i] = state_.hrm.amplitude[i];\n  }\n',
      '  }\n  }\n  size_t top = 0;\n  for (size_t i = 0; i < kNumAdditiveHarmonics; ++i) {\n'
      '    amplitude[i] = state_.hrm.amplitude[i];\n    if (amplitude[i] || target_amplitude[i]) top = i + 1;\n  }\n')
piece('RenderHarmonics', '    for (size_t i = 0; i < kNumAdditiveHarmonics; ++i) {\n      out +=', '(target_amplitude[i] - amplitude[i]) >> 8;\n    }\n',
      """    uint32_t partial_phase = 0;
    const int32_t* target = target_amplitude;
    for (int32_t *a = amplitude, *stop = amplitude + top; a != stop; ++a) {
      partial_phase += phase;
      const int32_t level = *a;
      out += Interpolate824(wav_sine, partial_phase) * level >> 15;
      *a = level + ((*target++ - level) >> 8);
    }
""")
# Los bancos de osciladores: los mismos calculos recorriendo la memoria en orden, sin volver a buscar cada dato
piece('RenderStruckBell', '    for (size_t i = 0; i < kNumBellPartials; ++i) {\n      state_.add.partial_phase[i] +=', '>> 17;\n    }\n',
      """    uint32_t* phases = state_.add.partial_phase;
    const uint32_t* steps = state_.add.partial_phase_increment;
    const int32_t* levels = state_.add.partial_amplitude;
    for (const int32_t* stop = levels + kNumBellPartials; levels != stop; ) {
      const uint32_t p = *phases + *steps++;
      *phases++ = p;
      out += Interpolate824(wav_sine, p) * *levels++ >> 17;
    }
""")
piece('RenderStruckDrum', '    int32_t partials[kNumDrumPartials];\n', '      partials[i] = partial;\n    }\n',
      """    int32_t partials[kNumDrumPartials];
    {
      uint32_t* phases = state_.add.partial_phase;
      const uint32_t* steps = state_.add.partial_phase_increment;
      const int32_t* levels = state_.add.partial_amplitude;
      const int32_t* delta = deltas;
      for (int32_t *o = partials, *stop = partials + kNumDrumPartials; o != stop; ) {
        const uint32_t p = *phases + *steps++;
        *phases++ = p;
        const int32_t level = *levels++ + ((*delta++ * fade) >> 15);
        const int32_t partial = Interpolate824(wav_sine, p) * level >> 16;
        harmonics += partial;
        *o++ = partial;
      }
    }
""")
piece('RenderStruckDrum', '  int32_t fade = 0;\n', '  int32_t fade = 0;\n',
      '  int32_t fade = 0;\n  int32_t deltas[kNumDrumPartials];\n  for (size_t i = 0; i < kNumDrumPartials; ++i) {\n'
      '    deltas[i] = state_.add.target_partial_amplitude[i] - state_.add.partial_amplitude[i];\n  }\n')
piece('RenderGranularCloud', '    state_.grain[0].phase +=', 'lut_granular_envelope[state_.grain[3].envelope_phase >> 16] >> 17;\n',
      """    for (Grain *g = state_.grain, *stop = state_.grain + 4; g != stop; ++g) {
      const uint32_t p = g->phase + g->phase_increment;
      g->phase = p;
      const uint32_t e = g->envelope_phase + g->envelope_phase_increment;
      g->envelope_phase = e;
      sample += Interpolate824(wav_sine, p) * lut_granular_envelope[e >> 16] >> 17;
    }
""")
f.write_text(s)

# ---- macro_oscillator: los bloques pasan a 32 ---------------------------------------------------------------------------
h = T / 'braids/macro_oscillator.h'
t = h.read_text()
t = sub(t, 'uint8_t sync_buffer_[24];', 'uint8_t sync_buffer_[32];')
t = sub(t, 'int16_t temp_buffer_[24];', 'int16_t temp_buffer_[32];')
h.write_text(t)
f = T / 'braids/macro_oscillator.cc'
s = f.read_text()
s = s.replace('    int16_t* buffer,', '    int16_t* __restrict buffer,')
f.write_text(s)
# ---- 15-12: segunda pasada, sobre todo osciladores "analogicos" ---------------------------------------------------------
f = T / 'braids/macro_oscillator.cc'
s = re.sub(r'\n[ \t]+\n', '\n\n', f.read_text())
# SAW3 SQR3 TRI3 SIN3: tres osciladores sumados de una vez (antes: borrar, y tres pasadas con su multiplicacion); el
# redondeo cambia como mucho 2 en 16 bits
s = sub(s, """  std::fill(&buffer[0], &buffer[size], 0);
  for (size_t i = 0; i < 3; ++i) {
    analog_oscillator_[i].Render(sync, temp_buffer_, NULL, size);
    for (size_t j = 0; j < size; ++j) {
      buffer[j] += temp_buffer_[j] * 21 >> 6;
    }
  }
""", """  int32_t acc[32];
  analog_oscillator_[0].Render(sync, buffer, NULL, size);
  analog_oscillator_[1].Render(sync, temp_buffer_, NULL, size);
  for (size_t j = 0; j < size; ++j) acc[j] = buffer[j] + temp_buffer_[j];
  analog_oscillator_[2].Render(sync, temp_buffer_, NULL, size);
  for (size_t j = 0; j < size; ++j) buffer[j] = (acc[j] + temp_buffer_[j]) * 21 >> 6;
""")
# MORF: con COLR a cero no hay saturacion que calcular; en el ultimo tercio de TIMB la segunda onda no suena (balance 0)
s = sub(s, '  analog_oscillator_[1].Render(sync, shape_2, NULL, size);\n',
        '  if (balance) analog_oscillator_[1].Render(sync, shape_2, NULL, size);\n')
s = sub(s, """  while (size--) {
    int16_t sample = Mix(*shape_1++, *shape_2++, balance);
    int32_t shifted_sample = sample;
    lp_state += (shifted_sample - lp_state) * f >> 15;
    CLIP(lp_state)
    shifted_sample = lp_state + 32768;

    int16_t fuzzed = Interpolate88(ws_violent_overdrive, shifted_sample);
    *buffer++ = Mix(sample, fuzzed, fuzz_amount);
  }
""", """  if (!fuzz_amount) {
    while (size--) {
      int16_t sample = balance ? Mix(*shape_1, *shape_2++, balance) : *shape_1;
      lp_state += (sample - lp_state) * f >> 15;
      CLIP(lp_state)
      *shape_1++ = sample;
    }
  } else while (size--) {
    int16_t sample = balance ? Mix(*shape_1++, *shape_2++, balance) : *shape_1++;
    int32_t shifted_sample = sample;
    lp_state += (shifted_sample - lp_state) * f >> 15;
    CLIP(lp_state)
    shifted_sample = lp_state + 32768;

    int16_t fuzzed = Interpolate88(ws_violent_overdrive, shifted_sample);
    *buffer++ = Mix(sample, fuzzed, fuzz_amount);
  }
""")
f.write_text(s)

print('aligerado', T)
