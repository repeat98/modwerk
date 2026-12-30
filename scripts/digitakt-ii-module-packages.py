#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Publish the Digitakt II's runtime packages for the site's sync, as octatrack-module-packages.py does the Octatrack's:
every module in sdk/digitakt-ii/modules built from its own source (sdk/machines/digitakt-ii/tools/build_package.py) to
public/digitakt-ii-modules/<id>/<version>.mwrm, listed in src/engine/assets/digitakt-ii-module-packages.json.
The Midiverb export (.mwre) contains the engine alone. The publisher and the installer both verify it against
the full member download, which also includes the licensed bank.

    node scripts/python.mjs -B scripts/digitakt-ii-module-packages.py           # build and write
    node scripts/python.mjs -B scripts/digitakt-ii-module-packages.py --check   # rebuild and compare, write nothing
"""
import argparse
import hashlib
import json
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
MODULES = APP / 'sdk/digitakt-ii/modules'
BUILD = APP / 'sdk/machines/digitakt-ii/tools/build_package.py'
PUBLIC = APP / 'public'
MANIFEST = APP / 'src/engine/assets/digitakt-ii-module-packages.json'


def build(folder, out, *, machine=False):
    args = [sys.executable, '-B', str(BUILD), str(folder), '-o', str(out)]
    if machine:
        args.append('--machine-preview')
    subprocess.run(args, check=True, capture_output=True, text=True)
    return out.read_bytes()


def runtime_bytes(data):
    """ColdFire allocation in loader.c, including the complete image described by an MWRE header."""
    abi, = struct.unpack_from('>H', data, 4)
    image, bss, _, _, sites = struct.unpack_from('>5I', data, 8)
    # DT2 FX carry their sound code inside the image. A separate DSP tail would need its own allocation.
    if abi > 9 or (abi >= 5 and any(data[32:38])) or (abi >= 9 and any(data[78:80])):
        raise ValueError('Update Digitakt II memory accounting for this package format.')
    # loader.h with the Digitakt II runtime_events.h: sizeof(runtime_module) = 286, sizeof(runtime_site) = 74.
    return ((286 + sites * 74 + 15) & ~15) + ((image + bss + 15) & ~15)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true', help='rebuild every listed package and compare, writing nothing')
    args = parser.parse_args()
    rows = []
    with tempfile.TemporaryDirectory() as tmp:
        for folder in sorted(p for p in MODULES.iterdir() if (p / 'modwerk.module.json').is_file()):
            manifest = json.loads((folder / 'modwerk.module.json').read_text())
            suffix = '.mwre' if folder.name == 'midiverb' else '.mwrm'
            machine = manifest['category'] == 'machines'
            data = build(folder, Path(tmp) / (folder.name + suffix), machine=machine)
            path = 'digitakt-ii-modules/%s/%s%s' % (folder.name, manifest['version'], suffix)
            rows.append({'id': folder.name, 'version': manifest['version'], 'name': manifest['name'],
                         'module': data[28:32].hex(), 'bytes': len(data), 'runtimeBytes': runtime_bytes(data),
                         'sha256': hashlib.sha256(data).hexdigest(), 'path': path})
            if args.check:
                published = PUBLIC / path
                if not published.is_file() or published.read_bytes() != data:
                    sys.exit('%s: the published package is not what its source builds. Run without --check.' % path)
            else:
                (PUBLIC / path).parent.mkdir(parents=True, exist_ok=True)
                (PUBLIC / path).write_bytes(data)
    flags = json.loads((BUILD.parents[1] / 'elekloader/base.json').read_text())['add']['cflags']
    pool = next(int(flag.split('=')[1], 0) for flag in flags if flag.startswith('-DRUNTIME_POOL_BYTES='))
    text = json.dumps({'poolBytes': pool, 'packages': rows}, indent=2) + '\n'
    if args.check:
        if not MANIFEST.is_file() or MANIFEST.read_text() != text:
            sys.exit('%s is not what the sources build. Run without --check.' % MANIFEST.relative_to(APP))
        print('digitakt-ii module packages: %d rebuilt byte for byte' % len(rows))
    else:
        MANIFEST.write_text(text)
        print('digitakt-ii module packages: %d written' % len(rows))


if __name__ == '__main__':
    main()
