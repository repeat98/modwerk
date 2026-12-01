# SPDX-License-Identifier: GPL-3.0-or-later
"""Run the linked 1.42 boot copier, MAIN sender, and stock AUDIO parser offline."""
import ctypes
import json
from pathlib import Path
import struct
import sys

from unicorn import Uc, UC_ARCH_M68K, UC_HOOK_CODE, UC_HOOK_MEM_WRITE, UC_MODE_BIG_ENDIAN
from unicorn.m68k_const import (
    UC_CPU_M68K_CFV4E, UC_M68K_REG_A7, UC_M68K_REG_D0, UC_M68K_REG_PC, UC_M68K_REG_SR,
)

MAIN = 0x40000400
DDR = 0x40000000
ALIAS = 0x48000000
RAM_BYTES = 0x8000000
RESERVE = 0x10000
STACK = 0x47FFF000
RET = 0x403FF000
HEAP = 0x444F0000
AUDIO_SAMPLES = 0x4004F750
AUDIO_DESCRIPTORS = 0x4404F754
PAGE = 2048


def cpu():
    machine = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
    machine.ctl_set_cpu_model(UC_CPU_M68K_CFV4E)
    return machine


def check_case(main, audio, layout, name, frames, *, oversize=(), fail_pcm=(), fail_allocation=False):
    memory = (ctypes.c_ubyte * RAM_BYTES)()
    sender = cpu()
    for alias in (DDR, ALIAS):
        sender.mem_map_ptr(alias, RAM_BYTES, 7, ctypes.addressof(memory))
    sender.mem_map(0x10000000, 0x10000)
    sender.mem_write(MAIN, main)
    receiver = cpu()
    receiver.mem_map(DDR, RAM_BYTES)
    receiver.mem_write(MAIN, audio)

    run_start, run_end = layout["ddr"]
    bss_start, bss_end = layout["bss"]
    end = run_start + RESERVE
    sentinel = b"\xa5" * RESERVE
    sender.mem_write(run_start, sentinel)
    boot_source = layout["runLoad"] - MAIN

    def run(machine, entry, stop, limit):
        machine.reg_write(UC_M68K_REG_SR, 0x2700)
        machine.reg_write(UC_M68K_REG_A7, STACK)
        machine.mem_write(STACK, struct.pack(">I", RET))
        machine.emu_start(entry, stop, count=limit)
        assert machine.reg_read(UC_M68K_REG_PC) == stop, hex(machine.reg_read(UC_M68K_REG_PC))

    run(sender, 0x400004B2, 0x400004BA, 100000)
    assert sender.reg_read(UC_M68K_REG_A7) == STACK - 16
    assert bytes(sender.mem_read(run_start, run_end - run_start)) == main[boot_source:boot_source + run_end - run_start]
    assert bytes(sender.mem_read(bss_start, bss_end - bss_start)) == bytes(bss_end - bss_start)
    assert bytes(sender.mem_read(bss_end, end - bss_end)) == sentinel[bss_end - run_start:]

    def base_writes(_machine, _access, address, size, _value, _context):
        physical = address if address < ALIAS else address - (ALIAS - DDR)
        assert bss_start <= physical and physical + size <= bss_end, (hex(address), size)

    for shift in (0, ALIAS - DDR):
        sender.hook_add(UC_HOOK_MEM_WRITE, base_writes, begin=run_start + shift, end=end + shift - 1)

    def pcm_for(slot, count):
        # An odd period spots duplicated or shifted pages and sector reads,
        # even when adjacent spans come from the same sample.
        period = 509
        pattern = struct.pack(f">{period}H", *(((slot + 1) * 257 + frame * 73) & 0xFFFF for frame in range(period)))
        return (pattern * ((count + period - 1) // period))[:2 * count]

    pcm = [pcm_for(slot, count) for slot, count in enumerate(frames)]
    slots = [
        b"SAMP" + bytes(4) + struct.pack(">I", 240001 if slot in oversize else count) + bytes(52) + pcm[slot]
        if count or slot in oversize else b""
        for slot, count in enumerate(frames)
    ]
    expected_frames = [
        count if slot not in oversize and not fail_allocation else 0 for slot, count in enumerate(frames)
    ]
    expected = b"".join(
        struct.pack(">I", count) + (bytes(2 * count) if slot in fail_pcm else pcm[slot][:2 * count])
        for slot, count in enumerate(expected_frames)
    )
    pages = (len(expected) + PAGE - 1) // PAGE
    kicks = []
    reads = []
    allocated = False
    released = False

    def boundary(machine, pc, _size, _context):
        nonlocal allocated, released
        sp = machine.reg_read(UC_M68K_REG_A7)
        value = 0
        if pc == 0x40082334:
            raise AssertionError("native aggregate builder ran")
        if pc == 0x401036D0:
            assert not allocated and struct.unpack(">I", machine.mem_read(sp + 4, 4))[0] == 2560
            allocated = not fail_allocation
            value = HEAP if allocated else 0
        elif pc == 0x401038D6:
            assert allocated and not released
            assert struct.unpack(">I", machine.mem_read(sp + 4, 4))[0] == HEAP
            assert len(kicks) == pages - 1
            machine.mem_write(HEAP, b"\xdd" * 2560)
            released = True
        elif pc == 0x4010F612:
            sector, length, dest = struct.unpack(">III", machine.mem_read(sp + 4, 12))
            slot, offset = sector // 1024 - 8, (sector % 1024) * 512
            assert 0 <= slot < 64 and 0 < length <= 2560 and length % 512 == 0
            assert dest == HEAP and allocated and not released and offset + length <= 512 * 1024
            reading_pcm = len(reads) >= 64
            reads.append((slot, offset, length))
            data = slots[slot][offset:offset + length]
            machine.mem_write(dest, data.ljust(length, b"\0"))
            value = int(reading_pcm and slot in fail_pcm)
        elif pc == 0x4000171E and len(kicks) == pages:
            machine.reg_write(UC_M68K_REG_PC, RET)
            machine.emu_stop()
            return
        elif pc == 0x40082F6A:
            index = struct.unpack(">H", machine.mem_read(0x1000000C, 2))[0]
            assert index == len(kicks) and index < pages
            receiver.mem_write(AUDIO_SAMPLES + PAGE * index, bytes(machine.mem_read(0x10000800, PAGE)))
            kicks.append(index)
        ret = struct.unpack(">I", machine.mem_read(sp, 4))[0]
        machine.reg_write(UC_M68K_REG_D0, value)
        machine.reg_write(UC_M68K_REG_A7, sp + 4)
        machine.reg_write(UC_M68K_REG_PC, ret)

    for pc in (0x40082334, 0x401036D0, 0x401038D6, 0x4010F612, 0x40082E9C,
               0x4000171E, 0x400829F4, 0x40082F6A):
        sender.hook_add(UC_HOOK_CODE, boundary, begin=pc, end=pc)

    # Leave the patched call site through the real native continuation.
    run(sender, 0x4008287A, 0x40082884, 200000)
    run(sender, 0x40082F90, RET, 200000000)
    assert len(kicks) == pages and released == allocated
    assert bytes(sender.mem_read(0x41BB32B0, 4)) == struct.pack(">I", 4)
    assert bytes(receiver.mem_read(AUDIO_SAMPLES, pages * PAGE)) == expected.ljust(pages * PAGE, b"\0")

    run(receiver, 0x40000D06, RET, 100000)
    cursor = AUDIO_SAMPLES
    for slot, count in enumerate(expected_frames):
        actual = struct.unpack(">II", receiver.mem_read(AUDIO_DESCRIPTORS + slot * 8, 8))
        assert actual == (count, cursor + 4), (slot, actual)
        cursor += 4 + 2 * count

    return {"case": name, "frames": sum(expected_frames), "pages": pages, "reads": len(reads),
            "reserved_bytes": RESERVE, "released_scratch": released}


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    main_image = (folder / "main.bin").read_bytes()
    audio_image = (folder / "audio.bin").read_bytes()
    addresses = json.loads((folder / "layout.json").read_text(encoding="utf-8"))
    cases = (
        ("all 64 slots full", [240000] * 64, {}),
        ("split count, split PCM and oversize header", [1021, 1024, 1, 256, 17] + [0] * 59, {"oversize": (4,)}),
        ("PCM read failure", [2048] + [0] * 63, {"fail_pcm": (0,)}),
        ("empty drive", [0] * 64, {}),
        ("no scratch", [240000] + [0] * 63, {"fail_allocation": True}),
    )
    print(json.dumps([check_case(main_image, audio_image, addresses, name, frames, **options)
                      for name, frames, options in cases]))
