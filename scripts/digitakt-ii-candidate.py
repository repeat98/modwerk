#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Rehearse the Digitakt II base from a committed revision in a private directory.

Use the same production recipe as the hosted installer. Never use a
development package as a release. This builds the normal base with the effect
slots and installer UI, without the test machine or any remote control hooks.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
MACHINE = Path('sdk/machines/digitakt-ii')


def candidate_version(source, requested):
    """Apply the proposed release number only in the archived source tree."""
    text = source.read_text()
    keys = ('MAJOR', 'MINOR', 'PATCH')
    defines = re.findall(r'^#define (MAJOR|MINOR|PATCH) ([0-9]+)$', text, re.M)
    if len(defines) != 3 or set(dict(defines)) != set(keys):
        raise ValueError('Cannot read the base version from version.c.')
    current = tuple(int(dict(defines)[key]) for key in keys)
    if requested is None:
        return '.'.join(map(str, current))
    parts = requested.split('.')
    if len(parts) != 3 or not all(re.fullmatch('0|[1-9][0-9]{0,2}', part) for part in parts):
        raise ValueError('Use a dotted version such as 0.3.1.')
    version = tuple(map(int, parts))
    if max(version) > 255 or version <= current:
        raise ValueError('Choose a newer version with numbers between 0 and 255.')
    for key, value in zip(keys, version):
        text = re.sub(rf'^#define {key} [0-9]+$', f'#define {key} {value}', text, flags=re.M)
    source.write_text(text)
    return requested


def verify(package):
    symbols = set(package['symbols'])
    blocked = {'mw_link_ramboot_go', 'dt2_test_machine', 'mw_link_held', 'mw_set_store_test',
               'mw_link_program', 'mw_link_key', 'mw_link_enc'}
    expected = {'dt2_fx_packet', 'dt2_fx_status', 'core_fx_setup_tick', 'mw_spiral', 'dt2_transfer_draw'}
    if symbols & blocked or expected - symbols:
        raise ValueError('Unexpected controller functions in the candidate.')
    part = package['build']['dt2_inserts']
    if (set(part) != {'slots', 'sends', 'version'} or part['version'] != 3 or
            not part['sends'] or len(set(part['slots'])) != 14):
        raise ValueError('Expected the slot contract alone, with no bundled sound code.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stock', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--version', help='Try the next base version in the private copy only.')
    args = parser.parse_args()
    stock, out = args.stock.resolve(strict=True), args.out.resolve()
    if out == ROOT or ROOT in out.parents or out.exists():
        parser.error('Choose a new private directory outside the checkout.')
    head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    with tempfile.TemporaryDirectory(prefix='modwerk-dt2-candidate-') as tmp:
        tree = Path(tmp)
        with tempfile.TemporaryFile() as archive:
            subprocess.run(['git', 'archive', head, 'scripts', 'sdk', 'src', 'vendor', 'package.json'],
                           cwd=ROOT, stdout=archive, check=True)
            archive.seek(0)
            subprocess.run(['tar', '-xf', '-'], cwd=tree, stdin=archive, check=True)
        (tree / 'node_modules').symlink_to(ROOT / 'node_modules', target_is_directory=True)
        version = candidate_version(tree / MACHINE / 'elekloader/base/version.c', args.version)
        build = tree / 'candidate'
        subprocess.run(['node', 'scripts/python.mjs', '-B', 'scripts/machine-base.py', 'digitakt-ii',
                        '--stock', stock, '--write', '--out', build], cwd=tree, check=True)
        package, = build.glob('*.elemod')
        verify(json.loads(package.read_bytes()))
        binding = json.loads((tree / MACHINE / 'base-binding.json').read_text())
        if hashlib.sha256(package.read_bytes()).hexdigest() != binding['identity']:
            raise ValueError('The build and its private binding differ.')
        image = build / f'Modwerk_Digitakt_II_{version}-candidate.syx'
        linked = json.loads(subprocess.check_output(
            ['node', 'scripts/link-image.mjs', '--stock', stock, '--elemod', package,
             '--version', '2.0a', '--out', image], cwd=tree))
        digest = hashlib.sha256(image.read_bytes()).hexdigest()
        if linked['sha256'] != digest or not linked.get('run'):
            raise ValueError('The linked Digitakt II image or its controller identity is missing or inconsistent.')
        note = {'revision': head, 'version': version, 'base': binding, 'image': digest, 'run': linked['run'],
                'size': image.stat().st_size, 'file': image.name, 'slots': 14, 'installed': 0}
        (build / 'candidate.json').write_text(json.dumps(note, indent=2) + '\n')
        out.mkdir(mode=0o700, parents=True)
        for file in build.iterdir():
            shutil.copyfile(file, out / file.name)
        print(f"Controller {note['run']['crc32']} ({note['run']['bytes']} bytes), image {digest}")
        print('Private candidate only. No installer pins or hosted files changed.')


if __name__ == '__main__':
    main()
