"""Compare verified Sprint 02 MAIN WAVs on their first nonzero stereo frame."""
import hashlib
import io
import sys
import zipfile

import numpy as np
from scipy.io import wavfile

hashes = {
    "drybase": "714b614bf90cb5191e584c9f8b05b2cf385e717bb7be7789867b6a8d83550a69",
    "dormant": "a26e8adc519c2646f98bb97e9317383068d92f06932b519aebc39be7ced665a9",
}
audio = []
onsets = []
with zipfile.ZipFile(sys.argv[1]) as captures:
    for name, digest in hashes.items():
        data = captures.read(f"sprint02/live-{name}_core0.wav")
        assert hashlib.sha256(data).hexdigest() == digest
        rate, slots = wavfile.read(io.BytesIO(data))
        assert rate == 44100 and slots.shape[1] == 8
        main = slots[:, 2:4] >> 8
        onset = int(np.flatnonzero(main.any(axis=1))[0])
        print(name, "frames", len(main), "first nonzero MAIN frame", onset)
        audio.append(main)
        onsets.append(onset)
stock, bypass = audio
same = min(len(stock), len(bypass))
print("same-index mismatched words", np.count_nonzero(stock[:same] != bypass[:same]))
a, b = [v[i:] for v, i in zip(audio, onsets)]
common = min(len(a), len(b))
residual = a[:common] - b[:common]
print("aligned frames", common, "unequal L/R", np.count_nonzero(residual, axis=0),
      "peak absolute residual", np.abs(residual).max(), "unpaired tails", len(a)-common, len(b)-common)
assert common == 71932 and not residual.any()
