#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Rehearse the Digitakt II base from a committed revision in a private directory.

Use the same production recipe as the hosted installer. Never use a
development package as a release. This builds the normal base with the effect
slots and installer UI, without the test machine or any remote control hooks.
"""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import runpy
import shutil
import subprocess
import sys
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


def machine_recipe(recipe, version, layout=1):
    if tuple(map(int, version.split('.'))) < (0, 4, 0):
        raise ValueError('USB machines need a distinct candidate version from 0.4.0 onwards.')
    config = json.loads(recipe.read_text())
    config['usbMachines'] = layout
    recipe.write_text(json.dumps(config, indent=2) + '\n')


def verify(package, machines=0):
    symbols = set(package['symbols'])
    blocked = {'mw_link_ramboot_go', 'dt2_test_machine', 'mw_link_held', 'mw_set_store_test',
               'mw_link_program', 'mw_link_key', 'mw_link_enc'}
    expected = {'dt2_fx_packet', 'dt2_fx_status', 'core_fx_setup_tick', 'mw_spiral', 'dt2_transfer_draw'}
    players = {'dt2_player_admit', 'dt2_player_switch', 'dt2_player_frame', 'dt2_player_record',
               'dt2_player_enabled', 'dt2_player_tick', 'dt2_player_views', 'dt2_player_wire_type'}
    if machines:
        expected.update(players)
    else:
        blocked.update(players)
    if package['build'].get('dt2_machine_preview') != (machines or None):
        raise ValueError('Controller and USB machine receiver must be built together.')
    if symbols & blocked or expected - symbols:
        raise ValueError('Unexpected controller functions in the candidate.')
    part = package['build']['dt2_inserts']
    if (set(part) != {'slots', 'sends', 'version'} or part['version'] != 3 or
            not part['sends'] or len(set(part['slots'])) != 14):
        raise ValueError('Expected the slot contract alone, with no bundled sound code.')


def machine_preview(folder, note):
    # Share the site's real USB package builder and allocation accounting.
    # This file goes only to the local, opt-in Vite preview. No OS, module
    # export or candidate image goes into public/ or the release catalogue.
    tools = runpy.run_path(str(ROOT / 'scripts/digitakt-ii-module-packages.py'))
    manifest = json.loads((folder / 'modwerk.module.json').read_text())
    if (manifest['machine'] != 'digitakt-ii' or manifest['category'] != 'machines'
            or manifest['id'] != folder.name or manifest['platform']['build'] != 'build.json'):
        raise ValueError('Expected a Digitakt II machine source folder.')
    with tempfile.TemporaryDirectory() as work:
        path = Path(work) / 'machine.mwrm'
        subprocess.run([sys.executable, '-B', tools['BUILD'], folder, '--machine-preview', '-o', path], check=True)
        data = path.read_bytes()
    if data[:6] != b'MWRM\x00\x09' or data[76:78] != b'\x40\x00':
        raise ValueError('Expected a standalone USB machine package.')
    row = dict(id=folder.name, name=manifest['name'], version=manifest['version'], path='',
               module=data[28:32].hex(), bytes=len(data), runtimeBytes=tools['runtime_bytes'](data),
               sha256=hashlib.sha256(data).hexdigest())
    target = dict(version=note['version'], crc=int(note['run']['crc32'], 16), bytes=note['run']['bytes'])
    return dict(machineBase=target, modules=[dict(manifest, patchSites={})], packages=[row],
                images={folder.name: base64.b64encode(data).decode('ascii')})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--stock', required=True, type=Path)
    parser.add_argument('--out', required=True, type=Path)
    parser.add_argument('--version', help='Try the next base version in the private copy only.')
    layout = parser.add_mutually_exclusive_group()
    layout.add_argument('--usb-machines', dest='machine_layout', action='store_const', const=1,
                        help='Rehearse the two-slot USB machine receiver.')
    layout.add_argument('--shared-usb-machines', dest='machine_layout', action='store_const', const=2,
                        help='Rehearse the four-slot USB machine receiver.')
    parser.add_argument('--preview-module', type=Path,
                        help='Also build a machine from a local source folder for vite --mode dt2-preview.')
    args = parser.parse_args()
    cache = ROOT / 'node_modules/.cache/dt2-fx-preview.json'
    if args.preview_module and (not args.machine_layout or cache.exists()):
        parser.error('Choose a USB machine receiver and a free local preview cache (node_modules/.cache/dt2-fx-preview.json).')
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
        recipe = tree / MACHINE / 'elekloader/base.json'
        if args.machine_layout:
            machine_recipe(recipe, version, args.machine_layout)
        machines = json.loads(recipe.read_text()).get('usbMachines', 0)
        build = tree / 'candidate'
        subprocess.run(['node', 'scripts/python.mjs', '-B', 'scripts/machine-base.py', 'digitakt-ii',
                        '--stock', stock, '--write', '--out', build], cwd=tree, check=True)
        package, = build.glob('*.elemod')
        verify(json.loads(package.read_bytes()), machines)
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
        if machines:
            note['usbMachines'] = machines
        (build / 'candidate.json').write_text(json.dumps(note, indent=2) + '\n')
        preview = machine_preview(args.preview_module.resolve(strict=True), note) if args.preview_module else None
        out.mkdir(mode=0o700, parents=True)
        for file in build.iterdir():
            shutil.copyfile(file, out / file.name)
        if preview:
            cache.parent.mkdir(parents=True, exist_ok=True)
            with cache.open('x') as stream:
                json.dump(preview, stream)
            print('Local module preview:', preview['packages'][0]['sha256'])
        print(f"Controller {note['run']['crc32']} ({note['run']['bytes']} bytes), image {digest}")
        print('Private candidate only. No installer pins or hosted files changed.')


if __name__ == '__main__':
    main()
