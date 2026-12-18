# SPDX-License-Identifier: MIT
"""Compiler checks with synthetic taps. No bank, firmware or toolchain needed."""
from pathlib import Path
import random
import sys
from types import SimpleNamespace
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import native


def walk(assembly, route):
    """Follow a compiled program's branches, without executing the DSP math."""
    lines = [line.strip('" ;') for line in assembly.splitlines()]
    targets = {line[:-1]: i for i, line in enumerate(lines) if line.endswith(":")}
    pc = 0
    while pc < len(lines):
        line = lines[pc]
        if line.startswith("BTST R2 BY "):
            take = route & (1 << int(line.split()[-1]))
        elif line.startswith("JUMP ") or (line.startswith("IF NOT SZ JUMP ") and take):
            target = targets[line.split()[-1]]
            assert pc < target
            pc = target
        elif not line.endswith(":") and not line.startswith("IF "):
            yield line
        pc += 1


class Compiler(unittest.TestCase):
    def test_shared_paths(self):
        # Related programs split at different positions and rejoin at others.
        rng = random.Random(37)
        base = [1] * 96
        base[94] = 12
        programs = []
        for i in range(75):
            ops = base.copy()
            for j in (1, 2, 14, 33, 40, 60, 92):
                ops[j] = rng.randrange(16)
            programs.append((i, [dict(op=op, c=1) for op in ops], None, SimpleNamespace(len_=[])))
        asm, routes = native.compile_bank(programs + [programs[0]])
        self.assertEqual(routes[0], routes[-1])
        for route, (_, steps, _, _) in zip(routes, programs):
            lines = list(walk(asm, route))
            # The prologue preloads two strides and the first coefficient.
            self.assertEqual(sum("PM(I8,M14)" in line for line in lines), 189)
            self.assertEqual(sum("DM(I0,M6)" in line for line in lines), 2)
            accesses = [line.startswith("DM(I1,") for line in lines if "DM(I1," in line]
            self.assertEqual(accesses, [bool(x["op"] & 8) for x in steps[-1:] + steps[:-1]])

    def test_silent_read_becomes_audible(self):
        steps = [dict(op=1, c=0) for _ in range(96)]
        steps[94]["op"] = 8
        motion = {"kind": "sweep", "params": {"pairs": [{"steps": [40, 41]}]}}
        row = native.shape(steps, motion, SimpleNamespace(len_=[([51],)]))
        for index in (0, 40, 41, 51, 94, 95):
            self.assertFalse(row[(index+1) % 96] & 16)
        self.assertTrue(row[60] & 16)


if __name__ == "__main__":
    unittest.main()
