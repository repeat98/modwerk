#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a Digitakt II runtime package (.mwrm) from a module folder's own source, unchanged, for the development
base's loader over USB (dt2_link.py try, the MCP's device_trial):

    python3 -B sdk/machines/digitakt-ii/tools/build_package.py sdk/digitakt-ii/modules/track-names -o track-names.mwrm

The module's build.json is read as the flashed build reads it: its sources, its cflags and defsyms, and the OS
release's (--os, 1.17 by default). Each subscription becomes the loader's handler through a one-line adapter, since
the base passes a handler stock's own arguments after its own (runtime.c): ev_draw (bmp, ctrl), ev_key and ev_enc
(brain, event), ev_tick (ctrl, given 0). A module that needs more than these four, or contributes to the base's
collections, patches stock sites, or claims regions, is refused: it needs the flashed base for now. The package
carries no stock byte (defsyms are addresses), and its id is the module's folder name's (build.py).
"""
import argparse
import importlib.util
import json
import re
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
_spec = importlib.util.spec_from_file_location('runtime_loader_build', ROOT / 'sdk/runtime/loader/build.py')
build = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(build)

# event: (the loader's handler, the adapter around the module's function FN)
ADAPTERS = {
    'ev_tick': ('module_tick', 'extern void FN(void *);\nvoid module_tick(void *api) { (void)api; FN(0); }\n'),
    'ev_draw': ('module_draw', 'extern void FN(void *, void *);\nvoid module_draw(void *bmp, void *ctrl) { FN(bmp, ctrl); }\n'),
    'ev_key': ('module_key', 'extern int FN(void *, void *);\n'
               'int module_key(int code, int pressed, void *brain, void *event) { (void)code; (void)pressed; return FN(brain, event); }\n'),
    'ev_enc': ('module_enc', 'extern int FN(void *, void *);\n'
               'int module_enc(int enc, int delta, void *brain, void *event) { (void)enc; (void)delta; return FN(brain, event); }\n'),
}
DEFINE = re.compile(r'-D([A-Za-z_]\w*)(?:=(.*))?$')


def recipe(folder, release):
    """build.json's sources, C defines and assembler symbols for this release; ValueError for what a package can't
    carry."""
    doc = json.loads((folder / 'build.json').read_text())
    rel = doc.get('releases', {}).get(release)
    if rel is None:
        raise ValueError('%s has no build for OS %s.' % (folder.name, release))
    for key in ('contribute', 'collections', 'regions', 'copied', 'requires', 'weak'):
        if doc.get(key):
            raise ValueError('%s uses %s: it needs the flashed base, not a runtime package.' % (folder.name, key))
    if rel.get('sites'):
        raise ValueError('%s patches stock sites: it needs the flashed base, not a runtime package.' % folder.name)
    subscribe = doc.get('subscribe', [])
    events = [s['event'] for s in subscribe]
    other = sorted(set(events) - set(ADAPTERS))
    if other or len(events) != len(set(events)):
        raise ValueError('%s subscribes to %s: a package takes one function each of %s.' % (
            folder.name, ', '.join(other) or 'an event twice', ', '.join(ADAPTERS)))
    defines = []
    for flag in doc.get('cflags', []) + rel.get('cflags', []):
        m = DEFINE.match(flag)
        if not m:
            raise ValueError('%s: the flag %s is not a define.' % (folder.name, flag))
        defines.append((m.group(1), m.group(2) if m.group(2) is not None else '1'))
    symbols = {**doc.get('defsym', {}), **rel.get('defsym', {})}
    return [folder / s for s in doc['sources']], defines, symbols, subscribe


def build_package(folder, release, cross='m68k-elf-'):
    sources, defines, symbols, subscribe = recipe(folder, release)
    with tempfile.TemporaryDirectory() as tmp:
        tmp, units = Path(tmp), []
        for i, source in enumerate(sources):
            if source.suffix == '.c':
                text = ''.join('#define %s %s\n' % d for d in defines) + '#include "%s"\n' % source.resolve()
                unit = tmp / ('%d.c' % i)
            elif source.suffix in ('.s', '.S'):
                text = ''.join('\t.set %s, %s\n' % kv for kv in symbols.items()) + '\t.include "%s"\n' % source.resolve()
                unit = tmp / ('%d.s' % i)
            else:
                raise ValueError('%s: %s is neither C nor assembler.' % (folder.name, source.name))
            unit.write_text(text)
            units.append(unit)
        adapter = tmp / 'adapter.c'
        adapter.write_text(''.join(ADAPTERS[s['event']][1].replace('FN', s['fn']) for s in subscribe))
        return build.build_c(units + [adapter], cross, folder.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('module', type=Path, help='the module folder (its build.json)')
    parser.add_argument('-o', '--output', type=Path, required=True)
    parser.add_argument('--os', default='1.17')
    parser.add_argument('--cross', default='m68k-elf-')
    args = parser.parse_args()
    try:
        data = build_package(args.module, args.os, args.cross)
    except ValueError as error:
        sys.exit(str(error))
    args.output.write_bytes(data)
    print('%s: %s for OS %s, %d bytes' % (args.output, args.module.name, args.os, len(data)))


if __name__ == '__main__':
    main()
