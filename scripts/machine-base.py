#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a machine's Modwerk base from its source with the in-tree firmware builder and check it against its binding.

    npm run machine:base -- analog-rytm-mkii --stock /private/Analog-Rytm_MKII_OS1.74.syx
    npm run machine:base -- analog-rytm-mkii --stock ... --out /private/NEW-DIR   # keep each .elemod
    npm run machine:base -- analog-rytm-mkii --stock ... --write                  # record a new identity
    npm run machine:base -- analog-rytm-mkii --stock ... --dev --out /private/DIR # development bases, never released

sdk/machines/<id>/elekloader/base.json names the core folder beside it (mod.json and its sources), the SDK
headers, the OS and the reviewed toolchain (sdk/build/Dockerfile's GCC and binutils for m68k-elf).
The compiler driver, device profiles and codec live in sdk/firmware_builder and sdk/firmware_codec.
No external SDK checkout or Python import alias is needed.
Modwerk's own sources, sites and tables are base.json's add, merged into the staged mod.json, so the imported files
stay exact; a site names its stock bytes by length and SHA-256, filled from the user's OS. The base is built in a
temporary tree outside Git and checked against the compatibility reference in the repository: it must keep every item of
the fields base.json lists under reference.keeps. It is identified by the SHA-256 of its package, recorded
in sdk/machines/<id>/base-binding.json; without --write a different identity fails. The stock OS is read where it
lies and never copied into the repository.
base.json's variants name the layouts the base comes in, the first the default: a variant with "add": false leaves
add's parts out, so a build that needs none of them does not pay for them, and one with "leave" takes add without the
items those names match (shell patterns, each of which must match something): a source or cflag itself, a site's addr or
target, a subscription's fn, a contribution's symbols, a storage field's sym, a defsym's or collection's name. What
remains keeps add's order, so the variant with all of add is built as before. base.json's common holds what every
variant carries (the same keys as add), merged before add; with neither, a variant is the imported recipe alone.
Each variant is built and checked the same way, and the binding records every variant's identity under variants, the default's as identity.
common, add and dev may each hold shared: sdk/runtime/ sources copied into a staged folder beside the machine's own,
such as the runtime loader, staged whenever that part is (the Model:Cycles' add stages the loader in every base).
base.json's dev holds what only development bases carry (the same keys as add, its own about), such as a USB
link any host may drive with no hand on the unit: --dev builds every variant with dev merged after add, writes them
as modwerk-base-<id>-dev-<sha>.elemod and checks them against no binding, so they can never be recorded or released.
A machine whose OS shares another's base names that machine in source: its elekloader folder is staged instead,
with this machine's own folders beside it. recipe then replaces the imported recipe's device, defsym and sites
(sites named by length and SHA-256, as add's) and adds sources. copies lays files of this machine's copies/ folder
over the staged ones; each names the file it was made from and that file's SHA-256, and the build refuses once the
original has changed, so a copy is redone rather than silently left behind. A machine's own base uses copies too,
where the imported core must differ, so the imported files stay exact (the Digitakt II's kit-data room).
For a device without a built-in profile, the machine's
elekloader/device.json holds its facts, and the build registers it with the builder before it starts.
"""
import argparse
import fnmatch
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

APP = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP / 'sdk'))
import firmware_builder  # noqa: E402
from firmware_builder import devices, formats  # noqa: E402
from firmware_builder.sdk import build as sdk  # noqa: E402
sys.path.append(str(APP / 'sdk/runtime'))
import m68k_codegen  # noqa: E402


def sha(data):
    return hashlib.sha256(data).hexdigest()


def run(args, **kwargs):
    return subprocess.run(args, capture_output=True, text=True, **kwargs)


def inside_git(path):
    probe = path.resolve()
    while not probe.exists():
        probe = probe.parent
    result = run(['git', '-C', str(probe), 'rev-parse', '--is-inside-work-tree'])
    return result.returncode == 0 and result.stdout.strip() == 'true'


def stock_sha(machine, os_version):
    profile = json.loads((APP / 'sdk/machines' / machine / 'machine.json').read_text())
    for release in profile['firmware']['releases']:
        if release['version'] == os_version and release['files']:
            return release['files'][0]['sha256']
    raise ValueError('machine.json lists no stock file for OS %s.' % os_version)


def carried_devices():
    """{key: device facts} of the devices Modwerk's builder carries where the pinned kit has none: each machine's
    elekloader/device.json (owner, 19 November 2026). Hex numbers are strings there."""
    found = {}
    for path in sorted((APP / 'sdk/machines').glob('*/elekloader/device.json')):
        facts = json.loads(path.read_text())['device']
        found[facts['key']] = facts
    return found


def carry_device(devices, key):
    """Register the carried device `key` with the kit's Python SDK, unless the kit knows it. -> whether it is known now."""
    if any(d.key == key for d in devices.devices()):
        return True
    facts = carried_devices().get(key)
    if facts is None:
        return False
    num = lambda value: int(value, 16) if isinstance(value, str) else value
    span = lambda pair: (num(pair[0]), num(pair[1]))
    releases = {r['version']: devices.Release(version=r['version'], syx_sha256=r['syx_sha256'],
                                              main_sha256=r['main_sha256'], main_len=r['main_len'])
                for r in facts['releases']}
    devices.devices().append(devices.Device(
        key=facts['key'], name=facts['name'], sysex_id=num(facts['sysex_id']), releases=releases,
        main_section=facts['main_section'], main_load=num(facts['main_load']), stage=num(facts['stage']),
        flash_at=num(facts['flash_at']), flash_limit=num(facts['flash_limit']), trailer=facts['trailer'],
        hmac_key_from=(facts['hmac_key_from'][0], facts['hmac_key_from'][1].encode()), isa=facts['isa'],
        areas={name: span(area) for name, area in facts['areas'].items()}, ddr=span(facts['ddr']),
        recovery=facts['recovery'], toolchain=facts['toolchain']))
    return True


def check_toolchain(toolchain):
    """The reviewed compiler: another GCC or binutils links a different base."""
    cross = toolchain['cross']
    gcc = run([cross + 'gcc', '-dumpfullversion'])
    if gcc.returncode or gcc.stdout.strip() != toolchain['gcc']:
        raise ValueError('%sgcc %s is needed (found %s): use sdk/build/Dockerfile\'s image or a matching toolchain.'
                         % (cross, toolchain['gcc'], gcc.stdout.strip() or 'none'))
    asm = run([cross + 'as', '--version'])
    if asm.returncode or not re.search(r'\b%s(\.|\s|$)' % re.escape(toolchain['binutils']), asm.stdout.splitlines()[0]):
        raise ValueError('%sas from binutils %s is needed (found %s).'
                         % (cross, toolchain['binutils'], (asm.stdout.splitlines() or ['none'])[0]))


LISTS = ('sources', 'cflags', 'sites', 'subscribe', 'contribute', 'storage', 'weak', 'copied', 'requires', 'conflicts')
DICTS = ('defsym', 'collections', 'shared')


def merge(mod, add, sites):
    """mod.json with Modwerk's additions (base.json's add) after the imported recipe's own: lists extended,
    names added but never redefined. `sites` are add's sites with their stock bytes resolved."""
    for key, value in add.items():
        if key in LISTS:
            mod[key] = list(mod.get(key, [])) + list(sites if key == 'sites' else value)
        elif key in DICTS:
            merged = dict(mod.get(key, {}))
            for name, item in value.items():
                if name in merged and merged[name] != item:
                    raise ValueError('base.json add: %s %s is already defined by the core.' % (key, name))
                merged[name] = item
            mod[key] = merged
        else:
            raise ValueError('base.json add: %s is not something a base adds.' % key)
    return mod


def stock_sites(sites, stock):
    """Modwerk's sites name the stock bytes they replace by length and SHA-256, as Modwerk's modules do, so the
    repository holds none; the user's OS supplies them, checked against the hash."""
    parsed, dev, _ = formats.load(str(stock))
    image = formats.main_image(parsed, dev)
    resolved = []
    for site in sites:
        at = int(site['addr'], 16) - dev.main_load
        data = bytes(image[at:at + site['len']])
        if len(data) != site['len'] or sha(data) != site['stockSha256']:
            raise ValueError('Site %s: your OS does not hold the bytes base.json guards.' % site['addr'])
        resolved.append(dict({k: v for k, v in site.items() if k not in ('len', 'stockSha256')}, stock=data.hex()))
    return resolved


def variants(config):
    """[(name, with add, what it leaves out of add)] in base.json's order, the default first; a base without variants
    is one layout with add."""
    out = []
    for name, variant in config.get('variants', {'base': {'add': True}}).items():
        leave = list(variant.get('leave', []))
        if leave and not variant['add']:
            raise ValueError('base.json variant %s: leave names parts of add, which it does not take.' % name)
        out.append((name, bool(variant['add']), leave))
    return out


def item_names(item):
    """The names an item of add answers to, for a variant's leave: a source or cflag itself, a site's addr and target,
    a subscription's fn, a storage field's sym, and the symbols a contribution's relocations point at."""
    if isinstance(item, str):
        return [item]
    names = [item[key] for key in ('addr', 'target', 'fn', 'sym') if isinstance(item.get(key), str)]
    return names + [reloc[2][4:] for reloc in item.get('relocs', [])
                    if isinstance(reloc[2], str) and reloc[2].startswith('sym:')]


def leave_out(add, leave):
    """add without the items `leave`'s patterns match, in add's order. A pattern that matches nothing is refused, so an
    item renamed in add does not stay in the variant unnoticed."""
    used = set()

    def left(names):
        hit = [pattern for pattern in leave if any(fnmatch.fnmatchcase(name, pattern) for name in names)]
        used.update(hit)
        return bool(hit)
    out = {}
    for key, value in add.items():
        if key == 'about':
            out[key] = value
        elif key in DICTS:
            out[key] = {name: item for name, item in value.items() if not left([name])}
        else:
            out[key] = [item for item in value if not left(item_names(item))]
    out = {key: value for key, value in out.items() if value}   # a key left empty is left out, as if add had none
    unused = [pattern for pattern in leave if pattern not in used]
    if unused:
        raise ValueError('base.json: a variant\'s leave names %s, which add does not hold.' % ', '.join(unused))
    return out


def parts(config, add=True, dev=False, leave=()):
    """What a variant merges into the recipe: base.json's common, then add when the variant takes it (without what
    `leave` matches), then dev for a development base. Lists are joined; a name two of them define is refused."""
    out = {}
    taken = [leave_out(config.get('add', {}), leave) if leave else config.get('add', {})] if add else []
    # Digitakt II keeps its production controller separate from development-only
    # hooks. A release must never inherit new remote commands from the dev build.
    variant = [config['dev']] if dev else [config['release']] if add and 'release' in config else []
    for part in [config.get('common', {})] + taken + variant:
        for key, value in part.items():
            if key == 'about':
                continue
            if key in DICTS:
                merged = dict(out.get(key, {}))
                for name, item in value.items():
                    if name in merged:
                        raise ValueError('base.json: %s %s is defined twice (common, add, dev).' % (key, name))
                    merged[name] = item
                out[key] = merged
            else:
                out[key] = list(out.get(key, [])) + list(value)
    return out


RECIPE = ('device', 'defsym', 'sites', 'sources')


def retarget(mod, recipe, sites):
    """mod.json for another machine's OS: recipe's device, defsym and sites (`sites`, their stock bytes resolved)
    in place of the imported ones, and its sources after them."""
    for key, value in recipe.items():
        if key not in RECIPE:
            raise ValueError('base.json recipe: %s is not something a recipe replaces.' % key)
        mod[key] = list(mod.get(key, [])) + list(value) if key == 'sources' else sites if key == 'sites' else value
    return mod


def held_ranges(sites):
    """The stock bytes a base's sites patch, as sorted address ranges with touching ones joined: [(start, end)]."""
    # a site names its length (base.json, a package) or the stock bytes it replaces (an imported core's mod.json)
    length = lambda site: site['len'] if 'len' in site else len(site['stock']) // 2
    spans = sorted((int(site['addr'], 16), int(site['addr'], 16) + length(site)) for site in sites)
    out = []
    for start, end in spans:
        if out and start <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], end))
        else:
            out.append((start, end))
    return out


def held_header(ranges):
    """held-sites.h: the base's own sites for the runtime glue's patchable (a module never patches over them)."""
    rows = ''.join('    {0x%08xu, 0x%08xu},\n' % r for r in ranges)
    return ("/* Generated by scripts/machine-base.py from the core's and base.json's sites: the stock bytes this base patches,\n"
            ' * joined into ranges. The runtime glue refuses a module site over any of them. Do not edit. */\n'
            '#define MW_HELD_SITES %du\nstatic const uint32_t mw_held_sites[MW_HELD_SITES][2] = {\n%s};\n' % (len(ranges), rows))


def usb_machines(config, dev):
    # The private candidate opts in through its archived recipe only. A
    # developer's environment must never change the normal release package.
    if dev:
        preview = os.environ.get('MODWERK_DT2_MACHINE_PREVIEW')
        return int(preview) if preview in ('1', '2') else 0
    layout = config.get('usbMachines')
    return layout if layout in (1, 2) else 0


def dev_fx_slots(dev):
    # The release binding remains on layout 3. Development can also build
    # without the optional module source on the shared base branch.
    return ['--slot15'] if dev and (APP / 'sdk/digitakt-ii/verberation/effect.json').is_file() else []


def stage(machine, config, root, sites=None, add=True, recipe_sites=None, dev=False, leave=()):
    """The core folder and its sibling sources as mod.json expects them, with the SDK headers beside mod.json
    (the SDK compiles with -I on the mod's own folder first), and base.json's additions merged into the staged
    mod.json, so the imported files stay exact. Without `sites` (no stock OS at hand) the sites are left out;
    without `add` (a variant that leaves them out) only common is merged, and with no common either the imported
    recipe is staged alone; `leave` takes add without what its patterns match. `dev` merges base.json's dev on top,
    for a development base. base.json's `version` names the base in place of the imported recipe's: the builder picks
    a base's mod area by it (the device's coreDdr, src/engine/elektron/devices.ts)."""
    own = APP / 'sdk/machines' / machine / 'elekloader'
    source = APP / 'sdk/machines' / config.get('source', machine) / 'elekloader'
    mods = root / 'mods'
    for item in source.iterdir():
        if item.is_dir() and item.name != 'copies':
            shutil.copytree(item, mods / item.name)
    if source != own:
        for item in own.iterdir():
            if item.is_dir() and item.name != 'copies':
                shutil.copytree(item, mods / item.name)
    for copy in config.get('copies', []):
        if sha((source / copy['from']).read_bytes()) != copy['sha256']:
            raise ValueError('%s has changed since its copy %s was made from it: redo the copy, then record the new '
                             'SHA-256 in base.json.' % (source.relative_to(APP) / copy['from'], copy['path']))
        shutil.copyfile(own / 'copies' / copy['path'], mods / copy['path'])
    # Both controllers use the same USB protocol, icons and independent slot records.
    dt2_effects = machine == 'digitakt-ii' and (dev or (add and 'release' in config))
    if dt2_effects:
        overlays = ['fx-loader.patch', 'menu-empty.patch']
        if dev:
            overlays.append('trial-hello.patch')
        if dev_fx_slots(dev):
            overlays.append('fx-slot15.patch')
        for overlay in overlays:
            subprocess.run(['git', 'apply', '--whitespace=error', str(own / overlay)], cwd=mods, check=True)
        subprocess.run([sys.executable, '-B', str(own.parent / 'tools/menu_icons.py'),
                        '--candidate', str(mods / 'base/menu-icons.h')], check=True)
    core = mods / config['core']
    for item in (APP / config['include']).iterdir():
        shutil.copytree(item, core / item.name)
    add = parts(config, add, dev, leave)
    if dt2_effects:
        preview = usb_machines(config, dev)
        if preview:
            add['sources'].append('../base/machine-packages.c')
            add['cflags'].append('-DMODWERK_MACHINE_PACKAGES')
            if preview == 2:
                add['cflags'].append('-DMODWERK_DT2_SHARED_MACHINE_SLOTS')
            if preview == 2 and dev:
                add['sources'].remove('../base/machines-fixture.c')
                add['contribute'] = [row for row in add['contribute']
                                     if not any(r[2] == 'sym:dt2_test_machine' for r in row.get('relocs', []))]
            add['subscribe'].append(dict(event='ev_frame_params', fn='dt2_player_frame', order=50))
        # Only the slot metadata goes in the base. Engines are installed over USB.
        records = subprocess.check_output(['node', str(APP / 'scripts/digitakt-ii-fx-packages.mjs'), 'records',
                                           str(mods / 'base/fx-fixture.c'), *dev_fx_slots(dev)], cwd=APP)
        if dev_fx_slots(dev):
            add['cflags'].append('-DMODWERK_FX_SLOT15')
        add['contribute'] = [row for row in add['contribute'] if row['to'] != 'core_fx'] + json.loads(records)
    add.pop('effects', None)   # the sound chip's effects: built after the SDK's package (with_effects), not a mod.json key
    for folder, files in add.pop('shared', {}).items():
        # Modwerk's machine-neutral sources (the runtime loader, the upload controller) beside the machine's own, so
        # their headers resolve as in their home folder; never a file of another machine's base.
        if not all(f.startswith('sdk/runtime/') for f in files) or not (mods / folder).is_dir():
            raise ValueError('base.json shared: %s takes files of sdk/runtime/ into a staged folder.' % folder)
        for f in files:
            shutil.copyfile(APP / f, mods / folder / Path(f).name)
    # The base's own sites by address, stock or not at hand: the recipe's (or the imported core's) and add's. The glue
    # beside runtime.c reads them as held-sites.h, so a runtime module never patches over the base (#1934's review).
    glue = next((s for s in add.get('sources', []) if Path(s).name == 'runtime.c'), None)
    if glue:
        core_sites = config.get('recipe', {}).get('sites') or json.loads((core / 'mod.json').read_text()).get('sites', [])
        (core / glue).parent.joinpath('held-sites.h').write_text(held_header(held_ranges(list(core_sites) + add.get('sites', []))))
    if sites is None:
        add.pop('sites', None)
    recipe = dict(config.get('recipe', {}))
    if recipe_sites is None:
        recipe.pop('sites', None)
    version = config.get('version')
    if add or recipe or version:
        path = core / 'mod.json'
        mod = retarget(json.loads(path.read_text()), recipe, recipe_sites or [])
        if version:
            mod['version'] = version
        path.write_text(json.dumps(merge(mod, add, sites or []), indent=1) + '\n')
    return core


def keeps(built, reference, keys):
    """The reference fields the built package does not keep: a list must still hold every item of the release it
    started from, a mapping every name with its value (the build record's sources among them), anything else must
    be equal. Modwerk's additions come on top."""
    missing = []
    for key in keys:
        have, want = built.get(key), reference.get(key)
        if isinstance(want, list):
            held = {json.dumps(item, sort_keys=True) for item in have or []}
            ok = all(json.dumps(item, sort_keys=True) in held for item in want)
        elif isinstance(want, dict):
            ok = isinstance(have, dict) and all(
                keeps(have, want, [name]) == [] if isinstance(value, (dict, list)) else have.get(name) == value
                for name, value in want.items())
        else:
            ok = have == want
        if not ok:
            missing.append(key)
    return missing


def sizes(package):
    return {name: section.get('len', section.get('size', 0)) for name, section in package['sections'].items()}


def with_effects(data, roots, dev=False, machines=0):
    """The dispatcher and fixed slot contract only. Each module builds its own sound code separately."""
    if roots != ['sdk/effects']:
        raise ValueError('base.json effects: only sdk/effects is supported, not %s.' % roots)
    with tempfile.TemporaryDirectory(prefix='modwerk-effects-') as work:
        out = Path(work) / 'inserts.json'
        built = subprocess.run(['node', str(APP / 'scripts/digitakt-ii-fx-packages.mjs'), 'base', str(out), *dev_fx_slots(dev)], cwd=APP,
                               capture_output=True, text=True)
        if built.returncode:
            raise ValueError('The effects did not build: ' + (built.stderr or built.stdout).strip())
        sys.stderr.write(built.stderr)
        part = json.loads(out.read_text())
    package = json.loads(data)
    package.setdefault('build', {})['dt2_inserts'] = part
    if machines:
        package['build']['dt2_machine_preview'] = machines
    return (json.dumps(package, indent=1) + '\n').encode()


def build(machine, stock, out, dev=False):
    config = json.loads((APP / 'sdk/machines' / machine / 'elekloader/base.json').read_text())
    if dev and 'dev' not in config:
        raise ValueError('base.json of %s has no dev: this machine has no development base yet.' % machine)
    if sha(stock.read_bytes()) != stock_sha(machine, config['os']):
        raise ValueError('%s is not the original OS %s file machine.json names.' % (stock, config['os']))
    builder = firmware_builder.__version__
    check_toolchain(config['toolchain'])
    reference = config['reference']
    reference_bytes = (APP / reference['file']).read_bytes()
    if sha(reference_bytes) != reference['sha256']:
        raise ValueError('%s does not match base.json.' % reference['file'])
    device = config.get('recipe', {}).get('device')
    if device and not any(d.key == device for d in devices.devices()):
        if not carry_device(devices, device):
            raise ValueError('The builder has no %s device yet, so this base cannot be built with it.' % device)
    built = []
    if out:
        out.mkdir(parents=True)
    for name, add, leave in variants(config):
        with tempfile.TemporaryDirectory(prefix='modwerk-base-') as work:
            root = Path(work)
            core = stage(machine, config, root, stock_sites(parts(config, add, dev, leave).get('sites', []), stock), add,
                         stock_sites(config['recipe']['sites'], stock) if 'sites' in config.get('recipe', {}) else None,
                         dev, leave)
            try:
                sdk.build(str(core), str(stock), str(root / 'out'), cross=config['toolchain']['cross'])
            except sdk.BuildError as error:
                raise ValueError('The SDK did not build the base (%s): %s' % (name, error))
            objects = sorted((root / 'out').rglob('*.c.o'))
            try:
                m68k_codegen.check(objects, config['toolchain']['cross'] + 'objdump')
            except ValueError as error:
                raise ValueError('The base (%s): %s' % (name, error))
            packages = sorted((root / 'out').glob('*.elemod'))
            if len(packages) != 1:
                raise ValueError('The SDK wrote %d packages, not one.' % len(packages))
            data = packages[0].read_bytes()
            effects = parts(config, add, dev, leave).get('effects')
            if effects:
                data = with_effects(data, effects, dev, usb_machines(config, dev))
        package = json.loads(data)
        missing = keeps(package, json.loads(reference_bytes), reference['keeps'])
        if missing:
            raise ValueError('The base (%s) no longer keeps all of %s in %s, as base.json says it must.'
                             % (name, reference['file'], ', '.join(missing)))
        if out:
            # the name the site's catalog serves it under: one file per variant, told apart by its identity
            (out / ('modwerk-base-%s%s-%s.elemod' % (machine, '-dev' if dev else '', sha(data)[:8]))).write_bytes(data)
        built.append((name, sha(data), packages[0].name, package))
    _, identity, file, package = built[0]
    binding = {
        'schema': 1,
        'identity': identity,
        'package': file,
        'sections': sizes(package),
        'sites': len(package['sites']),
        'built': {'builder': builder, 'toolchain': config['toolchain'], 'stock': stock_sha(machine, config['os'])},
    }
    if 'variants' in config:
        binding['variants'] = {name: identity for name, identity, _, _ in built}
    return binding, sizes(json.loads(reference_bytes)), [(name, identity, sizes(package), len(package['sites']))
                                                          for name, identity, _, package in built]


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('machine', help='the machine id, as in sdk/machines/')
    parser.add_argument('--stock', type=Path, required=True, help='your original stock OS file')
    parser.add_argument('--out', type=Path, help='a new folder outside Git to keep each built .elemod in')
    parser.add_argument('--write', action='store_true', help='record the built identity in base-binding.json')
    parser.add_argument('--dev', action='store_true', help="build development bases (base.json's dev on top): never "
                        'recorded or released')
    args = parser.parse_args()
    if args.dev and args.write:
        parser.error('--dev builds development bases, which are never recorded: leave out --write.')
    binding_path = APP / 'sdk/machines' / args.machine / 'base-binding.json'
    if args.out and (args.out.exists() or inside_git(args.out)):
        parser.error('--out must be a new folder outside every Git work tree: %s' % args.out)
    try:
        binding, reference, layouts = build(args.machine, args.stock.expanduser().resolve(),
                                           args.out.expanduser().resolve() if args.out else None, args.dev)
    except (ValueError, OSError, KeyError) as error:
        parser.error(str(error))
    for name, identity, sections, sites in layouts:
        print('%s base %s (%s%s): %s' % (args.machine, binding['package'], name, ', dev' if args.dev else '', identity))
        print('  sections %s, %d sites (the release it started from: %s)' % (sections, sites, reference))
    if args.dev:
        print('Development bases: for test images only, never released; not checked against %s.'
              % binding_path.relative_to(APP))
        return
    if args.write:
        binding_path.write_text(json.dumps(binding, indent=2) + '\n')
        print('Recorded in ' + str(binding_path.relative_to(APP)))
        return
    recorded = json.loads(binding_path.read_text()) if binding_path.exists() else {}
    if recorded.get('identity') != binding['identity'] or recorded.get('variants') != binding.get('variants'):
        sys.exit('This build differs from %s (%s). Rebuild with the reviewed toolchain, or record a deliberate '
                 'change with --write.' % (binding_path.relative_to(APP), recorded.get('identity', 'none')))
    print('Matches ' + str(binding_path.relative_to(APP)))


if __name__ == '__main__':
    main()
