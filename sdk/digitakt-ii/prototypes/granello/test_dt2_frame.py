# SPDX-License-Identifier: GPL-3.0-or-later
"""Verify native SIZE/POS locks and the POS LFO in a private Digitakt II emulator build."""

import argparse
import hashlib
from itertools import groupby
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory, TemporaryFile


HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
TRACE = '0x47ef8000'
SAMPLE_PACKET = '0x80005422'
BASE = (0x0C00, 0x0458)
LOCK_5 = (0x2F00, 0x3070)
LOCK_13 = (0x0400, 0x0248)


def build(stock, output, configure=None):
    with TemporaryDirectory(prefix='granello-frame-tree-') as name, TemporaryFile() as archive:
        tree = Path(name)
        subprocess.run(['git', 'archive', 'HEAD', 'scripts', 'sdk', 'src', 'vendor', 'package.json'],
                       cwd=REPO, stdout=archive, check=True)
        archive.seek(0)
        subprocess.run(['tar', '-xf', '-'], cwd=tree, stdin=archive, check=True)
        (tree / 'node_modules').symlink_to(REPO / 'node_modules', target_is_directory=True)

        base = tree / 'sdk/machines/digitakt-ii/elekloader'
        shutil.copyfile(HERE / 'dt2-frame-probe.c', base / 'base/machines-fixture.c')
        for header in ('dt2-src.h', 'granello.h'):
            shutil.copyfile(HERE / header, base / 'base' / header)
        recipe = base / 'base.json'
        config = json.loads(recipe.read_text())
        if configure is None:
            config['dev']['subscribe'].append(dict(event='ev_frame_params', fn='granello_probe_before', order=1))
        else:
            configure(base, config['dev'])
        recipe.write_text(json.dumps(config))
        destination = output / 'base'
        subprocess.run([sys.executable, '-B', 'scripts/machine-base.py', 'digitakt-ii', '--stock', stock,
                        '--out', destination, '--dev'], cwd=tree, check=True)
        package, = destination.glob('*.elemod')
        image = output / 'frame-probe.syx'
        subprocess.run(['node', 'scripts/link-image.mjs', '--stock', stock, '--elemod', package,
                        '--version', '2.0a', '--out', image], cwd=tree, check=True)
    return image


def turns(encoder, packets, detents):
    return [f'turn:{encoder}:{detents}', 'wait:2M'] * packets


def replay(lfo_depth):
    # Select the added SAMPLE machine and clear the seeded pattern from the panel.
    steps = ['tap:12', 'wait:30M', 'tap:12', 'wait:100M', 'press:17', 'wait:2M', 'tap:2',
             'wait:2M', 'release:17', 'wait:20M']
    steps += ['tap:14', 'wait:4M'] * 6
    steps += ['tap:10', 'wait:24M', 'tap:10', 'wait:48M', 'frame:src', 'press:17', 'tap:20',
              'release:17', 'wait:40M']
    steps += turns(3, 14, 4) + turns(5, 14, 4) + ['wait:20M', 'tap:19', 'wait:20M']
    for trig in (25, 29, 33, 37):
        steps += [f'tap:{trig}', 'wait:4M']
    for trig, packets, detents in ((29, 36, 4), (37, 9, -4)):
        steps += [f'press:{trig}', 'wait:10M']
        steps += turns(3, packets, detents) + turns(5, packets, detents)
        steps += ['wait:20M', f'frame:lock-{trig}', f'release:{trig}', 'wait:20M']

    # LFO 1 to the renamed SAMPLE destination Position. Vary only the depth.
    steps += ['tap:19', 'wait:20M', 'tap:6', 'wait:20M', 'turn:4:1', 'wait:20M']
    steps += ['tap:14', 'wait:6M'] * 5 + ['frame:pos-destination', 'tap:10', 'wait:20M']
    steps += turns(8, 25, lfo_depth) + ['wait:30M', 'frame:lfo-depth', 'tap:20']
    steps += ['wait:5M', f'peek:{TRACE}:8', f'peek:{SAMPLE_PACKET}:20'] * 144
    return steps


def run_panel(command, output, name, steps, *state):
    file = output / f'{name}.steps'
    file.write_text('\n'.join(steps) + '\n')
    screens = output / name
    screens.mkdir()
    result = subprocess.run([*command, *state, '--steps', '@' + str(file), '--out', screens],
                            capture_output=True, text=True, env={**os.environ, 'DIGI_INTC_FORCE': '1'})
    (output / f'{name}.json').write_text(result.stdout)
    if result.returncode:
        raise RuntimeError(f'{name} failed. See {output / (name + ".json")}\n{result.stderr}')
    return json.loads(result.stdout)['results']


def observations(results):
    tapped = [row for row in results if row.get('peek') == TRACE]
    sent = [row for row in results if row.get('peek') == SAMPLE_PACKET]
    assert len(tapped) == len(sent) == 144
    frames = []
    previous_tick = 0
    for before, after in zip(tapped, sent):
        tick, size, pos = struct.unpack('>IHH', bytes.fromhex(before['hex']))
        packet = struct.unpack('>10H', bytes.fromhex(after['hex']))
        assert tick > previous_tick and before['icount'] == after['icount']
        previous_tick = tick
        frames.append(((size, pos), (packet[2], packet[6])))
    return frames


def verify(control, lfo):
    for frames in (control, lfo):
        stable = [anchor for anchor, group in groupby(pair[0] for pair in frames) if len(list(group)) >= 3]
        assert stable[:4] == [BASE, LOCK_5, BASE, LOCK_13], stable
        assert set(pair[0] for pair in frames) == {BASE, LOCK_5, LOCK_13}
    assert all(anchor == sent for anchor, sent in control)
    assert all(anchor[0] == sent[0] for anchor, sent in lfo)
    for anchor in (BASE, LOCK_5, LOCK_13):
        positions = {sent[1] for before, sent in lfo if before == anchor}
        assert len(positions) > 4, (anchor, positions)
        print(f'Hook SIZE/POS {anchor[0]:04x}/{anchor[1]:04x}, '
              f'sent POS {min(positions):04x}..{max(positions):04x} ({len(positions)} distinct values)')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stock', required=True, type=Path)
    parser.add_argument('--panel-drive', required=True, type=Path)
    parser.add_argument('--card', required=True, type=Path, help='Digitakt II emulator card with one sample assigned')
    parser.add_argument('--out', required=True, type=Path, help='New private directory outside the checkout')
    args = parser.parse_args()
    output = args.out.resolve()
    if output.is_relative_to(REPO) or output.exists():
        parser.error('Choose a new private output directory outside the checkout.')
    output.mkdir(mode=0o700)
    stock = args.stock.resolve(strict=True)
    image = build(stock, output)
    with stock.open('rb') as file:
        checksum = hashlib.file_digest(file, 'sha256').hexdigest()
    command = [args.panel_drive.resolve(strict=True), image, '--base', checksum,
               '--card-image', args.card.resolve(strict=True), '--ssi-hz', '96000', '--hold', '2000000']
    ready = output / 'ready.snap'
    run_panel(command, output, 'boot', [f'peek:{TRACE}:8'], '--after', '600000000', '--save-state', ready)
    control = run_panel(command, output, 'depth-zero', replay(0), '--after', '0', '--state', ready)
    lfo = run_panel(command, output, 'lfo-pos', replay(4), '--after', '0', '--state', ready)
    verify(observations(control), observations(lfo))


if __name__ == '__main__':
    main()
