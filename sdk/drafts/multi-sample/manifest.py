"""MULTI SAMPLE: a multisample track machine. CHROMATIC keys pick the sample that belongs to the note.

The keyboard goes through the base's ev_chromatic_* take hooks (runtime.json); the detours below are stock sites no hook
or other module uses: the sample loader, the pool, CLEAR TRACK and its undo. The tracks VOIC borrows are kept in
multi.work in the project folder (multi_keep.h).
"""

from remix.stock_guard import stock_guard
from remix.schema import Category, Detour, Kind, Linked, Module, Proof

MODULE = Module(
    name="multi-sample",
    key="MULTI SAMPLE",
    kind=Kind.CF_PATCH,
    doc="Track machine: large multisampled instruments, up to four voices.",
    category=Category.MACHINES, author="AForceTrulyEvil", author_url="https://github.com/AForceTrulyEvil",
    proof=Proof.HARDWARE, proof_note="Used by the author on one MKI (TESTING.md).",
    linked=(Linked("multi_sample", "modules/multi-sample/unit.s", cpu="5475", dram=True),
            Linked("multi_machine", "modules/multi-sample/multi_core.s", cpu="5475", dram=True)),
    detours=(Detour(0x4005f002, stock_guard(0x4005f002, 6, "c795d15df98294757622dce661b8b8c3b342919053a2a35af8466708fa1107dd"), "multi_machine", "multi_undo_all_entry",
                    "undo CLEAR TRACK on the voices too", pad_to=6),
             Detour(0x4005f0da, stock_guard(0x4005f0da, 6, "7c1382cc602c300f1dfc786efb14b1264355aa8f7ea4a326ebf9dca9ed65a975"), "multi_machine", "multi_undo_entry",
                    "undo CLEAR TRACK TRIGS on the voices too", pad_to=6),
             Detour(0x4005f128, stock_guard(0x4005f128, 6, "6fe4f12c9c37716969591b9ab17bc1fa9f47cdab6bd4c47def8a7217f73e60d8"), "multi_machine", "multi_clear_entry",
                    "CLEAR TRACK TRIGS clears the voices too", pad_to=6),
             Detour(0x400848f4, stock_guard(0x400848f4, 6, "62382c57d8d7c2c07143b455c576efeb3a26198d6c13b38f67e4dc5e38e6f840"), "multi_machine", "sf_info_entry",
                    "the browser row: no ERR on them", pad_to=6),
             Detour(0x40084c34, stock_guard(0x40084c34, 6, "fe8c2208ca8d26c39af1c4075bd39386e13bcbcf923de2e76c9c1ad7c2b359e3"), "multi_machine", "sf_fresh_entry",
                    "their slices again, after stock resets them", pad_to=6),
             Detour(0x40093ac2, stock_guard(0x40093ac2, 8, "b603f394276b036487d429a724a2a31336b62c2d86e2dacc00c45970c2f7c513"), "multi_machine", "sf_ext_entry",
                    "STATIC loads .sfz and .elmulti", pad_to=8),
             Detour(0x40093b12, stock_guard(0x40093b12, 6, "be035cb26af0d816ca822cad7821605d4c0c85326aa9187bb19fabaaee10ca20"), "multi_machine", "sf_parse_entry",
                    "their text instead of a WAV header", pad_to=6),
             Detour(0x40093c0a, stock_guard(0x40093c0a, 6, "4745dba8d0775eb3488675d3cc57112f1759027b7d157fdc196ec0352531f40d"), "multi_machine", "sf_size_entry",
                    "no file size check for them", pad_to=6),
             Detour(0x40093cee, stock_guard(0x40093cee, 10, "a675e91f495595a63a03792d27422f6f7e0beb869e44fc4da3c612acedd2fcf8"), "multi_machine", "sf_slices_entry",
                    "their slices", pad_to=10),
             Detour(0x40093d8e, stock_guard(0x40093d8e, 8, "4188c011b15b542069504650b5255aa65fc2070e5db616abc80c351043192457"), "multi_machine", "sf_first_entry",
                    "their first block", pad_to=8),
             Detour(0x40091f6e, stock_guard(0x40091f6e, 8, "43f4444707497289c5a142df552ffab1e42b48f350919f84b88fd87840d935a9"), "multi_machine", "sf_ring_entry",
                    "a starving MULTI voice reads the card first", pad_to=8),
             Detour(0x40007b1a, stock_guard(0x40007b1a, 8, "b2af53bf7cd422a05e769a185d969352a1e9e64f7b06b80fb5bc3a396d39f68b"), "multi_machine", "sf_prev_loop",
                    "the preview of a multisample keeps its loop", pad_to=8),
             Detour(0x400780a2, stock_guard(0x400780a2, 8, "d3700f24aca131ba7427ff4a271ad19fe57bf2ab3ba86c1397c91483734af296"), "multi_machine", "sf_weight_entry",
                    "the pool shows what a whole multisample weighs", pad_to=8),
             Detour(0x4009345c, stock_guard(0x4009345c, 8, "fdb5108edbf397acec4a3bf828913390ef63a2ecbc20c96225ee7710bc751dde"), "multi_machine", "sf_fetch_exit",
                    "a MULTI note waits for its first blocks", pad_to=8),
             Detour(0x40017e78, stock_guard(0x40017e78, 8, "ca0e2748da716f189ef5678b1f45efd14403edf3e213734eda507773d491e9b4"), "multi_machine", "sf_stream_entry",
                    "their streamed blocks", pad_to=8),
             Detour(0x40094630, stock_guard(0x40094630, 6, "1bce908d9407210feb99f0d32341e47feed974ede3fb8cf56fefc1175904cb32"), "multi_machine", "sf_trig_entry",
                    "their slice starts", pad_to=6),
             Detour(0x400931b6, stock_guard(0x400931b6, 8, "4188c011b15b542069504650b5255aa65fc2070e5db616abc80c351043192457"), "multi_machine", "sf_wave_entry",
                    "their waveform", pad_to=8),
             Detour(0x4007f234, stock_guard(0x4007f234, 8, "ac2e8825a78c9d9be4534d1e792b016ee8baa612dbb0eb3b7654895946660eb7"), "multi_machine", "sf_list_entry",
                    "the sample browser lists them", pad_to=8),
             Detour(0x4006c4be, stock_guard(0x4006c4be, 10, "252c0c8a656a7b5e60dfe6b41e96d32a1056a270fbfaeef8ea1efd5d6ab8f495"), "multi_machine", "sf_pick_entry",
                    "and previews them", pad_to=10),),
)
