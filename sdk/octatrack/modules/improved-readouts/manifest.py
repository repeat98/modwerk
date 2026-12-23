"""IMPROVED READOUTS -- finer envelope times for the AMP and the stock FILTER, read in ms;
the FILTER's BASE and WDTH, the EQUALIZER's and the DJ EQUALIZER's frequencies in Hz.

Envelopes: one call in the frame interrupt, `jsr 0x40004bd4` at 0x4000d0e4 (stock's last
step on the eight DSP track records), goes through ir_env, which then rewrites the
envelope values in the record. ColdFire only: the DSP's own envelopes play them.

Readouts, on the UI task: eleven knobs of four stock page descriptors get this module's
value formatter (descriptor + 0x102 + 4 * knob), BASE and WDTH also its dial drawer
(descriptor + 0x132 + 4 * knob): 13 words, pointers only. No DSP code.

One setting, ENVELOPE TIMES (PROJ > MODWERK > SETTINGS, the base's ot_settings table,
runtime.json): FINE, or STOCK for stock's envelope times, read in ms too.
"""

import os

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Proof, SymbolRef
from remix.stock_guard import stock_guard

_HERE = os.path.relpath(os.path.dirname(os.path.abspath(__file__)))

# The knob's value formatter word in its stock page descriptor, what stock keeps there, ours.
KNOBS = (
    (0x400D3A52, 0, "ir_amp_atk", "AMP ATK"),
    (0x400D3A56, 0x4003B3D0, "ir_amp_hold", "AMP HOLD"),
    (0x400D3A5A, 0x4003B408, "ir_amp_rel", "AMP REL"),
    (0x400D4874, 0, "ir_flt_base", "FILTER BASE"),
    (0x400D4878, 0, "ir_flt_wdth", "FILTER WDTH"),
    (0x400D4884, 0, "ir_flt_time", "FILTER ATK"),
    (0x400D4888, 0, "ir_flt_time", "FILTER DEC"),
    (0x400D4D2A, 0, "ir_eq_freq", "EQUALIZER FRQ1"),
    (0x400D4D36, 0, "ir_eq_freq", "EQUALIZER FRQ2"),
    (0x400D4EBC, 0, "ir_dj_low", "DJ EQUALIZER LS F"),
    (0x400D4EC4, 0, "ir_dj_high", "DJ EQUALIZER HS F"),
)

MODULE = Module(
    name="improved-readouts",
    key="IMPROVED READOUTS",
    kind=Kind.CF_PATCH,
    category=Category.FIXES,
    author="npp1993",
    author_url="https://github.com/npp1993",
    proof=Proof.UNTESTED,
    proof_note="Host gate; ot_emu runs.",
    doc="Finer AMP and FILTER envelope times, read in ms; FILTER, EQUALIZER and DJ EQUALIZER frequencies in Hz.",
    linked=(
        Linked("readouts", os.path.join(_HERE, "readouts_core.s")),
    ),
    symbol_refs=tuple(SymbolRef(word, stock, "readouts", symbol, knob + "'s value text") for word, stock, symbol, knob in KNOBS)
    + tuple(SymbolRef(word + 0x30, 0, "readouts", "ir_dial", knob + "'s dial") for word, _, _, knob in KNOBS
            if knob in ("FILTER BASE", "FILTER WDTH")),
    detours=(
        Detour(0x4000D0E4, stock_guard(0x4000d0e4, 6, "c5a498505b358f7c5ad3db70392392c5badbbb45682e27cd4035a45978ab5a56"),
               "readouts", "ir_env", "the frame's DSP track records: envelope times", kind="jsr"),
    ),
    gates=(Gate("modules/improved-readouts/verify.py", remix_arg=False),),
)
