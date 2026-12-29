"""Check audible control paths in the host model only."""
from reference import CONTROLS, RATE, hit

default = hit(17)
assert 10000 < max(map(abs, default)) <= 28000
assert hit(18) != default
assert hit(17, FIXD=1) == hit(18, FIXD=1)
for control in CONTROLS:
    key = control["name"]
    assert hit(17, **{key: 0}) != hit(17, **{key: control["count"]-1}), key
for limit in (False, True):
    frames = hit(**{c["name"]: c["count"]-1 if limit else 0 for c in CONTROLS})
    assert len(frames) < 2 * RATE
    assert max(map(abs, frames[-128:])) < 16
print("Host reference passed: 12 controls, fixed/variable hits, extremes and tail decay")
