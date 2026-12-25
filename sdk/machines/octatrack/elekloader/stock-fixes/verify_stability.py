#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Adapted from sambanks/octabam 513012d tools/verify/verify_{timer_fix,part_switch_fix,lfo_reload}.py
and ed57b9c51 verify_clock_fix.py. See LICENSE.octabam.
Run with the original MAIN section and a private Modwerk build directory.
"""
import hashlib
import json
from pathlib import Path
import random
import sys

try:
    from unicorn import Uc, UC_ARCH_M68K, UC_HOOK_CODE, UC_HOOK_MEM_WRITE, UC_MODE_BIG_ENDIAN, m68k_const
    from unicorn.m68k_const import (UC_CPU_M68K_CFV4E, UC_M68K_REG_PC, UC_M68K_REG_A0, UC_M68K_REG_A1,
                                    UC_M68K_REG_A2, UC_M68K_REG_A3, UC_M68K_REG_A4, UC_M68K_REG_A7, UC_M68K_REG_D0,
                                    UC_M68K_REG_D1, UC_M68K_REG_D2, UC_M68K_REG_D3, UC_M68K_REG_D4,
                                    UC_M68K_REG_D5, UC_M68K_REG_D6)
except ModuleNotFoundError:
    raise SystemExit("verify_stability.py needs the Python package unicorn with ColdFire support")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import run_pack  # noqa: E402

if not __debug__ or len(sys.argv) != 3:
    raise SystemExit("Use python3 verify_stability.py ORIGINAL_MAIN_SECTION BUILD_DIR (assertions enabled)")

# Use the actual linked .run and detours. No synthetic runtime or downloaded OS.
def images():
    stock, build = map(Path, sys.argv[1:3])
    raw = stock.read_bytes()
    if hashlib.sha256(raw).hexdigest() != '164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e':
        raise ValueError('Expected the original OS 1.40C MAIN section')
    main = (build / 'MAIN.raw').read_bytes()
    symbols = json.loads((build / 'symbols.json').read_text())
    manifest = json.loads((build / 'proofs.json').read_text())['manifest']
    if hashlib.sha256(main).hexdigest() != manifest['main_sha256']:
        raise ValueError('MAIN does not match the build')
    at = symbols['__run_load'] - 0x40000400
    run = run_pack.unpack(main, manifest['link']['layout'], symbols, 0x40000400)[at:]
    return raw, main, symbols['__run_start'], run


RAW, MAIN, BASE, RUN = images()


def load(cpu, stock):
    cpu.mem_write(0x40000400, RAW if stock else MAIN)
    if not stock:
        cpu.mem_write(BASE, RUN)


FLAGS, BANK, PART = 0x46C7FA80, 0x46C7FF40, 0x46C7FF62
BEGIN, INTERRUPT, END = 0x400A45A8, 0x400A4648, 0x400A469A


def machine(stock):
    cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
    cpu.ctl_set_cpu_model(UC_CPU_M68K_CFV4E)
    cpu.reg_write(m68k_const.UC_M68K_REG_SR, 0x2700)    # supervisor, as the OS runs: the base masks interrupts
    end = 0x42000000
    dram_size = (end - 0x40000000 + 4095) & ~4095
    for base, size in ((0x40000000, dram_size), (0x46100000, 0x10000),
                       (0x46C70000, 0x20000), (0x80000000, 0x10000)):
        cpu.mem_map(base, size)
    load(cpu, stock)
    return cpu


def switch_run(cpu, bank, pattern, part, mode, default, interrupt):
    # The audio pass uses bits 8..15. Tracks 1/4/7 follow the project,
    # 2/5/8 force silence and 3/6 keep playing.
    offset = bank * 0x9B340 + pattern * 0x8ED8
    for t, override in enumerate([255, 1, 0, 255, 1, 0, 255, 1]):
        cpu.mem_write(0x400DD963 + offset + (8 + t) * 0x91A,
                      bytes([override]))
    cpu.mem_write(0x400EB037 + offset, bytes([part]))
    cpu.mem_write(0x800065BD, bytes([bank, pattern]))
    cpu.mem_write(0x8000004F, bytes([default]))
    cpu.mem_write(FLAGS, bytes(4))
    cpu.mem_write(BANK, b"\x00")
    cpu.mem_write(PART, b"\x00")
    cpu.reg_write(UC_M68K_REG_A1, 0x12345678)
    cpu.reg_write(UC_M68K_REG_A3, 0)
    cpu.reg_write(UC_M68K_REG_A7, 0x40FF0000)
    cpu.reg_write(UC_M68K_REG_D6, mode)
    consumed = []
    writes = []

    # Model the read and clear at 0x4000af24..0x4000af6c. Take the
    # interrupt after the track loop and again after the tick. Any
    # nonzero intermediate publication can steal the change.
    def consume(uc, *args):
        mask = int.from_bytes(uc.mem_read(FLAGS, 4), "big")
        if mask:
            consumed.append((mask, uc.mem_read(BANK, 1)[0], uc.mem_read(PART, 1)[0]))
            uc.mem_write(FLAGS, bytes(4))

    def store(uc, access, addr, size, value, data):
        if addr in (FLAGS, BANK, PART):
            writes.append((addr, size))

    hooks = [cpu.hook_add(UC_HOOK_MEM_WRITE, store)]
    if interrupt:
        hooks.append(cpu.hook_add(UC_HOOK_CODE, consume, begin=INTERRUPT, end=INTERRUPT))
    try:
        cpu.emu_start(BEGIN, END, count=600)
        assert cpu.reg_read(UC_M68K_REG_PC) == END
        assert cpu.reg_read(UC_M68K_REG_A7) == 0x40FF0010
        consume(cpu)
        return consumed, writes
    finally:
        for hook in hooks:
            cpu.hook_del(hook)


def switch_tick():
    stock, fixed = machine(True), machine(False)
    for bank, pattern, part in ((0, 1, 1), (2, 15, 3)):
        for mode, default, mask in ((0, 0, 1), (0, 1, 1), (1, 0, 0x9203), (1, 1, 0xDB03)):
            case = bank, pattern, part, mode, default
            expected, _ = switch_run(stock, *case, False)
            missed, _ = switch_run(stock, *case, True)
            assert expected == [(mask, bank, part)], expected
            assert missed == [(mask, 0, 0)], missed
            for interrupt in (False, True):
                actual, writes = switch_run(fixed, *case, interrupt)
                assert actual == expected, (case, interrupt, actual, expected)
                assert writes == [(BANK, 1), (PART, 1), (FLAGS, 4)], writes
    print("PASS", "switch_tick", "stock race reproduced, complete audio mask published after bank and Part")


TICK, TIMER, UNTIMER = 0x40031970, 0x40031A0C, 0x40031ABC
TICKS, HEAD, SLOTS = 0x460D1E0C, 0x460D1E08, 0x460D5A28
TAP_SLOT, TAP_WINDOW, TAP_CLOSE, WDESTROY = 0x400BB504, 0x460D16C4, 0x400568A8, 0x40055DB4
CODE, STACK, DONE = 0x46F00000, 0x46F0F000, 0x46F0FF00     # scratch the test maps for itself


def word(n):
    return n.to_bytes(4, "big")


class Machine:
    def __init__(self, stock):
        self.cpu = cpu = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN)
        cpu.ctl_set_cpu_model(UC_CPU_M68K_CFV4E)
        end = 0x42000000
        cpu.mem_map(0x40000000, (end - 0x40000000 + 4095) & ~4095)
        cpu.mem_map(0x460D0000, 0x10000)
        cpu.mem_map(CODE, 0x10000)
        load(cpu, stock)
        self.fired = []
        self.names = {}
        cpu.hook_add(UC_HOOK_CODE, self.enter, begin=CODE, end=CODE + 0xFFF)

    def enter(self, cpu, address, size, data):
        if address in self.names:
            self.fired.append((self.read(TICKS), self.names[address]))

    def read(self, address):
        return int.from_bytes(self.cpu.mem_read(address, 4), "big")

    def callback(self, name, body=b""):
        address = CODE + 64 * len(self.names)
        self.cpu.mem_write(address, body + b"\x4e\x75")
        self.names[address] = name
        return address

    def call(self, address, *args):
        sp = STACK - 4 * len(args) - 4
        self.cpu.mem_write(sp, word(DONE) + b"".join(map(word, args)))
        self.cpu.reg_write(UC_M68K_REG_A7, sp)
        self.cpu.reg_write(UC_M68K_REG_A2, 0x12345678)
        self.cpu.emu_start(address, DONE, count=200000)
        assert self.cpu.reg_read(UC_M68K_REG_PC) == DONE, "did not return"
        assert self.cpu.reg_read(UC_M68K_REG_A7) == sp + 4, "stack"
        assert self.cpu.reg_read(UC_M68K_REG_A2) == 0x12345678, "a2"
        return self.cpu.reg_read(UC_M68K_REG_D0)

    def linked(self):
        slots, node = [], self.read(HEAD)
        while node:
            slot = (node - SLOTS) // 16
            assert slot not in slots, "the list loops"
            slots.append(slot)
            node = self.read(node + 12)
        return sorted(slots)

    def live(self):
        return [i for i in range(32) if self.read(SLOTS + 16 * i + 8)]


def cancels_itself(stock):
    """Stock's tap tempo timeout: UNTIMER on its own slot, between two running timers."""
    m = Machine(stock)
    a = m.call(TIMER, 5, m.callback("a"))
    cell = CODE + 0x2000
    once = m.callback("once", b"\x2f\x39" + word(cell) + b"\x4e\xb9" + word(UNTIMER) + b"\x58\x8f")
    m.cpu.mem_write(cell, word(m.call(TIMER, 12, once)))
    b = m.call(TIMER, 7, m.callback("b"))
    for _ in range(40):
        m.call(TICK)
    return m, [a, b], [t for t, n in m.fired if n == "a"], [t for t, n in m.fired if n == "b"]


