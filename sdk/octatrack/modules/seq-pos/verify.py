"""Seq Pos readiness gate (print + Play Modes site-guard lock).

Does not prove audible address-mode, Keep, or catalog readiness.
This listing claims no 0x400a2d6a Detour: Play Modes owns that site until
ev_audio_step lands (ot_reserved_64 / #2271). The Play Modes stock_guard is
still checked so the conflict site has not drifted under us.
"""

from __future__ import annotations

import pathlib
import re
import sys

_HERE = pathlib.Path(__file__).resolve().parent
_SDK = _HERE.parents[1]  # …/sdk/octatrack/modules/seq-pos → sdk/
_AUDIO_STEP = 0x400A2D6A
_GUARD_LEN = 6
_HASH_RE = re.compile(
    r"stock_guard\(\s*0x400[aA]2[dD]6[aA]\s*,\s*6\s*,\s*"
    r'"([0-9a-f]{64})"',
)


def _guard_hash(path: pathlib.Path) -> str:
    text = path.read_text(encoding="utf-8")
    match = _HASH_RE.search(text)
    if not match:
        raise SystemExit(f"seq-pos: missing stock_guard for 0x{_AUDIO_STEP:x} in {path}")
    return match.group(1)


print(
    "seq-pos: production SPOS@37; symbols "
    "sp_dest_audio_init, sp_audio_step, sp_on_store, sp_map, "
    "sp_level, sp_off, sp_module_key, sp_module_enc, "
    "sp_pos_w, sp_en, sp_len, sp_lfo_pmtr, sp_toast; "
    "USB contributes ot_lfo_pmtr_dest (order 80) + module_key/module_enc; "
    "no Detour at 0x400a2d6a on this listing (Play Modes owns the site); "
    "conflicts with playmodes until ev_audio_step"
)
print("seq-pos: lea-free after MOP-61; base owns 0x4000d042")

pm_path = _SDK / "octabam" / "modules" / "playmodes" / "manifest.py"
# Mirror may not have run yet in a bare checkout — also accept octatrack path.
if not pm_path.is_file():
    pm_path = _SDK / "octatrack" / "modules" / "playmodes" / "manifest.py"
pm_hash = _guard_hash(pm_path)
print(
    f"seq-pos: MOP-92 site lock OK — Play Modes still owns 0x{_AUDIO_STEP:x} "
    f"len {_GUARD_LEN} ({pm_hash[:12]}…); seq-pos does not Detour it here"
)
print(
    "seq-pos: upstream main reserves ot_reserved_64 for ev_audio_step (#2271 "
    "reverted from 0.8.4); listing waits to subscribe sp_ev_audio_step; "
    "see evidence/base-ev-audio-step-impl-mop102-2026-11-24.md"
)
print(
    "seq-pos: audible SPOS still open (MOP-110 fixture tip; MOP-83 gate closed; "
    "remapper peeks after MOP-92/101/102)"
)
sys.exit(0)
