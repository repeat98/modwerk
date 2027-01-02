# SPDX-License-Identifier: GPL-3.0-or-later
"""Build native panel replays for the shared preview with Granello installed."""

import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from test_dt2_live import native_setup  # noqa: E402

# The four full slot images transfer before the machine menu can select them.
RESTORE_MILLIONS = 1600


class Panel:
    def __init__(self):
        self.at = 0
        self.events = []

    def wait(self, millions):
        self.at += millions * 1_000_000

    def button(self, code, down):
        self.events.append(dict(at_instr=self.at, button=code, down=down))

    def tap(self, code):
        self.button(code, True)
        self.wait(2)
        self.button(code, False)
        self.wait(2)

    def turn(self, encoder, detents):
        self.events.append(dict(at_instr=self.at, turn=encoder, detents=detents))

    def select(self):
        self.tap(12)
        self.tap(12)
        self.wait(RESTORE_MILLIONS)
        self.button(17, True)
        self.wait(2)
        self.tap(2)
        self.wait(2)
        self.button(17, False)
        self.wait(20)
        for _ in range(6):
            self.tap(14)
            self.wait(4)
        self.tap(10)
        self.wait(24)
        self.tap(10)
        self.wait(48)

    def scenario(self, name):
        return dict(name=name, instructions=self.at, clip_last_chunk=True, exact_events=True, events=self.events)


def gestures():
    panel = Panel()
    panel.select()
    panel.turn(2, 24)
    panel.wait(20)
    panel.button(25, True)
    panel.wait(70)
    panel.turn(2, -48)
    panel.wait(75)
    panel.turn(2, -24)
    panel.wait(70)
    panel.button(25, False)
    panel.tap(21)
    panel.tap(21)
    panel.wait(50)
    return panel.scenario('scan-freeze-reverse')


def sequence():
    panel = Panel()
    for op in native_setup():
        if op['op'] == 'run':
            panel.at += RESTORE_MILLIONS * 1_000_000 if op['insns'] == 100_000_000 else op['insns']
        elif op['op'] == 'turn':
            panel.turn(op['enc'], op['detents'])
        else:
            panel.button(op['code'], op['down'])
    panel.tap(20)
    panel.wait(375)
    return panel.scenario('size-pos-locks-lfo')


if __name__ == '__main__':
    print(json.dumps({'scenarios': [gestures(), sequence()]}))
