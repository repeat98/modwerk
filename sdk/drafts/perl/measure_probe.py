"""Compare the active T1 tone and energy across probe and unity-control captures."""
import argparse
import numpy as np
from scipy.io import wavfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("unity")
parser.add_argument("candidate")
args = parser.parse_args()
rate, unity = wavfile.read(args.unity)
candidate_rate, candidate = wavfile.read(args.candidate)
assert candidate_rate == rate == 44100
assert unity.ndim == candidate.ndim == 2 and unity.shape[1] == candidate.shape[1]
# Use the last second of signal, skipping boot and SD-card startup.
def segment(x):
    active = np.flatnonzero(np.any(x != 0, axis=1))
    if not active.size:
        raise ValueError("Silent capture")
    start = max(active[0], active[-1] + 1 - rate)
    return x[start:active[-1]+1].astype(float) / 2**31, start

a, start_a = segment(unity)
b, start_b = segment(candidate)
length = min(len(a),len(b))
a, b = a[-length:], b[-length:]
print("active comparison frames",length,"window starts",start_a,start_b)
for slot in range(a.shape[1]):
    ref, obs = a[:,slot], b[:,slot]
    den = np.linalg.norm(ref)
    if not den:
        continue
    rms = np.linalg.norm(obs) / den
    print(f"slot {slot}: RMS ratio {rms:.7f}", end="")
    for hz in (300,350,400):
        tone = np.exp(-2j*np.pi*hz*np.arange(length)/rate)*np.hanning(length)
        coef = abs(ref @ tone)
        if coef > 0.0001:
            print(f", {hz}Hz {abs(obs @ tone)/coef:.6f}",end="")
    print()
