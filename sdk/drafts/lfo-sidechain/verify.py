#!/usr/bin/env python3
"""LFO SIDECHAIN's gate: stock 1.40C under the ColdFire port with this unit's code in place.

    python3 modules/lfo-sidechain/verify.py        (from an octabam root)

Assembles unit.s, writes it to free SDRAM of the running emulator with a jmp at
its two detour sites, and sets TRIG in the Part, which stock hands to a track
when it is first played. Then:
  1. Sources: for each of TR1..TR8, an LFO of another track stays still when its
     own track is played by hand (TRIG 9-16), starts when the source is, runs
     one cycle and stops.
  2. Stock's ONE still answers its own track, and a value past TR8 runs as FREE.
  3. Labels: the TRIG formatter prints TR1..TR8 for 8..15 and stock's words below.
  4. In use: lc_in_use answers 0 after a whole pass without a TR value, and finds
     one in the current bank at once and in the last bank's last saved Part.

Reads, and SKIPs without any of them: the port (OT_EMU, out/emu/ot_emu), the
stock MAIN OS (LFOSC_IMAGE, out/raw/section_3_MAIN_OS.bin) and a card with any
project (LFOSC_CARD, LFOSC_SET, LFOSC_PROJECT); a blank project will do. Not covered: the base, trigs from a
pattern, audible output, the CPU cost (TESTING.md).
"""
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).absolute().parent
ROOT = pathlib.Path.cwd()
EMU = pathlib.Path(os.environ.get("OT_EMU", ROOT / "out/emu/ot_emu"))
IMAGE = pathlib.Path(os.environ.get("LFOSC_IMAGE", ROOT / "out/raw/section_3_MAIN_OS.bin"))
CARD, SET = os.environ.get("LFOSC_CARD", ""), os.environ.get("LFOSC_SET", "OCTABAM")
PROJECT = os.environ.get("LFOSC_PROJECT", "")
# Only safe without samples: stock clears this memory about 1.3 s into playing FLEX samples.
UNIT = 0x47f80000                       # free SDRAM
SITES = ((0x4000cf88, "lc_fire", 16), (0x4003bdd8, "lc_format", 6))
STATE = 0x800010e8                      # an LFO's position, 28 bytes an LFO, 3 a track
END = 0x800000 - 1
BANKS, BANK_BYTES, PART, PART_BYTES = 0x400e21e0, 0x9b340, 0x8ed80 + 781, 0x18b2
TEXT = 0x400d4600


