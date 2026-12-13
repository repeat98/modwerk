#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Rehearse the 0.3.0 base from a committed revision in a private directory.

Keep the installer pins intact until the unit checks are complete. Never use a
development package as a release. This builds the normal base with the effect
slots and installer UI, without the test machine or any remote control hooks.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
MACHINE = Path('sdk/machines/digitakt-ii')
PROFILE = MACHINE / 'elekloader'


def prepare(tree):
    profile = tree / PROFILE
    for overlay in ('fx-loader.patch', 'menu-empty.patch'):
        subprocess.run(['git', 'apply', '--whitespace=error', str(profile / overlay)], cwd=profile, check=True)
    subprocess.run([sys.executable, '-B', tree / MACHINE / 'tools/menu_icons.py',
                    '--candidate', profile / 'base/menu-icons.h'], check=True)
    records = json.loads(subprocess.check_output(
        ['node', 'scripts/digitakt-ii-fx-packages.mjs', 'records', profile / 'base/fx-fixture.c'], cwd=tree))
    if len(records) != 14:
        raise ValueError('Expected fourteen independent effect slots.')

    recipe = profile / 'base.json'
    config = json.loads(recipe.read_text())
    add, dev = config['add'], config.pop('dev')
    sources = {'insert-fx.c', 'insert-fx-time.c', 'insert-fx-setup.c', 'insert-fx-routing.s',
               'fx-packages.c', 'transfer.c', 'spiral-entry.s', 'spiral.c', 'fx-fixture.c'}
    sites = {'mw_spiral', 'mw_fx_routing_dl', 'mw_fx_routing_ch', 'mw_fx_routing_rv'}
    flags = ('-DMODWERK_FX_PACKAGES', '-Dcore_mixer_descriptor=', '-Dcore_voice_event=',
             '-DINTRO_', '-DUPLOAD_AT=', '-DPARAM_PAGES_AT=', '-DTRACK_VIEW_VT=')
    add['sources'] += [v for v in dev['sources'] if Path(v).name in sources]
    add['sites'] += [v for v in dev['sites'] if v['target'] in sites]
    add['subscribe'] += [v for v in dev['subscribe'] if v['fn'].startswith(('core_fx_', 'dt2_transfer_'))]
    add['cflags'] += [v for v in dev['cflags'] if v.startswith(flags)]
    add['effects'] = dev['effects']
    add['collections']['core_fx'] = dev['collections']['core_fx']
    add['contribute'] += [v for v in dev['contribute'] if v['to'] == 'core_kitdata'] + records
    if 'MODWERK_DEV' in json.dumps(add):
        raise ValueError('Development build flag in rehearsal.')
    recipe.write_text(json.dumps(config, indent=2) + '\n')
    version = profile / 'base/version.c'
    before = '#define MAJOR 0\n#define MINOR 2\n#define PATCH 1'
    source = version.read_text()
    if source.count(before) != 1:
        raise ValueError('The release changed. Review the rehearsal recipe.')
    version.write_text(source.replace(before, '#define MAJOR 0\n#define MINOR 3\n#define PATCH 0'))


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
        prepare(tree)
        build = tree / 'candidate'
        subprocess.run(['node', 'scripts/python.mjs', '-B', 'scripts/machine-base.py', 'digitakt-ii',
                        '--stock', stock, '--write', '--out', build], cwd=tree, check=True)
        package, = build.glob('*.elemod')
        verify(json.loads(package.read_bytes()))
        binding = json.loads((tree / MACHINE / 'base-binding.json').read_text())
        if hashlib.sha256(package.read_bytes()).hexdigest() != binding['identity']:
            raise ValueError('The build and its private binding differ.')
        image = build / 'Modwerk_Digitakt_II_0.3.0-candidate.syx'
        linked = json.loads(subprocess.check_output(
            ['node', 'scripts/link-image.mjs', '--stock', stock, '--elemod', package,
             '--version', '2.0a', '--out', image], cwd=tree))
        digest = hashlib.sha256(image.read_bytes()).hexdigest()
        if linked['sha256'] != digest or not linked.get('run'):
            raise ValueError('The linked Digitakt II image or its controller identity is missing or inconsistent.')
        note = {'revision': head, 'base': binding, 'image': digest, 'run': linked['run'],
                'size': image.stat().st_size, 'file': image.name, 'slots': 14, 'installed': 0}
        (build / 'candidate.json').write_text(json.dumps(note, indent=2) + '\n')
        out.mkdir(mode=0o700, parents=True)
        for file in build.iterdir():
            shutil.copyfile(file, out / file.name)
        print(f"Controller {note['run']['crc32']} ({note['run']['bytes']} bytes), image {digest}")
        print('Private candidate only. No installer pins or hosted files changed.')


if __name__ == '__main__':
    main()