def restarts_in_its_slot(stock):
    """A callback that frees its own slot, then starts a timer, which takes the same slot."""
    m = Machine(stock)
    new = m.callback("new")
    first = m.callback("first", b"\x42\xb9" + word(SLOTS + 8) + b"\x48\x79" + word(new) +
                       b"\x48\x78\x00\x14\x4e\xb9" + word(TIMER) + b"\x50\x8f")
    assert m.call(TIMER, 4, first) == 0
    m.call(TIMER, 5, m.callback("a"))
    m.call(TIMER, 30, m.callback("b"))
    for _ in range(64):
        m.call(TICK)
    return m


def plain(stock, seed):
    """Timers started and cancelled from outside callbacks only: the module changes nothing."""
    m, rnd = Machine(stock), random.Random(seed)
    for step in range(120):
        action = rnd.random()
        if action < 0.15:
            m.call(TIMER, rnd.randrange(1, 40), m.callback(step))
        elif action < 0.22 and m.live():
            m.call(UNTIMER, rnd.choice(m.live()))
        m.call(TICK)
    return m.fired, bytes(m.cpu.mem_read(SLOTS, 512)), m.read(HEAD)


def tap_close(stock):
    """The tap tempo window closes with its timer still pending."""
    m = Machine(stock)
    m.cpu.mem_write(WDESTROY, b"\x4e\x75")
    slot = m.call(TIMER, 150, m.callback("tap"))
    m.cpu.mem_write(TAP_SLOT, word(slot))
    m.cpu.mem_write(TAP_WINDOW, word(1))
    m.call(TAP_CLOSE)
    assert m.live() == m.linked() == []
    return m.read(TAP_SLOT)


