#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a Digitakt II runtime package (.mwrm) from a module folder's own source, unchanged, for the development
base's loader over USB (dt2_link.py try, the MCP's device_trial):

    python3 -B sdk/machines/digitakt-ii/tools/build_package.py sdk/digitakt-ii/modules/track-names -o track-names.mwrm

The module's build.json is read as the flashed build reads it: its sources, its cflags and defsyms, and the OS
release's (--os, 1.17 by default). Each subscription becomes the loader's handler through a one-line adapter, since
the base passes a handler stock's own arguments after its own (runtime.c): ev_draw (bmp, ctrl), ev_key and ev_enc
(brain, event), ev_tick (ctrl, given 0). The base's tables (sdk/machines/digitakt-ii/events.json) take a module's
function or record as the flashed build does: ev_settings, ev_seq_note and ev_seq_audio_phrase, and a contribution
to core_project_archive or core_kitdata. What the module reaches in the base comes with the package (SUPPORT): its own
copy of the project generation, which the base keeps current; core_kit_on; memset; core_additem through the base's
raised entry; and stock's functions by the base's and its core's bindings (modwerk/fw-bindings.s, core-dt2/fw.s). A module that patches stock sites, claims
regions or reaches other collections is refused: it needs the flashed base for now. The package carries no stock byte
(defsyms are addresses), and its id is the module's folder name's (build.py).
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
DT2 = ROOT / 'sdk/machines/digitakt-ii'
_spec = importlib.util.spec_from_file_location('dt2_events', DT2 / 'events.py')
events = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(events)
TABLES = ('ev_settings', 'ev_seq_note', 'ev_seq_audio_phrase')  # the base calls these with the linked handlers' arguments
RECORDS = ('core_project_archive', 'core_kitdata')               # a contribution: the record's address
DEFINE = re.compile(r'-D([A-Za-z_]\w*)(?:=(.*))?$')
GENERATION = re.compile(r'\bcore_project(?:_kitdata)?_generation\b')
# The base symbols a package defines for itself. The generation word is the package's own, which the base writes
# (events.json core_generation_mirror); core_additem goes through the base's proxies (raise_mw_additem).
SUPPORT = '''#include <stdint.h>
volatile uint32_t core_project_generation __attribute__((section(".data"))) = 0;  /* a table record: in the image */
extern volatile uint32_t core_project_kitdata_generation __attribute__((alias("core_project_generation")));
void (*raise_mw_additem)(void *, const void *const *) __attribute__((section(".data"))) = 0;
void core_additem(void *menu, const void *const row[4]);
void core_additem(void *menu, const void *const row[4]) { if (raise_mw_additem) raise_mw_additem(menu, row); }
void *memset(void *to, int value, unsigned long size);
void *memset(void *to, int value, unsigned long size)  /* gcc's, for zeroed structs; the base's own stays the base's */
{
    for (unsigned char *p = to; size--; )
        *p++ = (unsigned char)value;
    return to;
}
int core_kit_on(void);
int core_kit_on(void)
{
    const uint8_t *const pattern = *(const uint8_t *const *)PATTERN_OBJ;
    const uint32_t kit = pattern ? *(const uint32_t *)(pattern + 0x138u) : 128u;
    return kit < 128u ? (int)kit : -1;
}
'''


