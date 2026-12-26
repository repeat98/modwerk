"""TRACK MUTES -- source guard and image notes. Behaviour gates need the ColdFire port and are not run here."""
import re
from pathlib import Path

source = Path(__file__).with_name("trackmutes.s").read_text(encoding="utf-8")
code = "\n".join(line.split("|", 1)[0] for line in source.splitlines())
# 0x80000003 / 0x100b14cf hold the current Part. 0.2.0 wrote the track there.
assert not re.search(r"0x80000003|0x100b14cf", code, re.I), "track-mutes must not touch the current Part"
assert re.search(r"\.equ\s+SEL_TRACK,\s*0x40083bf8", code), "track-mutes must select through stock 0x40083bf8"
assert len(re.findall(r"jsr\s+SEL_TRACK", code)) == 1, "track-mutes must select in one place"
print("track-mutes: selects through stock 0x40083bf8 and leaves the current Part alone")
print("track-mutes: no executed mute/focus gate yet (OFF must select on T, ON must mute on T)")
print("track-mutes: record ot_emu or unit results in TESTING.md; do not treat this print as a pass")