def timers():
    m, _, a, b = cancels_itself(True)
    assert m.linked() == [] and a[-1] < 15, "stock no longer loses its timers: retire this module"
    m, slots, a, b = cancels_itself(False)
    assert m.linked() == m.live() == slots, (m.linked(), m.live())
    assert a == list(range(5, 41, 5)) and b == list(range(7, 41, 7)), (a, b)

    assert restarts_in_its_slot(True).linked() != [0, 1, 2]
    m = restarts_in_its_slot(False)
    assert m.linked() == m.live() == [0, 1, 2], (m.linked(), m.live())
    assert [t for t, n in m.fired if n == "a"] == list(range(5, 65, 5))
    assert [t for t, n in m.fired if n == "b"] == [30, 60]
    assert [t for t, n in m.fired if n == "new"] == [24, 44, 64]

    for seed in range(12):
        assert plain(True, seed) == plain(False, seed), f"seed {seed}: differs from stock"

    assert tap_close(True) == 0 and tap_close(False) == 0xFFFFFFFF
    print("PASS", "timers", "a timer that cancels or restarts itself keeps the others; otherwise as stock")


COUNT_TICK, COUNTED = 0x40056C92, 0x40056D38               # the system task's lost-clock count, for one 60 Hz tick
FOLLOWING, CLOCKS_LEFT, CLK_T, DTCN0 = 0x46104CA8, 0x46104CAC, 0x46C8345A, 0xFC07000C
PERIOD = 11_289_600 // 60


class ClockCount:
    def __init__(self, stock, start=0):
        self.cpu, self.now, self.pauses = machine(stock), start, 0
        for page in (0x100B1000, 0x460D1000, STACK - 0x1000, DTCN0 & ~4095):
            self.cpu.mem_map(page, 0x1000)
        for routine in (0x40000C3C, 0x4009F5BC):            # post a message, pause playback
            self.cpu.mem_write(routine, b"\x4e\x75")
        self.cpu.hook_add(UC_HOOK_CODE, self.pause, begin=0x4009F5BC, end=0x4009F5BC)
        self.cpu.mem_write(0x80000028, b"\x01")             # CLOCK RECEIVE
        self.cpu.mem_write(0x800065B8, word(1))             # playing
        self.clock()

    def pause(self, *_):
        self.pauses += 1

    def arrive(self):                                       # a clock byte's stamp, from the DIN or USB interrupt
        self.cpu.mem_write(CLK_T, word(self.now & 0xFFFFFFFF))

    def clock(self):                                        # ... and the MIDI task handles it at once
        self.arrive()
        self.cpu.mem_write(FOLLOWING, word(1))
        self.cpu.mem_write(CLOCKS_LEFT, word(7))

    def tick(self, after):
        self.now += after
        self.cpu.mem_write(DTCN0, word(self.now & 0xFFFFFFFF))
        for register, value in ((UC_M68K_REG_A7, STACK), (UC_M68K_REG_A3, 0x4009B290), (UC_M68K_REG_A4, 0x40000C3C)):
            self.cpu.reg_write(register, value)
        self.cpu.emu_start(COUNT_TICK, COUNTED, count=10000)
        assert self.cpu.reg_read(UC_M68K_REG_PC) == COUNTED and self.cpu.reg_read(UC_M68K_REG_A7) == STACK
        return self.pauses

    def pauses_on(self, gaps):
        return next((n for n, gap in enumerate(gaps, 1) if self.tick(gap)), None)


