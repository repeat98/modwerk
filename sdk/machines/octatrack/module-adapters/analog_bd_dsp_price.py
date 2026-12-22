#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Write Analog BD's declared DSP price from its engine's emulator evidence (0.1.8's performance.json).

The output holds figures and hashes only. Executed instructions stay executed
instructions: the loader converts them like any other emulator-kind claim (7/4).
"""
import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
SOURCES = ('ab_glue.asm', 'bd909.asm', 'bd808.asm', 'dsp909.py', 'dsp808.py', 'fit909.json',
           'dsp_engine.py', 'ab_voice.asm', 'ab_mixer.asm')
BUILD = ('tools/build/ab_image.py', 'tools/build/ab_records.py')
EVIDENCE = 'sdk/octatrack/modules/analog-bassdrum/evidence/performance.json'
FOUR_VOICES = 601.4  # a core's four with their adapter, the same run (performance.json's method)
FEATURE = 3          # per core while the engine is on: the source seam's path (at most +2.00, 0.1.5's chain runs) + the resident stub


def sha(path):
    return hashlib.sha256((ROOT / path).read_bytes()).hexdigest()


def declaration():
    record = json.loads((ROOT / EVIDENCE).read_text())
    peak = record['cycles']['measured']
    return dict(
        schema='modwerk-ab-dsp-price-v1', moduleId='analog-bassdrum', version=record['version'],
        kind='executed-instructions', units='DSP instructions per sample',
        perVoice=math.ceil(peak), perVoiceBasis='the dearest 16-sample block of one 909 (the 808 peaks lower), rounded up; MODEL is a knob, so one price: ' + EVIDENCE,
        perCoreWhileEnabled=FEATURE,
        perCoreBasis='seam path on non-AB tracks measured +2.00 at most (0.1.5, AB image vs original, same chain), plus the resident '
                     'dormant-branch jmp, 4 tracks x 1 instruction per 16-sample block = 0.25 (static count)',
        replaces='the stock source stage of its own track (measured above THRU and above FLEX); FX1/FX2 of that track stay ordinary slots',
        voicesPerCore=4,
        measuredIncrements=[dict(case='one 909, random knobs, retriggers at every offset, mixer in use', voices=1, peakPerVoice=peak),
                            dict(case='four voices with their adapter', voices=4, peakPerVoice=FOUR_VOICES / 4)],
        measuredSeam=[dict(case='dark-stock', core=1, mean=1.5303, peak=0.8125), dict(case='eq-stock-core0', core=0, mean=1.9994, peak=2.0)],
        sourcePins={name: sha(name) for name in (*('sdk/octabam/modules/analog-bassdrum/' + n for n in SOURCES),
                                                 *('sdk/octabam/' + n for n in BUILD), EVIDENCE)},
        limits=['Executed instructions of the engine in an emulator host; not chip cycles, physical timing or hardware headroom.',
                'On the owner\'s MKII three playing voices added 143 to 157 chip cycles a sample each to T1-T4\'s peak '
                '(22 December 2026); the loader charges 7/4 of this price, 307.'],
        hardware=False)


if __name__ == '__main__':
    Path(__file__).with_name('analog_bd_dsp_price.json').write_text(json.dumps(declaration(), indent=1) + '\n')
