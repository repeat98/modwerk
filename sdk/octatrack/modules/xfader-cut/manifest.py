"""XFADER CUT -- MIN* and MAX* on the scenes' volumes (XLV and AMP XVOL): a cut, not a fade.

Nine stock sites: for each volume, the two places that set it while SCENE A or B
is held, and the text that shows it; the two that draw XVOL's knob; and one in the audio frame, after stock has
blended the scenes, where the cut is made. That one rests: ev_in_use answers 0
while no star is about, and the base puts stock's bytes back there. See unit.s.
"""

import os

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Proof
from remix.stock_guard import stock_guard

_HERE = os.path.relpath(os.path.dirname(os.path.realpath(__file__))).replace("\\", "/")

MODULE = Module(
    name="xfader-cut",
    key="XFADER CUT",
    kind=Kind.CF_PATCH,
    doc="MIN* and MAX* on the scenes' track level and amp volume: the crossfader cuts instead of fading.",
    category=Category.PARTS,
    author="jonathanwardle1992-beep",
    author_url="https://github.com/jonathanwardle1992-beep",
    proof=Proof.UNTESTED,
    linked=(Linked("unit", f"{_HERE}/unit.s", cpu="5475", dram=True),),
    detours=(
        Detour(0x40053130, stock_guard(0x40053130, 12, "fe68280b554b7d3887da072760600b22073cdc7bb23d61c53a5e5c8a68c46be6"),
               "unit", "xc_enc_a", "SCENE A held + LEVEL: MIN / MAX, and past them MIN* / MAX*", kind="jmp", pad_to=12),
        Detour(0x400536D6, stock_guard(0x400536d6, 10, "af1b82a1813cd976c29a262ce8ea58e3dfc91d06b014713ba4990f6a00824d05"),
               "unit", "xc_enc_b", "SCENE B held + LEVEL: the same", kind="jmp", pad_to=10),
        Detour(0x4004DA92, stock_guard(0x4004da92, 6, "4995560260b6e0fc276749f1c0b3fa138b960fd53096b9e0651c96a7bfb513d2"),
               "unit", "xc_box", "the XLV box: the star, and with one on either side the contour", kind="jmp"),
        Detour(0x40053350, stock_guard(0x40053350, 6, "655d6cde4464d3fc4b96a5d4042196495b50b875d84102083b78853d87049b33"),
               "unit", "xc_pre_a", "SCENE A held + AMP encoder F: MIN* / MAX* on XVOL", kind="jmp"),
        Detour(0x40053920, stock_guard(0x40053920, 6, "655d6cde4464d3fc4b96a5d4042196495b50b875d84102083b78853d87049b33"),
               "unit", "xc_pre_b", "SCENE B held + AMP encoder F: the same", kind="jmp"),
        Detour(0x4003B484, stock_guard(0x4003b484, 8, "91fea154aed7ca7f7aed1e03380f8eba791542d2f01b3f4a9b173e2dec9df118"),
               "unit", "xc_text", "XVOL's text: MIN* and MAX*", kind="jmp", pad_to=8),
        Detour(0x400476FE, stock_guard(0x400476fe, 12, "e3d657e316cfb23bb4ee0f1ea912140fa34e117edaca45ae6bbd871f04fb2571"),
               "unit", "xc_knob_a", "XVOL's knob, one of two places: in a held scene's box, with a star on either side, the contour", kind="jmp", pad_to=12),
        Detour(0x4004776E, stock_guard(0x4004776e, 12, "e3d657e316cfb23bb4ee0f1ea912140fa34e117edaca45ae6bbd871f04fb2571"),
               "unit", "xc_knob_b", "XVOL's knob, the other place: it lies flat for a star", kind="jmp", pad_to=12),
        Detour(0x4000CF40, stock_guard(0x4000cf40, 10, "25eedca3ae67b6c17714f4ce915600d371afead701336eb42c2cbf6d08f8c670"),
               "unit", "xc_join", "the audio frame, after the scenes' blend: the cut (rests while there is no star)", kind="jmp", pad_to=10),
    ),
    gates=(Gate("modules/xfader-cut/verify.py", remix_arg=False),),
)