def clock_stops(stock, seed):
    """Ticks and clocks at their usual rate, the clock stopping at a random tick: every count and pause."""
    rnd = random.Random(seed)
    m, stop, seen = ClockCount(stock, rnd.getrandbits(32)), rnd.randrange(5, 60), []
    for n in range(80):
        if n < stop and rnd.random() < 0.8:
            m.clock()
        seen.append((m.tick(PERIOD + rnd.randrange(-PERIOD // 16, PERIOD // 16)), bytes(m.cpu.mem_read(CLOCKS_LEFT, 4))))
    assert seen[-1][0] and seen[-1][1] == bytes(4), "a stopped clock did not pause playback"
    return seen


def lost_clock():
    late = PERIOD // 40                                     # waiting ticks, handled 0.4 ms apart
    assert ClockCount(True).pauses_on([late] * 40) == 7, "stock no longer pauses on a burst: retire this module"
    for start in (0, 0xFFFFFF00, 0xFFFFFFFF - 3 * PERIOD):  # the timer wraps every 380 s
        m = ClockCount(False, start)
        for _ in range(5):
            assert m.pauses_on([late] * 40) is None, "paused on a burst"
            m.clock()
        # the clock stops at the head of a burst: the pause comes once 5.5 ticks of time have passed
        assert m.pauses_on([late] * 20 + [PERIOD] * 20) == 25, "a clock lost in a burst"
    for stock in (True, False):                             # clocks arrive, but the MIDI task handles none
        m = ClockCount(stock)
        paused = next((n for n in range(1, 181) if (m.arrive(), m.tick(PERIOD))[1]), None)
        assert paused == (7 if stock else None), paused
    for seed in range(20):
        assert clock_stops(True, seed) == clock_stops(False, seed), f"seed {seed}: differs from stock"
    for stock in (True, False):                             # START's longer wait for its first clock
        m = ClockCount(stock)
        m.cpu.mem_write(CLOCKS_LEFT, word(961))
        assert m.pauses_on([PERIOD] * 1000) == 961
    print("PASS", "lost_clock", "a burst of late ticks keeps playing; a stopped clock pauses on stock's tick")


LFO_STACK = 0x46d00000
ENTRY, BACK = 0x40009ec8, 0x4000a138
MAPS = ((0x40000000, 0x00c00000), (0x46000000, 0x00e00000), (0x80000000, 0x10000))
COMPARED = ((0x40000000, 0x00c00000), (0x46c00000, 0xc0000), (0x80000000, 0x10000))


def run(entry, bank, part, seed):
    uc = Uc(UC_ARCH_M68K, UC_MODE_BIG_ENDIAN, UC_CPU_M68K_CFV4E)
    r = random.Random(seed)
    for a, s in MAPS:
        uc.mem_map(a, s)
        if a != 0x46000000:
            uc.mem_write(a, r.randbytes(s))
    uc.mem_write(0x46c70000, r.randbytes(0x20000))
    base = bank * 0x9b340 + part * 0x18b2
    for t in range(8):
        for lfo in range(3):
            for trig in (0x4017126d + 30 * t, 0x40171463 + 36 * t):       # audio, MIDI TRIG bytes
                uc.mem_write(base + trig + lfo, bytes([0 if r.random() < 0.7 else r.randrange(256)]))
                if r.random() < 0.5:
                    uc.mem_write(base + trig + lfo - 24, bytes([r.randrange(24)]))   # the wave
    uc.mem_write(0x40000400, RAW)
    uc.mem_write(BASE, RUN)
    uc.reg_write(UC_M68K_REG_A7, LFO_STACK)
    uc.reg_write(UC_M68K_REG_D5, part)
    uc.reg_write(UC_M68K_REG_D6, bank)
    uc.reg_write(UC_M68K_REG_D1, 0x18b2 * part)
    uc.reg_write(UC_M68K_REG_D2, 0x9b340 * bank)
    n = [0]
    uc.hook_add(UC_HOOK_CODE, lambda *_: n.__setitem__(0, n[0] + 1))
    uc.emu_start(entry, BACK, count=200000)
    ok = (uc.reg_read(UC_M68K_REG_PC) == BACK and uc.reg_read(UC_M68K_REG_D5) == part
          and uc.reg_read(UC_M68K_REG_D6) == bank)
    return ok, n[0], b"".join(bytes(uc.mem_read(a, s)) for a, s in COMPARED)


def reload_lfos():
    linked = json.loads((Path(sys.argv[2]) / 'symbols.json').read_text())['lr_reload']
    rng = random.Random(1)
    totals = [0, 0]
    for i in range(80):
        bank, part = (i % 16, i // 16 % 4) if i < 64 else (rng.randrange(16), rng.randrange(4))
        ok_a, n_a, mem_a = run(ENTRY, bank, part, i)
        ok_b, n_b, mem_b = run(linked, bank, part, i)
        if not (ok_a and ok_b) or mem_a != mem_b:
            diff = next((k for k in range(len(mem_a)) if mem_a[k] != mem_b[k]), None)
            print(f"  [FAIL] verify_lfo_reload: case {i} (bank {bank}, Part {part}): stock ok {ok_a}, module ok {ok_b}, "
                  f"first differing byte at compare offset {diff}")
            return 1
        totals[0] += n_a
        totals[1] += n_b
    print(f"  [PASS] verify_lfo_reload: 80 cases, every compared byte identical; mean instructions stock "
          f"{totals[0] / 80:.0f}, module {totals[1] / 80:.0f}")
    return 0


def arranger():
    for stock in (True, False):
        cpu = machine(stock)
        for count in (255, 256, 257):
            for row in (1, count):
                cpu.reg_write(UC_M68K_REG_D0, count)
                cpu.reg_write(UC_M68K_REG_D3, row)
                # The stock append, middle and ROW LIMIT REACHED paths.
                target = 0x4009e554 if row != count else 0x4009e512 if stock or count < 256 else 0x4009e5c6
                cpu.emu_start(0x4009e50c, target, count=10)
                assert cpu.reg_read(UC_M68K_REG_PC) == target, (stock, count, row)
    print("PASS arranger append and middle routes at 255, 256, 257")


def verify_paste():
    """Exercise all six exits. Replace the C judge and panel actions with returns."""

    symbols = json.loads((Path(sys.argv[2]) / "symbols.json").read_text())
    sp, done = 0x40ff1000, 0x40ff8000
    for entry, clip, track, receiver, resume, rejected in [
        (0x4002b99e, 0x460c8122, 5, 0x4002b654, 0x4002b9a8, done),
        (0x40029b8a, 0x460c8122, 8, 0x40029a4c, 0x40029b94, done),
        (0x40027e98, 0x46100000, 5, None, 0x40027ea2, 0x40028f2e),
    ]:
        for refuse in (0, 1):
            cpu = machine(False)
            args = [] if not receiver else [2] if track == 8 else [2, track]
            cpu.mem_write(sp, b''.join(map(word, [*args, done])))
            cpu.reg_write(UC_M68K_REG_A7, sp)
            cpu.reg_write(UC_M68K_REG_A2, clip)
            cpu.reg_write(UC_M68K_REG_D4, 2)
            cpu.reg_write(UC_M68K_REG_D5, track)
            visits = []

            def call(uc, pc, *_):
                at = uc.reg_read(UC_M68K_REG_A7) + 4
                visits.append(pc)
                if pc == symbols['mw_paste']:
                    expected = [clip, 2, track, int(not receiver)]
                    assert uc.mem_read(at, 16) == b''.join(map(word, expected))
                    uc.reg_write(UC_M68K_REG_D0, refuse)

            for pc in (symbols['mw_paste'], 0x4005a2b8, receiver):
                if pc:
                    cpu.mem_write(pc, b'\x4e\x75')
                    cpu.hook_add(UC_HOOK_CODE, call, begin=pc, end=pc)
            target = rejected if refuse else resume
            cpu.emu_start(entry, target, count=100)
            assert cpu.reg_read(UC_M68K_REG_PC) == target
            assert visits == [symbols['mw_paste']] + ([0x4005a2b8] if refuse else [receiver] if receiver else [])
            delta = 4 * (len(args) + int(target == done)) if refuse else -4 if receiver else 0
            assert cpu.reg_read(UC_M68K_REG_A7) == sp + delta
    print("PASS three paste entries, allowed and refused, stack and store calls")


def undo_keys():
    """Press stock's paste and clear keys twice, with a judge that lets every paste in and refuses every undo.
    The second press must bring the Part back: a refused undo makes the key save over the undo buffer."""
    judge = json.loads((Path(sys.argv[2]) / "symbols.json").read_text())["mw_paste"]
    undo, clip, bank, sp, done = 0x460bf218, 0x460c8122, 0x41800000, 0x41fff000, 0x41ff8000
    part = bank + 0x8ed80
    copy_part, copy_track, copy_page = (0x4002e8f8, 0, 1), (0x4002993c, 0, 0), (0x40026314, clip, 0, 0, 0, 0)
    for name, copy, key in [
        ("Part paste", copy_part, (0x4002e868, 0, 1)), ("Part clear", None, (0x4002e7cc, 0, 1)),
        ("track paste", copy_track, (0x4005eaf6, 0, 1)), ("SRC page paste", copy_page, (0x4005df40, 0, 1)),
        ("SRC page clear", None, (0x4005cbd8, 0, 1)),
    ]:
        for stock in (True, False):
            cpu = machine(stock)
            for base, size in ((0x10000000, 0x200000), (0x46000000, 0x100000)):
                cpu.mem_map(base, size)
            cpu.mem_write(0x46c82456, word(bank))
            # Messages, the redraw, sprintf and the post to the audio task: not the Part.
            for pc in (0x4005a2b8, 0x4004d948, 0x40013a08, 0x40000c3c):
                cpu.mem_write(pc, b"\x4e\x75")
            if not stock:
                cpu.mem_write(judge, b"\x4e\x75")

                def refuse(uc, *_):
                    source = int.from_bytes(uc.mem_read(uc.reg_read(UC_M68K_REG_A7) + 4, 4), "big")
                    uc.reg_write(UC_M68K_REG_D0, int(source == undo))
                cpu.hook_add(UC_HOOK_CODE, refuse, begin=judge, end=judge)

            def press(at, *args):
                cpu.mem_write(sp, b"".join(map(word, (done, *args))))
                cpu.reg_write(UC_M68K_REG_A7, sp)
                cpu.emu_start(at, done, count=2000000)
                assert cpu.reg_read(UC_M68K_REG_PC) == done, (name, stock, "did not return")

            # T1 is a THRU track. T5 has a machine's signature and turned SRC knobs.
            cpu.mem_write(part + 0x22, bytes([2, 0, 0, 0, 1]))
            cpu.mem_write(part + 162, bytes([70, 3, 9, 4, 1, 2] * 2) + bytes(6) + b"FM\1")
            cpu.mem_write(part + 738, b"\x84")          # its own recorder, as every saved Part names it
            if copy:
                cpu.mem_write(0x460d10c8, word(1))      # the Part menu's row
                press(*copy)
            cpu.mem_write(0x460d10c8, word(0))
            cpu.mem_write(0x100b14cc, b"\x04")          # T5
            before = cpu.mem_read(part, 6322)
            press(*key)
            assert cpu.mem_read(part, 6322) != before, (name, stock, "did nothing")
            press(*key)
            assert cpu.mem_read(part, 6322) == before, (name, "stock" if stock else "build", "undo lost the original")
    print("PASS five paste and clear keys, pressed twice, bring the Part back like stock")


def delay():
    symbols = json.loads((Path(sys.argv[2]) / 'symbols.json').read_text())
    cpu = machine(False)
    start, sp, done = 0x40ff0000, 0x40ff1000, 0x40ff8000
    # The caller branches on Z. Read it with seq d0, not Unicorn's lazy SR.
    cpu.mem_write(done, bytes.fromhex('57c0'))
    cpu.mem_write(sp, word(done))
    for n in (4, 32):
        for i in range(n):
            for value in (0, 2048, -2048, 2049, -2049, -1404, -2147483648, 2147483647):
                cpu.mem_write(start, bytes(n * 4))
                cpu.mem_write(start + 4 * i, word(value & 0xffffffff))
                cpu.reg_write(UC_M68K_REG_A0, start)
                cpu.reg_write(UC_M68K_REG_A7, sp)
                cpu.reg_write(UC_M68K_REG_D2, n)
                cpu.emu_start(symbols['mw_delay_silent'], done + 2, count=500)
                assert cpu.reg_read(UC_M68K_REG_PC) == done + 2
                assert bool(cpu.reg_read(UC_M68K_REG_D0) & 255) == (abs(value) <= 2048), (n, i, value)
                if abs(value) <= 2048:
                    assert cpu.reg_read(UC_M68K_REG_A0) == start + 4 * n
    print("PASS delay floor and cursor, 288 cases")


SP, PARTS = 0x40ff1000, 0x40170f70
LANE, MASK, RECORD = 0x80000810, 0x80001538, 0x80001558
REGS = {f'{kind}{i}': getattr(m68k_const, f'UC_M68K_REG_{kind.upper()}{i}') for kind in 'da' for i in range(8)}


def against_stock(name, start, stop, live, cases):
    """A frame loop's shorter version against stock's own, from the same memory. Compares core RAM, the frame's stack, each
    write anywhere else, the EMAC and the `live` registers: those the code from `stop` on reads before it sets them. The
    others start at random, and an interrupt's stack frame lands below the stack pointer before every instruction. A case
    with a label must take fewer instructions than stock, unless the label ends in *."""
    cpus, count, strays, shown, emac = (machine(True), machine(False)), [0], [], [], 0x40ff8000

    def interrupt(uc, *_):
        count[0] += 1
        uc.mem_write(uc.reg_read(REGS['a7']) - 64, b'\xa5' * 64)

    for cpu in cpus:
        cpu.hook_add(UC_HOOK_CODE, interrupt, begin=0x40000400, end=0x41ffffff)
        for begin, end in (0, SP - 0x401), (SP + 0x400, 0x7fffffff), (0x80008000, 0xffffffff):  # not the stack or core RAM
            cpu.hook_add(UC_HOOK_MEM_WRITE, lambda uc, access, *write: strays.append(write), begin=begin, end=end)
        # macsr to d6 and 0 to macsr, for the bare accumulators; acc0..acc3, accext01, accext23 to d0..d5, mask to d7
        cpu.mem_write(emac, bytes.fromhex('a986a93c00000000a180a381a582a783ab84af85ad87'))
    for n, (label, registers, memory) in enumerate(cases):
        rng, states, counts = random.Random(n), [], []
        core, stack = rng.randbytes(0x8000), rng.randbytes(0x400)
        registers = {**{r: rng.getrandbits(32) for r in REGS}, 'a7': SP, **registers}
        for cpu in cpus:
            for at, data in {0x80000000: core, SP: stack, **memory}.items():
                cpu.mem_write(at, data)
            for r, value in registers.items():
                cpu.reg_write(REGS[r], value & 0xffffffff)
            count[0] = 0
            strays.clear()
            cpu.emu_start(start, stop, count=20000)
            assert cpu.reg_read(UC_M68K_REG_PC) == stop, (name, n, 'did not reach the exit')
            states.append([strays.copy(), cpu.mem_read(0x80000000, 0x8000), cpu.mem_read(SP, 0x400),
                           *(cpu.reg_read(REGS[r]) for r in live)])
            counts.append(count[0])
            cpu.emu_start(emac, emac + 22)
            states[-1] += [cpu.reg_read(REGS[f'd{i}']) for i in range(8)]
        assert states[0] == states[1], (name, n, label, 'differs from stock')
        if label:
            assert counts[1] < counts[0] or label.endswith('*'), (name, label, 'takes no less than stock', counts)
            shown.append(f'{label} {counts[0]} -> {counts[1]}')
    print(f'PASS {name}, {n + 1} cases as stock; instructions, stock -> build:', *shown, sep='\n    ')


def part_store(rng):
    """A bank and Part number and that Part's random data, with two of its scenes and a stock machine on each track."""
    bank, part = rng.randrange(16), rng.randrange(4)
    data = bytearray(rng.randbytes(6322))
    data[:2] = bytes(rng.randrange(16) for _ in range(2))
    data[18:26] = bytes(rng.randrange(5) for _ in range(8))
    return bank, part, {PARTS + bank * 635712 + part * 6322: bytes(data)}


def trig_locks():
    """A trig puts back what the last trig locked, then applies its own locks."""
    rng, full = random.Random(1), 0xffffffff
    three = 1 << 6 | 1 << 17 | 1 << 25
    names = {(0, 0, 0): 'no locks', (0, 0, 1): 'three', (0, 0, 2): 'all 32', (0, 8, 2): 'restore', (0, 64, 2): 'apply'}
    for track in range(8):
        for flags in (0, 4, 8, 64):     # as stock tests them: 4 keeps the record, 8 applies nothing, 64 restores nothing
            pairs = [(0, 0), (three, three), (full, full), (0, three), (three, 0)]
            pairs += [(1 << i, 1 << 31 - i) for i in range(32)] + [(rng.getrandbits(32), rng.getrandbits(32)) for _ in range(6)]
            for i, (mask, locked) in enumerate(pairs):
                bank, part, memory = part_store(rng)
                memory.update({
                    SP + 114: word(track), SP + 184: word(MASK + 4 * track), SP + 208: word(LANE + 72 * track + 31),
                    MASK + 4 * track: word(mask),
                    RECORD + 32 * track: bytes(rng.randrange(128) if locked >> b & 1 else 255 for b in range(32))})
                others = rng.getrandbits(32) & ~(4 | 8 | 64)    # a real trig has some of them set
                yield names.get((track, flags, i)), {'a4': flags | others, 'd6': bank, 'd7': part}, memory


def part_copies():
    """A track's first trig in a new Part copies the track's settings out of it. POLY8 hooks two places in there."""
    rng, sites = random.Random(3), []
    for at, n, change in (0x4000c0d6, 8, '7001'), (0x4000c140, 6, '4228001a'):  # another machine; a setup byte cleared
        own, hook = RAW[at - 0x40000400:][:n], 0x40ff0000 + (at & 0xfff)
        sites.append(({at: own}, {at: b'\x4e\xf9' + word(hook),
                                  hook: own[:4] + bytes.fromhex(change) + own[4:] + b'\x4e\xf9' + word(at + n)}))
    for n in range(64):
        for hooked in (0, 0), (1, 0), (0, 1), (1, 1):
            bank, part, memory = part_store(rng)
            if n % 8 == 7:      # a machine number of a module that is gone
                memory[PARTS + bank * 635712 + part * 6322 + 18] = rng.randbytes(8)
            for site, h in zip(sites, hooked):
                memory.update(site[h])
            track = n % 8
            memory.update({SP + 114: word(track), SP + 208: word(LANE + 72 * track + 31)})
            yield {(0, 0): 'one track', (1, 1): 'one track, both hooked*'}.get(hooked) if n == 0 else None, {
                'd6': bank, 'd7': part}, memory


def scenes():
    """The crossfader blends 30 parameters a track between scenes A and B: a byte of each in a row of 64, its top bit set
    where the scene locks nothing. The last four bytes of a row are spare."""
    rng = random.Random(2)
    # The share of bytes scene A locks, that of B, and on how many tracks.
    kinds = {'no lock': (0, 0, 8), 'one lock': (0, 0, 8), 'one track': (1, 1, 1), 'a tenth': (.1, .1, 8), 'most': (.7, .7, 8),
             'all of A': (1, 0, 8), 'all of B': (0, 1, 8), 'all': (1, 1, 8)}
    dearer = ('most', 'all of A', 'all of B', 'most, B muted')
    for n in range(60):
        for muted in ((0, 0), (1, 0), (0, 1), (1, 1)):
            for kind, (*share, tracks) in kinds.items():
                rows = bytearray(
                    rng.randrange(256) if i > 59 else rng.randrange(128) if (t - n) % 8 < tracks and rng.random() < share[i % 2]
                    else rng.randrange(128, 256) if n % 8 == 7 else 255 for t in range(8) for i in range(64))
                if kind == 'one lock':
                    rows[n % 8 * 64 + n * 7 % 60] = rng.randrange(128)
                # The two weights of a track add up to -1.0. Until the first crossfader message reaches it they are 0.
                fades = [rng.choice((0, 1, 0x4000, 0x7fff, 0x8000, rng.randrange(0x8001))) for _ in range(20)]
                weights = b''.join(word((-x & 0xffff) << 16 | x - 0x8000 & 0xffff if n % 8 or rng.random() * 64 < n else 0)
                                   for x in fades)
                label = kind + ('', ', B muted', ', A muted')[muted[1] - muted[0]]
                yield label + '*' * (label in dearer) if n == 1 and muted != (1, 1) else None, {'a7': SP - 12}, {
                    SP + 60: word(0x80000510 + n % 2 * 384), SP + 136: word(0x80000110 + n % 2 * 512),
                    0x80000006: bytes(muted), 0x80000ed4: bytes(rows), 0x80003c60: weights}


def voice_copies():
    """A voice copies its 24 bytes of loop points to its own frame and back."""
    for n in range(8):
        yield None if n else 'one chunk', {'a2': 0x80002000 + 8 * n, 'a6': SP + 0x200, 'd2': SP + 0x200 - 48}, {
            0x8000201f + 8 * n: b'\1'}


def chunk_counts():
    """How many samples of a chunk a voice plays, and where its loop or slice ends."""
    rng, voice = random.Random(4), 0x80003000
    names = {(16, 1, 0): '16 samples', (1, 1, 0): 'one sample*', (16, 1, 1): '16 samples of a loop*'}
    for count in (*range(18), 40):
        # 0x7ffffff is the longest step whose sixteenfold fits in stock's product. From 0x10000001 on it can wrap past zero.
        steps = (-5 * (count > 0), 0, 1, *(rng.randrange(1, 0x7ffffff) for _ in range(12)), 0x7ffffff, 0x8000000, 0x10000001,
                 0x30000000)
        for step in steps:
            for repeats in (0, 1) if step > 0 else (0,):
                yield names.get((count, step, repeats)), {'a3': voice, 'a6': SP + 0x200}, {
                    SP + 44: word(count), SP + 0x208: bytes([rng.choice((0, 2, 127, 255))]),
                    voice + 4: word(repeats) + word(rng.randrange(4)) + word(rng.randrange(1 << 28)),
                    voice + 24: word(rng.randrange(1 << 28)) + word(step & 0xffffffff)}


def sample_formats():
    """A voice reads 16 or 24-bit, mono or stereo sample frames. Only 16-bit stereo, the last one, has a loop of its own."""
    voice, fp, names = 0x80002000, SP + 0x200, {(16, 3, 0): '16 stereo frames', (3, 3, 0): 'three stereo frames*'}
    for count in range(34):
        for kind in range(4):
            for odd in (0, 2):
                yield names.get((count, kind, odd)), {'a2': voice, 'a6': fp, 'd2': count, 'd3': 0x80004000 + odd}, {
                    voice + 30: bytes([kind]), fp + 8: word(0x80006000), fp - 84: word(0x80003000)}


def smoothing():
    """Counters for 256 values that glide to a new setting, four values each. A negative one is done."""
    rng = random.Random(5)
    for n in range(166):
        busy = [n == 1 or n == i + 2 or n > 65 and rng.random() * 100 < n - 65 for i in range(64)]
        yield {0: 'all at rest', 1: 'all gliding*', 2: 'one gliding'}.get(n), {}, {0x80000db4: b''.join(
            word(rng.choice((0, 1, rng.randrange(1 << 31))) if b else rng.randrange(1 << 31, 1 << 32)) for b in busy)}


if __name__ == '__main__':
    delay()
    verify_paste()
    undo_keys()
    arranger()
    switch_tick()
    against_stock('trig locks', 0x4000c42c, 0x4000c614, ('a4', 'a7'), trig_locks())
    against_stock('Part copies', 0x4000c0b4, 0x4000c28e, ('d2', 'd3', 'd6', 'd7', 'a4', 'a7'), part_copies())
    against_stock('scenes', 0x4000cc62, 0x4000cf40, ('a7',), scenes())
    # Stock too keeps the copy routine's address in a3 for these two calls, and reads it for nothing else.
    against_stock('voice copies 1 and 2', 0x40007b9a, 0x40007d60, REGS.keys() - {'a3'}, voice_copies())
    against_stock('voice copy 3', 0x40007d4e, 0x40007d60, REGS, voice_copies())
    against_stock('voice copy 4', 0x40007dc8, 0x40007dda, REGS, voice_copies())
    against_stock('chunk counts', 0x40004126, 0x40004172, REGS, chunk_counts())
    against_stock('sample formats', 0x4000873c, 0x40008806, REGS, sample_formats())
    against_stock('smoothing', 0x4000d62c, 0x4000d6ce, REGS, smoothing())
    timers()
    lost_clock()
    sys.exit(reload_lfos())
