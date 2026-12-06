"""Master Thru, prototype: static checks of the page unit (no firmware, no unit).

What a unit run must still show is in TESTING.md.
"""
import json
import re
from pathlib import Path

here = Path(__file__).resolve().parent
unit = (here / "unit.s").read_text()
manifest = (here / "manifest.py").read_text()

# The base's own patched bytes (sdk/machines/octatrack/events.json): every
# site with a length, mw_resolve_pb at 0x40031e74..0x40031e7d among them.
base_sites = []
def _walk(node):
    if isinstance(node, dict):
        if isinstance(node.get("site"), str) and isinstance(node.get("length"), int):
            base_sites.append((int(node["site"], 16), int(node["length"]), node.get("target", "?")))
        for v in node.values():
            _walk(v)
    elif isinstance(node, list):
        for v in node:
            _walk(v)
_walk(json.loads((here.parents[2] / "sdk/machines/octatrack/events.json").read_text()))
ours = [(int(a, 16), int(n)) for a, n in re.findall(r"stock_guard\((0x[0-9a-fA-F]+), (\d+),", manifest)]
clashes = [(hex(a), t) for a, n in ours for b, m, t in base_sites if a < b + m and b < a + n]
for site, target in clashes:
    print(f"       {site} overlaps the base's {target}")
checks = {
    "both detours found in the manifest": sorted(a for a, _ in ours) == [0x40031e6a, 0x40031e7e],
    "the base's resolver is in events.json": any(b == 0x40031e74 and m == 10 for b, m, _ in base_sites),
    "no detour touches a byte the base patches": not clashes,
    "the detour's target is global": ".global mt_pb, mt_amp" in unit,
    "the other tracks go on at stock's next instruction": "jmp     (0x40031e70).l" in unit,
    "the master returns through stock's exit": "jmp     (0x40031ed6).l" in unit,
    "the page is copied from the unit's own THRU page": "THRU_PAGE, 0x400d3308" in unit,
    "the selector gets the page 0x38 bytes in": "addi.l  #0x38,%d0" in unit,
    "PAN in THRU's empty slots 2 and 5": "moveq   #2,%d2\n        bsr.s   mt_pan" in unit and "moveq   #5,%d2\n        bsr.s   mt_pan" in unit,
    "six knobs on PLAYBACK, no link marks": "LINKS, 0x00111111" in unit,
    "the AMP page's other tracks go on at stock's next instruction": "jmp     (0x40031e84).l" in unit,
    "the AMP page is copied from the unit's own AMP page": "AMP_PAGE, 0x400d3950" in unit,
    "six knobs on AMP, no link marks, AMP SETUP's slots as stock": "AMP_LINKS, 0x11111111" in unit,
    "PAN> and >ATK": "MARK, 0x3e" in unit and "move.b  #MARK,(%a1)+" in unit,
    "the master keeps stock's name": "mt_name" not in unit,
}
for name, ok in checks.items():
    print(("[ OK ] " if ok else "[FAIL] ") + name)
raise SystemExit(0 if all(checks.values()) else 1)
