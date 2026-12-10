# SPDX-License-Identifier: GPL-3.0-or-later
"""Work units for the checks written in Python: scripts/work-units.mjs explains them.

count('pairs', 2278) appends one JSON line {step, unit, n} to the file MODWERK_WORK_UNITS names, with the step from
MODWERK_WORK_STEP, and does nothing when no file is named. The lines are the same as the JavaScript count() writes.
"""
import json
import os


def count(unit, n=1):
    path = os.environ.get('MODWERK_WORK_UNITS')
    if not path:
        return
    line = json.dumps({'step': os.environ.get('MODWERK_WORK_STEP'), 'unit': unit, 'n': n}, separators=(',', ':'))
    with open(path, 'a', encoding='utf-8') as file:
        file.write(line + '\n')
