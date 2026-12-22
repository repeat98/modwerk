#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Read-only SAVE TO NEW comparison. Use disposable, unmounted copies, never the active card."""
import argparse
import hashlib
from pathlib import Path

OWNERS = {
    'kits': 'Kits', 'kitsedit': 'Kits edit pool', 'scenes': 'Scenes',
    'arrbook': 'Songbook', 'arrlists': 'Songbook', 'arrlend': 'Songbook',
    **{f'arr{i:02}': 'Songbook' for i in range(9, 129)},
    'project': 'FX map',
}
NAMES = {f'{name}.{ext}': owner for name, owner in OWNERS.items() for ext in ('work', 'strd')}


def snapshot(folder):
    """No recursion, no sample reads, no truncation of unrelated names."""
    result = {}
    if not folder.is_dir():
        raise ValueError(f'No project folder at {folder}')
    for path in folder.iterdir():
        name = path.name.lower()
        if name not in NAMES:
            continue
        if name in result or path.is_symlink() or not path.is_file():
            raise ValueError(f'Ambiguous project entry {name}')
        with path.open('rb') as stream:
            if NAMES[name] == 'FX map':
                # Other project settings, including the project name, may change.
                rows = stream.read().splitlines()
                rows = sorted(row for row in rows if row.startswith((b'#MODWERK_FX=', b'#MODWERK_MC=')))
                result[name] = hashlib.sha256(b'\n'.join(rows)).hexdigest()
            else:
                result[name] = hashlib.sha256(stream.read()).hexdigest()
    if 'project.work' not in result:
        raise ValueError(f'No project.work in {folder}')
    return result


def compare(before, original, saved=None, expected=None):
    """For dirty saves expected is a control save containing the same edits."""
    if len({p.resolve() for p in (before, original, saved, expected) if p}) != sum(
            p is not None for p in (before, original, saved, expected)):
        raise ValueError('Use distinct project copies')
    baseline = snapshot(before)
    checks = [('original', baseline, snapshot(original))]
    if saved is not None:
        checks.append(('new', snapshot(expected) if expected else baseline, snapshot(saved)))
    failures = []
    for side, wanted, found in checks:
        for name in sorted(wanted.keys() | found.keys()):
            if wanted.get(name) != found.get(name):
                reason = 'missing' if name not in found else 'unexpected' if name not in wanted else 'changed'
                failures.append(f'{side} {NAMES[name]} {name} {reason}')
    return failures


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('before', type=Path, help='pristine copy from before the operation')
    parser.add_argument('original', type=Path, help='source project after the operation')
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--saved', type=Path, help='new project after reloading')
    mode.add_argument('--failed', action='store_true', help='check only the source after a failed or cancelled save')
    parser.add_argument('--expected', type=Path, help='control project saved with the intended edits')
    args = parser.parse_args()
    if args.expected and args.failed:
        parser.error('A failed save has no new project to compare')
    problems = compare(args.before, args.original, args.saved, args.expected)
    for problem in problems:
        print(problem)
    if not problems:
        print('Source preserved' if args.failed else 'Source and new project match their controls')
    raise SystemExit(bool(problems))
