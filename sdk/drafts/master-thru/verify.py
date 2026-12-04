"""Master Thru, prototype: static checks of the page unit (no firmware, no unit).

What a unit run must still show is in TESTING.md.
"""
from pathlib import Path

unit = (Path(__file__).resolve().parent / "unit.s").read_text()
checks = {
    "the detour's target is global": ".global mt_pb, mt_amp, mt_name" in unit,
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
    "the master's name": '.asciz  "MASTER+THRU"' in unit,
}
for name, ok in checks.items():
    print(("[ OK ] " if ok else "[FAIL] ") + name)
raise SystemExit(0 if all(checks.values()) else 1)
