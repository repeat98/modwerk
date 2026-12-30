#!/usr/bin/env python3
"""Build a private Amiga source-hook pair in a disposable clone. No install or device commands."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
MACHINE = Path('sdk/machines/octatrack')
ADAPTERS = MACHINE / 'module-adapters'
MODULE = Path('sdk/octatrack/modules/amiga')


def write(path, obj):
    path.write_text(json.dumps(obj, indent=1) + '\n')


def configure(tree, source):
    """Apply the development declarations only to a private build tree."""
    target = tree / MODULE
    pins = json.loads((HERE / 'amiga-trial-inputs.json').read_text())
    for name, digest in pins.items():
        if hashlib.sha256((source / MODULE / name).read_bytes()).hexdigest() != digest:
            raise ValueError('Amiga trial sources differ from the reviewed pair: ' + name)
    # The clone already contains the released module. Overlay only the reviewed inputs.
    # Bound source hashes must not include the screenshots or their MAIN hash.
    # This allows a capture from this build to document it without changing it.
    documentation = ('octamod.module.json', 'CHANGELOG.json', 'README.md', 'TESTING.md',
                     'media/amiga-machine-list.png', 'media/amiga-src.png', 'media/amiga-src-setup.png')
    for name in (*pins, *documentation):
        (target / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / MODULE / name, target / name)
    catalog = tree / 'sdk/catalog.json'
    text = catalog.read_text()
    old = '"id": "amiga",\n      "version": "0.3.0-experimental"'
    if text.count(old) != 1:
        raise ValueError('Recheck the Amiga version before building this pair')
    catalog.write_text(text.replace(old, old.replace('0.3.0-', '0.3.2-')))
    path = tree / MACHINE / 'dsp-sites.json'
    sites = json.loads(path.read_text())
    source_site = sites['sites'][5]
    if source_site['name'] != 'dsp_track_source' or source_site['features'] != [4]:
        raise ValueError('Review the source chain before adding Amiga')
    sites['features'].append(dict(bit=16, name='amiga', cores=['A', 'B'], implies=[], packaged=True,
                                  returnOnly=True, about='Amiga processes source PCM and returns to FLEX'))
    source_site['features'].append(16)
    sites['regions'].append(dict(feature=16, space='x', cores=['A', 'B'], start='0x3700', words='0x140',
                                 about='Amiga: four voices, register saves and immutable tables'))
    write(path, sites)
    path = tree / ADAPTERS / 'machine-ports.json'
    ports = json.loads(path.read_text())
    files = [MODULE / name for name in pins]
    files += [ADAPTERS / 'amiga_source.py', ADAPTERS / 'stock_hook_write_lease.h', MACHINE / 'include/modwerk_events.h',
              MACHINE / 'include/modwerk_page.h']
    ports['ports']['amiga'] = dict(
        controller='amiga_source',
        sources={p.as_posix(): hashlib.sha256((tree / p).read_bytes()).hexdigest() for p in files},
        lease=dict(feature=16, functions=['amiga_render', 'amiga_lease_end']),
        imports=['modwerk_controller_write_begin', 'modwerk_controller_write_end'],
        why='Amiga submits one leased source record to the return-only site 5 member.')
    write(path, ports)
    path = tree / MACHINE / 'elekloader/modset.c'
    text = path.read_text()
    key = 'static const uint32_t base_bound[] = {'
    if text.count(key) != 1:
        raise ValueError('Review the base-bound restore policy')
    path.write_text(text.replace(key, key + '\n    0xd0711972u, /* amiga */'))


def run(tree, *cmd):
    subprocess.run(cmd, check=True, cwd=tree)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--amiga', type=Path, required=True, help='checkout of the paired module PR')
    parser.add_argument('--stock', type=Path, required=True, help='local OS 1.40C')
    parser.add_argument('--out', type=Path, required=True, help='new private directory outside the checkouts')
    args = parser.parse_args()
    stock = args.stock.resolve(strict=True)
    source = args.amiga.resolve(strict=True)
    out = args.out.resolve()
    if any(out.is_relative_to(repo) for repo in [ROOT, source]):
        parser.error('Choose an output outside Git')
    out.mkdir(mode=0o700)
    tree = out / 'trial'
    run(ROOT, 'git', 'clone', '--quiet', '--local', '--single-branch', ROOT, tree)
    (tree / 'node_modules').symlink_to((ROOT / 'node_modules').resolve(strict=True), target_is_directory=True)
    configure(tree, source)
    run(tree, 'npm', 'run', 'prepare')
    run(tree, sys.executable, '-B', MACHINE / 'dsp_sites.py', '--write')
    # Keep both passes and all generated trust files in the private tree.
    run(tree, sys.executable, '-B', ADAPTERS / 'amiga_trial.py', '--build-pair', stock, out)


def build(stock, out):
    """Run inside the clone so that all registries and caches have the trial layout."""
    from base_bound import bind, build as package, rows
    upstream = Path.home() / '.cache/modwerk-upstream'
    os.environ.setdefault('ELEKLOADER_DSP_ASM', str(upstream / 'octabam/vendor/dsp56300/build/source/dsp_host/dsp_asm'))
    kit = upstream / 'elekloader'
    flags = [sys.executable, '-B', MACHINE / 'elekloader/build_core.py', '--dev', '--stock', stock,
             '--upstream', kit, '--dsp-loader', '--usb-input', '--usb-midi', '--packaged-usb-audio',
             '--site-events', '--cached-modules', '--table-owners', ADAPTERS / 'table-owners.json',
             '--resident-stock-hooks', '--resident-on-demand', '--stream-channel', '--module-sets',
             '--sample-editor', '--part-menu', '--module-ui-roots']
    empty, base, trust = out / 'empty', out / 'base', out / 'trust'
    run(ROOT, *flags, '--output', empty)
    symbols = empty / 'symbols.json'
    review_link(out, kit, stock, symbols)
    policies = rows(symbols, kit, trust)
    run(ROOT, *flags, '--output', base, '--controller-policies', trust / 'controller-policies.json',
        '--controller-layout', symbols)
    binding = bind(base, policies)
    write(ROOT / MACHINE / 'base-binding.json', binding)
    run(ROOT, sys.executable, '-B', MODULE / 'hybrid/check_base.py')
    hashes = {}
    for name in ('amiga', 'analog-bassdrum'):
        data, identity = package(name, kit, out / (name + '-work'), binding=binding)
        if identity != binding['identity']:
            raise ValueError('Package bound to a different base')
        (out / (name + '.mwrm')).write_bytes(data)
        hashes[name] = hashlib.sha256(data).hexdigest()
    write(out / 'pair.json', dict(base=binding['identity'], packages=hashes, ramOnly=True))
    print('RAM trial built in', out, flush=True)


def review_link(out, kit, stock, symbols):
    """Accept only a relocation of the two reviewed lease calls in Analog BD's controller."""
    path = HERE / 'machine-recipes.json'
    recipes = json.loads(path.read_text())
    old = recipes['ports']['analog-bassdrum']
    original = json.loads((HERE.parent / 'base-binding.json').read_text())['symbols']
    linked = json.loads(symbols.read_text())
    recipe, image, lease = out / 'recipe.json', out / 'controller.mwrm', out / 'lease.json'
    run(ROOT, sys.executable, '-B', 'sdk/runtime/loader/build.py', '--octabam-machine', 'analog-bassdrum',
        '--stock', stock, '--upstream', kit, '--base-symbols', symbols, '--capture-stock-recipe', recipe,
        '--lease-policy', lease, '-o', image)
    new = json.loads(recipe.read_text())
    if dict(new, imageSha256=old['imageSha256']) != old:
        raise ValueError('Review the changed Analog BD recipe')
    # ABI 8 stores the controller image after its header. Verify the fresh digest
    # before normalizing the two absolute addresses for comparison.
    data = image.read_bytes()
    info = json.loads(lease.read_text())
    if data[:6] != b'MWRM\x00\x08':
        raise ValueError('Expected ABI 8 controller')
    start = 76 + 4 * int.from_bytes(data[20:24], 'big')  # header followed by the hook array
    code = bytearray(data[start:start + info['imageBytes']])
    if hashlib.sha256(code).hexdigest() != new['imageSha256']:
        raise ValueError('Unexpected machine image layout')
    for fn in ('begin', 'end'):
        name = 'modwerk_controller_write_' + fn
        end = info[fn + 'Return']
        if code[end-6:end-4] != b'\x4e\xb9' or int.from_bytes(code[end-4:end], 'big') != linked[name]:
            raise ValueError('Unexpected lease call in Analog BD')
        code[end-4:end] = original[name].to_bytes(4, 'big')
    if hashlib.sha256(code).hexdigest() != old['imageSha256']:
        raise ValueError('Analog BD controller changed outside its lease calls')
    recipes['ports']['analog-bassdrum'] = new
    write(path, recipes)


if __name__ == '__main__':
    if len(sys.argv) == 4 and sys.argv[1] == '--build-pair':
        out = Path(sys.argv[3]).resolve()
        if ROOT != out / 'trial' or not (out / 'trial' / MODULE / 'hybrid').is_dir():
            raise SystemExit('Build only in the isolated trial checkout')
        build(Path(sys.argv[2]), out)
    else:
        main()
