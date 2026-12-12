"""Generate original numeric tables. Run with Python 3."""
import math
from pathlib import Path
out = Path(__file__).parent
exp_curve = [round((math.exp(4*i/256)-1)/math.expm1(4)*(1<<24)) for i in range(257)]
(out/"exp.inc").write_text(",\n".join(", ".join(map(str,exp_curve[i:i+8])) for i in range(0,257,8))+"\n")
# g = tan(pi * fc/fs), fc exponentially spaced from 35 Hz to 16 kHz.
g = [math.tan(math.pi*(35*(16000/35)**(i/128))/44100) for i in range(129)]
(out/"cutoff.inc").write_text(",\n".join(f"{x:.16g}" for x in g)+"\n")
