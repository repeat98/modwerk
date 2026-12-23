// SPDX-License-Identifier: MIT
// El puente entre la maquina (C) y el oscilador de Braids (C++, Emilie Gillet, MIT): un MacroOscillator por pista.
#include "braids/macro_oscillator.h"

// En crudo: un array de objetos pediria constructor estatico, y en un modulo no hay quien lo llame (Init hace el trabajo)
static uint32_t store[8][(sizeof(braids::MacroOscillator) + 3) / 4];
static inline braids::MacroOscillator &osc(unsigned track) {
  return *reinterpret_cast<braids::MacroOscillator *>(store[track]);
}

// Braids solo pide memset de la biblioteca. Corre dentro de la interrupcion de audio (al iniciar una pista y al cambiar
// de modelo): de cuatro en cuatro, que byte a byte los 17 KB de un oscilador se comian un frame entero.
extern "C" void *memset(void *dst, int c, size_t n) {
  volatile uint8_t *d = static_cast<volatile uint8_t *>(dst);
  const uint32_t b = static_cast<uint8_t>(c);
  const uint32_t w = b << 24 | b << 16 | b << 8 | b;
  while (n && (reinterpret_cast<uintptr_t>(d) & 3)) *d++ = static_cast<uint8_t>(b), --n;
  volatile uint32_t *l = reinterpret_cast<volatile uint32_t *>(d);
  for (; n >= 16; n -= 16) l[0] = w, l[1] = w, l[2] = w, l[3] = w, l += 4;
  for (; n >= 4; n -= 4) *l++ = w;
  d = reinterpret_cast<volatile uint8_t *>(l);
  while (n--) *d++ = static_cast<uint8_t>(b);
  return dst;
}

extern "C" void braids_init(unsigned track) {
  memset(store[track], 0, sizeof(store[track]));
  osc(track).Init();
}

// 16 o 32 muestras (varios modelos calculan de dos en dos: nunca un trozo impar)
extern "C" void braids_block(unsigned track, int shape, int pitch, int timbre, int color, int strike, int16_t *out, unsigned size) {
  static uint8_t carry[8] __attribute__((section(".data"))) = {0};
  const uint8_t *const sync = 0;      // no hay entrada de sincronia (aligera.py)
  braids::MacroOscillator &o = osc(track);
  o.set_shape(static_cast<braids::MacroOscillatorShape>(shape));
  o.set_pitch(static_cast<int16_t>(pitch));
  o.set_parameters(static_cast<int16_t>(timbre), static_cast<int16_t>(color));
  if (strike) o.Strike();
  // VOWEL, STRUCK BELL y STRUCK DRUM avanzan su envolvente una vez por llamada (en el modulo, 4000 por segundo): se
  // parte el bloque para que salga una cada 12 muestras de media, 3675 por segundo
  if (shape == braids::MACRO_OSC_SHAPE_VOWEL || shape == braids::MACRO_OSC_SHAPE_STRUCK_BELL ||
      shape == braids::MACRO_OSC_SHAPE_STRUCK_DRUM) {
    unsigned due = carry[track] + size, calls = 0;
    while (due >= 12) due -= 12, ++calls;
    carry[track] = static_cast<uint8_t>(due);
    for (; calls > 1; --calls) {
      const unsigned part = (size / calls + 1) & ~1u;
      o.Render(sync, out, part);
      out += part, size -= part;
    }
  }
  o.Render(sync, out, size);
}