def recipe(folder, release):
    """build.json's sources, C defines and assembler symbols for this release; ValueError for what a package can't
    carry."""
    doc = json.loads((folder / 'build.json').read_text())
    rel = doc.get('releases', {}).get(release)
    if rel is None:
        raise ValueError('%s has no build for OS %s.' % (folder.name, release))
    for key in ('collections', 'regions', 'copied', 'requires', 'weak'):
        if doc.get(key):
            raise ValueError('%s uses %s: it needs the flashed base, not a runtime package.' % (folder.name, key))
    if rel.get('sites'):
        raise ValueError('%s patches stock sites: it needs the flashed base, not a runtime package.' % folder.name)
    subscribe = doc.get('subscribe', [])
    names = [s['event'] for s in subscribe]
    other = sorted(set(names) - set(ADAPTERS) - set(TABLES))
    if other or len(names) != len(set(names)):
        raise ValueError('%s subscribes to %s: a package takes one function each of %s.' % (
            folder.name, ', '.join(other) or 'an event twice', ', '.join(list(ADAPTERS) + list(TABLES))))
    for c in doc.get('contribute', []):
        relocs = c.get('relocs', [])
        if (c.get('to') not in RECORDS or c.get('data') != '00000000' or len(relocs) != 1
                or relocs[0][:2] != [0, 'abs32'] or relocs[0][3] != 0 or not str(relocs[0][2]).startswith('sym:')):
            raise ValueError('%s contributes %r: a package contributes one record\'s address each to %s.' % (
                folder.name, c.get('to'), ', '.join(RECORDS)))
        subscribe = subscribe + [{'event': c['to'], 'fn': relocs[0][2][4:], 'order': c['order']}]
    if len([s for s in subscribe if s['event'] in RECORDS]) != len({s['event'] for s in subscribe if s['event'] in RECORDS}):
        raise ValueError('%s contributes twice to one table.' % folder.name)
    defines = []
    for flag in doc.get('cflags', []) + rel.get('cflags', []):
        if flag in ('-Wextra', '-Werror', '-Wall'):
            continue                                    # the package build's own (build.py CFLAGS)
        m = DEFINE.match(flag)
        if not m:
            raise ValueError('%s: the flag %s is not a define.' % (folder.name, flag))
        defines.append((m.group(1), m.group(2) if m.group(2) is not None else '1'))
    symbols = {**doc.get('defsym', {}), **rel.get('defsym', {})}
    return [folder / s for s in doc['sources']], defines, symbols, subscribe


def base_symbols():
    """The base's stock addresses: its core's and its own (base.json add)."""
    base = json.loads((DT2 / 'elekloader/base.json').read_text())
    core = json.loads((DT2 / 'elekloader/core-dt2/mod.json').read_text())
    return {**core.get('defsym', {}), **base['add'].get('defsym', {})}


def build_package(folder, release, cross='m68k-elf-'):
    sources, defines, symbols, subscribe = recipe(folder, release)
    tables = [s for s in subscribe if s['event'] not in ADAPTERS]
    core = [s for s in subscribe if s['event'] in ADAPTERS]
    stock = base_symbols()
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
        adapter.write_text(''.join(ADAPTERS[s['event']][1].replace('FN', s['fn']) for s in core))
        units.append(adapter)
        raises = ()
        if tables:
            text = ''.join(source.read_text() for source in sources if source.suffix == '.c')
            support = tmp / 'support.c'
            support.write_text('#define PATTERN_OBJ %s\n' % stock['PATTERN_OBJ'] + SUPPORT)
            units.append(support)
            for i, name in enumerate(('modwerk/fw-bindings.s', 'core-dt2/fw.s')):  # each defines its FW macro
                bindings = tmp / ('fw%d.s' % i)
                bindings.write_text(''.join('\t.set %s, %s\n' % kv for kv in stock.items())
                                    + '\t.include "%s"\n' % (DT2 / 'elekloader' / name))
                units.append(bindings)
            raises = ('mw_additem',)
            if GENERATION.search(text):
                tables.append({'event': 'core_generation_mirror', 'fn': 'core_project_generation', 'order': 0})
        site_events, cflags = build.site_events, list(build.CFLAGS)
        build.site_events = events.load
        build.CFLAGS[:] = cflags + ['-I', str(DT2 / 'include')]
        try:
            return build.build_c(units, cross, folder.name, raises=raises, subscriptions=[
                {'event': s['event'], 'fn': s['fn'], 'order': s['order']} for s in tables])
        finally:
            build.site_events, build.CFLAGS[:] = site_events, cflags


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
