"""Write tables.h: phase steps per semitone, the filter's g = tan(pi f / 44100) per FREQ step, the high-pass per HPF step (20 Hz to 5 kHz)
and the envelopes' share of the way per block, for 4 ms to 20 s down to -60 dB."""
import math
from pathlib import Path

PITCH = [round(2**24*440*2**((n-69)/12)/44100) for n in range(129)]
CUTOFF = [35*2**(i/15.6) for i in range(129)]
G = [round(2**15*math.tan(math.pi*f/44100)) for f in CUTOFF]

RATE = [round(2**16*(1-math.exp(-math.log(1000)*16/44100/(.004*5000**(i/127))))) for i in range(128)]

HP = [0]+[round(2**15*(1-math.exp(-2*math.pi*20*250**((i-1)/126)/44100))) for i in range(1,128)]
# 1/(1 + u/32768) in Q15, sampled every 512 in u = (g*h)>>13 (0..86220), for division-free SVF denominator.
INV = [min(32767, round((1 << 30) / (32768 + 512 * i))) for i in range(172)]


def text():
    rows = []
    for kind, name, values in (('uint32_t','float_step',PITCH), ('uint16_t','float_g',G), ('uint16_t','float_rate',RATE), ('uint16_t','float_hp',HP), ('uint16_t','float_inv',INV)):
        body = '\n'.join('    '+' '.join(f'{v},' for v in values[i:i+10]) for i in range(0,len(values),10))
        rows.append(f'static const {kind} {name}[{len(values)}] = {{\n{body}\n}};\n')
    return '// SPDX-License-Identifier: MIT\n// Written by gen_tables.py.\n'+''.join(rows)


if __name__ == '__main__':
    Path(__file__).with_name('tables.h').write_text(text())
