"""PICKUP FREE LOOP -- optional TMPO GRAB/OFF and TSTR OFF on PICKUP machines."""

from remix.schema import Category, Detour, Gate, Kind, Linked, Module, Poke, Proof, SymbolRef
from remix.stock_guard import stock_guard

H = bytes.fromhex
SWITCH2 = 0x40046F10

MODULE = Module(
    name="pickup-free-loop",
    key="PICKUP FREE LOOP",
    kind=Kind.CF_PATCH,
    doc=(
        "Adds TMPO (GRAB / OFF, default GRAB) and unlocks TSTR = OFF "
        "(OFF / AUTO / NORM / BEAT, default AUTO) on PICKUP Page 2 SRC SETUP "
        "so Pickup tracks can stop modifying project tempo and play unstretched."
    ),
    category=Category.MACHINES,  # octabam schema has no PLAYBACK; octamod.module.json category is playback (same as repitch)
    author="bgeorge77",
    author_url="https://github.com/bgeorge77",
    proof=Proof.HARDWARE,
    proof_note="MKII hardware record for shipped package e9a1acc9a32d3333 (details in TESTING.md).",
    linked=(
        Linked("pickup_free_loop", "modules/pickup-free-loop/pickup_free_loop.s"),
    ),
    detours=(
        Detour(
            0x40095F6E,
            stock_guard(0x40095F6E, 10, "0bdfcb746dcbca86da79673df0b426ed9f52a048b28efc463c0189d06d3218e8"),
            "pickup_free_loop",
            "pt_rec_tempo",
            "recorder_finish_tempo: skip project set_tempo24 and match BPMx24 when TMPO=OFF",
            pad_to=10,
        ),
        Detour(
            0x4000527A,
            stock_guard(0x4000527A, 10, "aba0171a891360d4562ce62a8c39b7ed9b16a765ee5f1a9317065926e4f6638d"),
            "pickup_free_loop",
            "pt_sync_tempo",
            "pickup_sync_tempo: skip project set_tempo24 and match BPMx24 when TMPO=OFF",
            pad_to=10,
        ),
        Detour(
            0x40006C92,
            stock_guard(0x40006C92, 10, "c7eeb667b12fdedef19baa9b75a1b234cc7bdacfd8f068dc7e61061c0fe6d5d1"),
            "pickup_free_loop",
            "pt_dub_check",
            "Pickup overdub check: skip nudge and bpm24==tempo24 abort when raw TSTR=OFF",
            pad_to=10,
        ),
        Detour(
            0x40007D9C,
            stock_guard(0x40007D9C, 12, "0f3d65c1e01a9ca475f3f80136688ca16ca6f9c3b131fa4a3e225cf9fa6e2dc1"),
            "pickup_free_loop",
            "pt_tstr_clamp",
            "Pickup renderer: allow only raw TSTR=OFF past PICKUP NORM clamp",
            pad_to=12,
        ),
    ),
    symbol_refs=(
        SymbolRef(
            0x400D3746,
            0x00000000,
            "pickup_free_loop",
            "tmpo_fmt",
            "PICKUP Page 2 slot A formatter (GRAB / OFF)",
        ),
    ),
    pokes=(
        Poke(
            0x400D369E,
            stock_guard(0x400D369E, 6, "4f75f404caaa58887ea49f275e1ea9f465aa7e4552093539ee878ec5377343c0"),
            b"TMPO\x00\x00",
            "PICKUP Page 2 slot A label: TMPO",
        ),
        Poke(
            0x400D3716,
            stock_guard(0x400D3716, 4, "6d58692645c9d1cfaf13541cbd258f86193ef63c2f1d38f6bbca9617372d7bd6"),
            H("00000002"),
            "PICKUP Page 2 slot A position count: 2 (GRAB / OFF)",
        ),
        Poke(
            0x400D3776,
            stock_guard(0x400D3776, 4, "df3f619804a92fdb4057192dc43dd748ea778adc52bc498ce80524c014b81119"),
            SWITCH2.to_bytes(4, "big"),
            "PICKUP Page 2 slot A widget: stock 2-position selector (MODWERK_PAGE_SWITCH)",
        ),
        Poke(
            0x400D37F2,
            stock_guard(0x400D37F2, 4, "7ed331cb36cc9eba05e77875f524a67e5a24e3fe567f91d79302eb94957f680b"),
            H("01110111"),
            "PICKUP Page 2 default row: slot A = 0 (GRAB), slot E = 1 (AUTO)",
        ),
        Poke(
            0x400D36F6,
            stock_guard(0x400D36F6, 4, "b40711a88c7039756fb8a73827eabe2c0fe5a0346ca7e0a104adc0fc764f528d"),
            H("00000000"),
            "PICKUP Page 2 slot E TSTR minimum: 1 (AUTO) -> 0 (OFF)",
        ),
        Poke(
            0x400D3726,
            stock_guard(0x400D3726, 4, "88185d128d9922e0e6bcd32b07b6c7f20f27968eab447a1d8d1cdf250f79f7d3"),
            H("00000004"),
            "PICKUP Page 2 slot E TSTR count: 3 -> 4 (OFF / AUTO / NORM / BEAT)",
        ),
    ),
    gates=(Gate("modules/pickup-free-loop/verify.py", remix_arg=False),),
)
