"""RLEN PLEN -- a recorder length equal to one loop of the track's pattern.

Sam Banks's octabam module (MIT), ported from sambanks/octabam at
ad1523f2cb1f45d5d1ef6b21be62a562e9dfb8e2 (modules/rlen-plen). plen_cave.s is
his file, byte for byte; upstream/README.md is his README. This manifest is
his, translated to Modwerk's form: every stock span is an address/length/
SHA-256 guard (remix.stock_guard), no stock bytes are written here.

RLEN counts master-clock 16ths and stops at 64, so a 1/4X track cannot
record its own 16-bar pattern at a fixed length; MAX has no length (the
recording ends at the next recorder trig), which is why a manual loop needs
TRIG ONE2 and a second press. This module adds RLEN value 65, drawn PLEN:
one press under TRIG ONE + QREC PLEN records exactly the next pass and stops.

One DRAM unit, three entries:

  cave    jsr-detoured at 0x40006da6, the arm converter's RLEN read
          (replayed). Raw 65 computes L = len x ticks[scale] x 2,646,000 /
          tempo24, rounded to nearest, and rejoins the fixed-RLEN path at
          0x40006e18 with d4 = L. Length and scale are the playing pattern's
          (bank 0x800065bd, pattern 0x800065be), or the recording track's in
          PER TRACK mode; ticks per step from the sequencer's table 0x400aba50.
  screen  the RECORDING SETUP drawer's push of the stock RLEN formatter
          (0x4002fb10) replayed with `fmt` pushed instead.
  fmt     fmt(buf, value): 65 -> the stock "PLEN" string, else the stock
          RLEN formatter (1..64, MAX).

Plus three pokes: the RLEN descriptor count 65 -> 66 (the setup editor
clamps by it, so the encoder reaches PLEN), and the part validator's
hard-coded 64 -> 65 twice (it runs on every bank load and would rewrite a
stored 65 to MAX). Raw 0..64 keep their meaning. Once the module is removed,
the stock validator turns a saved PLEN back into MAX on the next bank load.

No base hook covers these sites (the base's events offer no recorder arm or
RECORDING SETUP hook), so all five stay module-local guarded sites.
RECORDER LOOP FIX's spacing cave (hook 0x40006e0c) sits on the same arm path,
after this module's hook: the PLEN path rejoins at 0x40006e18, past it, so a
PLEN take is never respaced. The two write disjoint bytes; test them together.

Upstream drops: octabam's registry and evidence fields (Modwerk's manifest
and TESTING.md carry them). Nothing else of octabam's infrastructure was used.
"""

import hashlib

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Poke, Proof
from remix.stock_guard import stock_guard

CONV_HOOK = 0x40006da6           # mvs.b 2(a4),d0; addq.l #1,d0
SCREEN_SITE = 0x4002fb10         # move.l d4,-(sp); pea pc(0x4002f224)
RLEN_COUNT = 0x400d3c74 + 0xd2 + 2 * 4   # RLEN descriptor entry 8, slot 2, u32
VALIDATOR_CMP = 0x40002c72       # moveq #64,d1 -> #65
VALIDATOR_SET = 0x40002c78       # moveq #64,d3 -> #65

# The author's cave as he linked it at 0x400d7980 (position-independent): his
# bytes, authored code, not stock. The build links a second copy there and
# compares, so a source or toolchain drift fails loudly.
PLEN_CAVE_SHA256 = "71034f88ddf69260b405d54708b9b2d13021a3878940758721f0ec79d78e7ab0"

MODULE = Module(
    name="rlen-plen",
    key="RLEN PLEN",
    kind=Kind.CF_PATCH,
    doc="Adds PLEN to RLEN: a recording lasts one loop of the track's pattern, so TRIG ONE with QREC PLEN records the next pass and stops.",
    category=Category.MACHINES, author="sambanks", author_url="https://github.com/sambanks",
    proof=Proof.UNTESTED,
    proof_note="Modwerk port not yet run on a unit; upstream: cursory testing on the author's MKII (octabam, 16 Oct 2026).",
    linked=(
        Linked("plen", "modules/rlen-plen/plen_cave.s", dram=True,
               reference=(0x400d7980, PLEN_CAVE_SHA256)),
    ),
    detours=(
        Detour(CONV_HOOK, stock_guard(CONV_HOOK, 6, "adbe8130ae1d5133f2979bca925db94b53bbf0cd04ab805d5e0b359c86ead9f8"),
               "plen", "plen_cave", "RLEN 65 = PLEN: length := one pattern loop on the track's scale", kind="jsr"),
        Detour(SCREEN_SITE, stock_guard(SCREEN_SITE, 6, "1b8e08021ff89b5bc884ff3a2007e1314dece91eaab7bec9dba297cddd743779"),
               "plen", "plen_screen", "RECORDING SETUP: the RLEN formatter push, PLEN drawn", kind="jsr"),
    ),
    pokes=(
        Poke(RLEN_COUNT, stock_guard(RLEN_COUNT, 4, "03e3c2420f5066a5fa6e36735ed8cc4f6a251046263e1a6024f009deeee3b952"),
             (66).to_bytes(4, "big"), "RLEN count 65 -> 66"),
        Poke(VALIDATOR_CMP, stock_guard(VALIDATOR_CMP, 2, "031468276c29ec25fb600734e76eae95fcca9c3e144bdc5870a02bdfd33fd665"),
             bytes.fromhex("7241"), "part validator: RLEN 64 -> 65"),
        Poke(VALIDATOR_SET, stock_guard(VALIDATOR_SET, 2, "c9af79e3adbca032f900fc97ec56a8751efc38465145eaa97cfcf1fc8ca0b615"),
             bytes.fromhex("7641"), "part validator: RLEN 64 -> 65"),
    ),
    gates=(Gate("modules/rlen-plen/verify.py", remix_arg=False),),
)
