"""Compare aligned tracks from two restored copies of the private Sidechain fixture."""
import json
from pathlib import Path
import struct
import sys

def read(run):
    meta = json.loads((run / "events.json").read_text())["T3 close"]
    data = (run / "T3 close.s16le").read_bytes()
    assert len(data) % 48 == 0
    return meta, list(struct.iter_unpack("<24h", data))

control, active = (read(Path(name)) for name in sys.argv[1:3])
before, reference = control
after, actual = active
assert before["fx"] == after["fx"] == [0]*12+[24]+[0]*3
assert len(reference) and len(actual)
common = min(len(reference), len(actual))
counts = [0]*24
peaks = [0]*24
for a, b in zip(reference, actual):
    for i, (x, y) in enumerate(zip(a, b)):
        counts[i] += x != y
        peaks[i] = max(peaks[i], abs(x))
assert peaks[12] and peaks[16] and any(peaks[2:4])
print(json.dumps(dict(frames=[len(reference),len(actual)], common=common,
    absolute_origins=[before["origin"], after["origin"]], differences=counts,
    control_peak=peaks,t5_fx2_setup=after.get("t5_fx2_setup"),controllers=after["controllers"], key_labels=after["compressor_key_labels"],
    keybus_wanted=after.get("keybus_wanted"), receipt=after["receipt"],errors=after["errors"]),indent=2))

assert before['origin'] == after['origin'] and len(actual) == len(reference)
assert before['receipt'][1][2] == 0 and after['receipt'][1][2] == 1
assert ['95cff696',6] in after['controllers'] and after['keybus_wanted']==1 and not after['errors']
assert all(counts[12:14]) and not any(counts[8:12]+counts[14:])