class Emulator:
    def __init__(self, card):
        self.p = subprocess.Popen([str(EMU), "--image", str(IMAGE), "--card", str(card), "--card-rw", "--mount", "--set", SET,
                                   "--project", PROJECT, "--ms", "3000", "--interactive", "--mkii", "--frame", "--max", "40000000000"],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.reply(b"ready ")

    def reply(self, *starts):
        for line in self.p.stdout:
            if line.startswith(starts):
                return line.decode("latin1").strip()
        raise RuntimeError("the emulator ended")

    def cmd(self, text, *starts):
        self.p.stdin.write((text + "\n").encode())
        self.p.stdin.flush()
        return self.reply(*(starts or (b"ok", b"err")))

    def peek(self, at, size):
        return bytes.fromhex(self.cmd("peek %#x %d" % (at, size), b"peek", b"err").split()[1])

    def poke(self, at, data):
        self.cmd("poke %#x %s" % (at, data.hex()))

    def run(self, ms):
        self.cmd("run %d" % ms)

    def call(self, at, *args):
        for _ in range(500):            # the call needs main's idle loop: step on until it is there
            got = self.cmd(" ".join(["call", "%#x" % at] + ["%#x" % a for a in args]))
            if "d0=" in got:
                return int(got.split("d0=")[1].split()[0], 16)
            self.run(1)
        raise RuntimeError(got)

    def play(self, track):              # TRIG 9-16 play tracks 1-8
        self.cmd("key 33 %d" % (1 << track))
        self.run(20)
        self.cmd("key 33 0")


def main():
    if not EMU.is_file() or not IMAGE.is_file() or not CARD or not PROJECT:
        print("[SKIP] lfo-sidechain: needs OT_EMU, the stock MAIN OS and LFOSC_CARD/LFOSC_PROJECT")
        return 0
    failed = []

    def check(ok, what):
        print("[%s] lfo-sidechain: %s" % ("PASS" if ok else "FAIL", what), flush=True)
        if not ok:
            failed.append(what)

    with tempfile.TemporaryDirectory() as tmp:
        tmp = pathlib.Path(tmp)
        subprocess.run(["m68k-elf-as", "-mcpu=54455", "-o", tmp / "u.o", HERE / "unit.s"], check=True)
        subprocess.run(["m68k-elf-ld", "-e", "lc_fire", "-Ttext=%#x" % UNIT, "-o", tmp / "u.elf", tmp / "u.o"], check=True)
        subprocess.run(["m68k-elf-objcopy", "-O", "binary", tmp / "u.elf", tmp / "u.bin"], check=True)
        sym = {f[2]: int(f[0], 16) for f in (line.split() for line in subprocess.run(
            ["m68k-elf-nm", tmp / "u.elf"], capture_output=True, text=True, check=True).stdout.splitlines()) if len(f) == 3}
        code = (tmp / "u.bin").read_bytes()
        shutil.copy(CARD, tmp / "card.img")     # the emulator writes its card
        e = Emulator(tmp / "card.img")
        try:
            e.run(3000)
            if any(e.peek(UNIT, len(code))):
                raise RuntimeError("the memory for the unit is in use")
            e.poke(UNIT, code)
            for at, name, size in SITES:
                e.poke(at, b"\x4e\xf9" + sym[name].to_bytes(4, "big") + b"\x4e\x71" * ((size - 6) // 2))

            def trig(track, lfo, value):
                at = int.from_bytes(e.peek(0x46c82456, 4), "big") + PART + 30 * track + lfo
                e.poke(at - 3, b"\x06")         # MULT 64X
                e.poke(at, bytes([value]))

            def phase(track, lfo):
                return int.from_bytes(e.peek(STATE + 28 * (3 * track + lfo), 4), "big", signed=True)

            def held(track, lfo):       # at the end of its cycle, and staying there
                a = phase(track, lfo)
                e.run(10)
                return a >= END and phase(track, lfo) == a

            def settle(track, lfo):
                for _ in range(80):
                    if held(track, lfo):
                        return True
                    e.run(50)
                return False

            def case(track, lfo, source, other):
                if not settle(track, lfo):
                    return "never ends its cycle"
                e.play(other)
                if not held(track, lfo):
                    return "starts on T%d" % (other + 1)
                e.play(source)
                a = phase(track, lfo)
                e.run(5)
                if not a < phase(track, lfo) < END:
                    return "does not start on T%d" % (source + 1)
                return "" if settle(track, lfo) else "does not stop"

            for source in range(8):     # all set before a track is played: a later poke would not reach it
                trig((source + 1) % 8, source % 3, 8 + source)
            trig(4, 1, 3)
            trig(4, 2, 16)
            for track in range(8):
                e.play(track)
            for source in range(8):
                track, lfo = (source + 1) % 8, source % 3
                why = case(track, lfo, source, track)
                check(not why, "TR%d on T%d's LFO %d, one cycle a hit%s" % (source + 1, track + 1, lfo + 1, why and ": it " + why))
            why = case(4, 1, 4, 0)
            check(not why, "stock's ONE on T5" + (why and ": it " + why))
            seen = set()
            for _ in range(12):
                e.run(7)
                seen.add(phase(4, 2))
            check(len(seen) == 12, "value 16 runs as FREE")

            words = []
            for value in (0, 3, 4, 7, *range(8, 16)):
                e.poke(TEXT, b"\xff" * 16)
                e.call(0x4003bdd8, TEXT, value)
                got = e.peek(TEXT, 16)
                words.append(got[:5].split(b"\0")[0] + b"/" + got[5:].split(b"\0")[0])
            want = [b"FREE/", b"ONE/", b"HALF/", b"HALF/SYNC"] + [b"TR%d/" % n for n in range(1, 9)]
            check(words == want, "labels" + ("" if words == want else " %s, want %s" % (words, want)))

            use = lambda: e.call(sym["lc_in_use"]) != 0
            for bank in range(16):      # the project may hold values of its own
                for part in range(8):
                    for track in range(8):
                        e.poke(BANKS + bank * BANK_BYTES + PART + part * PART_BYTES + 30 * track, b"\0\0\0")
            answers = [use() for _ in range(260)]
            check(not any(answers[130:]), "rests after a whole pass without a TR value")
            last = BANKS + 15 * BANK_BYTES + PART + 7 * PART_BYTES + 212
            current = int.from_bytes(e.peek(0x46c82456, 4), "big") + PART
            for at, calls, where in ((current, 1, "the current bank at once"), (last, 128, "the last Part of bank P in a pass")):
                e.poke(at, b"\x08")
                check(any([use() for _ in range(calls)]), "finds TR1 in " + where)
                e.poke(at, b"\0")
        finally:
            e.p.kill()
            e.p.wait()
    return 1 if failed else 0


sys.exit(main())
