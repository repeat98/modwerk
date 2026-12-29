#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a Digitakt II runtime package (.mwrm) from a module folder's own source, unchanged, for the development
base's loader over USB (dt2_link.py install, the MCP's device_install):

    python3 -B sdk/machines/digitakt-ii/tools/build_package.py sdk/digitakt-ii/modules/track-names -o track-names.mwrm

The module's build.json is read as the flashed build reads it: its sources, its cflags and defsyms, and the OS
release's (--os, 1.17 by default). The base passes ev_draw (bmp, ctrl), ev_key and ev_enc (brain, event) their
stock arguments (runtime.c). For ev_tick the loader passes only its API, so the adapter gets the view controller
from the OS; the private machine preview's dispatcher passes the controller itself. The base's tables
(sdk/machines/digitakt-ii/events.json) take a module's
function or record as the flashed build does: ev_settings, ev_seq_note, ev_seq_audio_phrase and ev_led_frame, and a contribution
to core_project_archive or core_kitdata. What the module reaches in the base comes with the package (SUPPORT): its own
copy of the project generation, which the base keeps current; core_kit_on; memset; core_additem through the base's
raised entry; and stock's functions by the base's and its core's bindings (modwerk/fw-bindings.s, core-dt2/fw.s). A module that patches stock sites, claims
regions or reaches other collections is refused. The private --machine-preview route carries one SAMPLE machine
record and its player together for the development base only (see the machine README). The package carries no stock byte
(defsyms are addresses), and its id is the module's folder name's (build.py).
"""
import argparse
import hashlib
import subprocess
import importlib.util
import json
import re
import struct
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
_spec = importlib.util.spec_from_file_location('runtime_loader_build', ROOT / 'sdk/runtime/loader/build.py')
build = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(build)

# event: (the loader's handler, the adapter around the module's function FN)
ADAPTERS = {
    'ev_tick': ('module_tick', '''#include "mk2/core.h"
extern void FN(void *);
void module_tick(void *api)
{
    (void)api;
    /* OS 1.17: the same view controller as ev_draw and brain + 0x40 in ev_key. */
    const uintptr_t brain = fw_brain();
    if (brain) FN((void *)(brain + 0x40u));
}
'''),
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
TABLES = ('ev_settings', 'ev_seq_note', 'ev_seq_audio_phrase', 'ev_led_frame')  # the base calls these with the linked handlers' arguments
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


def machine_image(folder, document, release):
    """Compile the fixed player independently of the ColdFire controller. Preview builds only."""
    manifest = json.loads((folder / 'modwerk.module.json').read_text())
    if (release != '1.17' or manifest.get('machine') != 'digitakt-ii' or manifest.get('category') != 'machines'
            or manifest.get('id') != folder.name or not re.fullmatch('[a-z][a-z0-9-]{0,14}', folder.name)):
        raise ValueError('Expected an independent Digitakt II machine for OS 1.17.')
    part = document.get('sharc') or {}
    players = part.get('players', [])
    if len(players) != 1 or len(document.get('contribute', [])) != 1:
        raise ValueError('A USB machine needs one player and one machine record.')
    player = players[0]
    number = player['type']
    names = {7: 'granello', 8: 'analog-drums', 9: 'elastic', 10: 'oneshot-xfade'}
    if (type(number) is not int or names.get(number) != folder.name
            or [c for c in document.get('claims', []) if c.startswith('machine:')] != ['machine:%d' % number]
            or document.get('derive') or document['contribute'][0]['to'] != 'core_machines'):
        raise ValueError('Player, machine type and claim must match.')
    source = (folder / part['source']).resolve()
    if not source.is_relative_to((folder / 'src').resolve()) or source.suffix != '.sharc':
        raise ValueError('Expected a local SHARC source in src/.')
    result = subprocess.run(['node', str(ROOT / 'scripts/digitakt-ii-machine-image.mjs'), str(source),
                             str(number), player['entry']], capture_output=True)
    if result.returncode:
        raise ValueError('Machine player build failed: ' + result.stderr.decode()[:600])
    return number, result.stdout


def machine_labels(image, record, number, offsets):
    """Snapshot the linked machine descriptor as bounded strings. No controller pointer crosses into the UI."""
    def pointer(at):
        if not 0 <= at <= len(image) - 4 or at & 1:
            raise ValueError('Invalid machine descriptor pointer.')
        value, = struct.unpack_from('>I', image, at)
        if at not in offsets:
            if value:
                raise ValueError('External machine descriptor pointer.')
            return None
        if not 0 < value < len(image):
            raise ValueError('Machine descriptor outside controller.')
        return value

    def label(at, size):
        first = pointer(at)
        if first is None:
            return bytes(size)
        end = image.find(b'\0', first, first + size)
        if end <= first or not all(32 <= c < 127 for c in image[first:end]):
            raise ValueError('Empty, overlong or non-ASCII machine label.')
        return image[first:end].ljust(size, b'\0')

    if (record + 80 > len(image) or record & 1
            or struct.unpack_from('>II', image, record) != (number, 0)):
        raise ValueError('USB machine record must match its type and stand for SAMPLE.')
    names = [label(record + 8 + 4*i, size) for i, size in enumerate((16, 5, 16))]
    if not names[0][0] or not names[1][0]:
        raise ValueError('Missing machine name.')
    for i in range(5):
        row = record + 20 + i*12
        name, short, values = label(row, 16), label(row + 4, 5), pointer(row + 8)
        if not name[0] and (short[0] or values is not None):
            raise ValueError('A named control needs a knob name.')
        names.extend((name, short))
        for _ in range(128):
            value = label(values, 6) if values is not None else bytes(6)
            names.append(value)
            values = values + 4 if value[0] else None
        if values is not None and pointer(values) is not None:
            raise ValueError('A machine knob has more than 128 values.')
    return b''.join(names)


def machine_package(units, cross, work, number, player, name):
    """Build the core-hook image and its machine record as an ABI 9 package."""
    spec = importlib.util.spec_from_file_location('runtime_c_codegen', ROOT / 'sdk/runtime/m68k_codegen.py')
    codegen = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(codegen)
    objects = [work / f'machine-{i}.o' for i in range(len(units))]
    for source, obj in zip(units, objects):
        subprocess.run([cross + 'gcc', *build.CFLAGS, *codegen.FLAGS, '-c', str(source), '-o', str(obj)], check=True)
    codegen.check_mcf54455(objects, cross + 'objdump')
    image, symbols, bss, offsets = build.link_units(objects, cross, 0, work)
    hooks = [symbols.get(name, build.NONE) for name in build.HANDLERS]
    length = len(image)
    if length < 16:
        raise ValueError('Unexpected machine controller layout.')
    # Only the assembly descriptor has this tag followed by a relocated record.
    markers = [o - 4 for o in offsets if o >= 4 and image[o-4:o] == b'DMC2']
    if len(markers) != 1 or markers[0] % 4:
        raise ValueError('Missing or ambiguous USB machine descriptor.')
    marker, = markers
    magic, record, frame, mirror = struct.unpack_from('>4I', image, marker)
    if (mirror or (marker + 8 in offsets) != bool(frame)
            or (frame and (frame & 1 or frame >= length))):
        raise ValueError('Missing machine controller header or frame adapter.')
    labels = machine_labels(image, record, number, offsets)
    # Preserve the linked addresses, including the zero-initialized controller
    # state. The footer has offsets, never live pointers.
    offsets = sorted(o for o in offsets if o not in (marker + 4, marker + 8))
    payload = (image + bytes(bss) + labels + b'\0\0' + player
               + struct.pack('>6I', magic, number, length, bss, frame, marker + 12))
    if len(payload) > 131072 or len(offsets) > 2048:
        raise ValueError('Machine exceeds the runtime image or relocation bounds.')
    head = (b'MWRM' + struct.pack('>HH6I', 9, 0, len(payload), 0, len(offsets), len(hooks), 0, build.module_id(name))
            + bytes(18) + name.encode('ascii').ljust(16, b'\0') + struct.pack('>HIIHH', 1, 0, 0, 0x4000, 0))
    return head + struct.pack('>%dI' % len(hooks), *hooks) + payload + struct.pack('>%dI' % len(offsets), *offsets)


def recipe(folder, release, machine=False):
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
    if doc.get('sharc') and not machine:
        raise ValueError('A machine player needs the private --machine-preview builder and a compatible base.')
    subscribe = doc.get('subscribe', [])
    names = [s['event'] for s in subscribe]
    other = sorted(set(names) - set(ADAPTERS) - ({'ev_frame_params'} if machine else set(TABLES)))
    if other or len(names) != len(set(names)):
        raise ValueError('%s subscribes to %s: a package takes one function each of %s.' % (
            folder.name, ', '.join(other) or 'an event twice', ', '.join(list(ADAPTERS) + list(TABLES))))
    for c in doc.get('contribute', []):
        relocs = c.get('relocs', [])
        if (c.get('to') not in (('core_machines',) if machine else RECORDS) or c.get('data') != '00000000' or len(relocs) != 1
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


def effect_package(folder, release, engine_only=False):
    """Compile exactly one fixed-slot sound package from its canonical SDK source."""
    manifest = folder / 'modwerk.module.json'
    if not manifest.is_file():
        return None
    doc = json.loads(manifest.read_text())
    platform = doc.get('platform', {})
    if doc.get('category') != 'effects':
        return None
    spec = json.loads((folder / 'build.json').read_text())
    expected = dict(schemaVersion=1, sources=['src/controls.c'], cflags=['-Wextra', '-Werror'],
                    defsym={}, weak=[], subscribe=[], contribute=[], collections={}, copied=[],
                    regions=[], claims=[], requires=[], derive=None,
                    releases={'1.17': dict(defsym={}, cflags=[], sites=[])})
    if spec != expected:
        raise ValueError('Effects export only their base control record and install no controller hooks.')
    name = folder.name
    if (folder.resolve() != ROOT / 'sdk/digitakt-ii/modules' / name or
            not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*', name) or
            doc.get('machine') != 'digitakt-ii' or doc.get('id') != name):
        raise ValueError('Wrong Digitakt II effect folder or identity.')
    compat = doc.get('compatibility', {})
    if (release != '1.17' or compat.get('releases') != [release] or compat.get('requires') != [] or
            platform != {'kind': 'elemod', 'core': '1.1', 'build': 'build.json', 'events': [], 'claims': []}):
        raise ValueError('Expected an independent sound package for OS 1.17 with no controller hooks.')
    version = doc.get('version')
    if not isinstance(version, str) or not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+(?:-experimental)?', version):
        raise ValueError('Expected a Digitakt II effect version.')
    program = ROOT / 'scripts/digitakt-ii-fx-packages.mjs'
    controls = subprocess.check_output(['node', str(program), 'controls', name], cwd=ROOT)
    if (folder / 'src/controls.c').read_bytes() != controls:
        raise ValueError('Stale effect source or controls. Regenerate src/controls.c for ' + name)
    with tempfile.TemporaryDirectory() as output:
        if engine_only:
            path = Path(output) / 'engine.mwre'
            subprocess.run(['node', str(program), 'engine', name, str(path)], cwd=ROOT, check=True)
            data = path.read_bytes()
            if data[:4] != b'MWRE' or data[80:88] != b'DFX1MVRB':
                raise ValueError('Not a Midiverb engine export.')
            return data
        run = subprocess.run(['node', str(program), 'package', name, output],
                             cwd=ROOT, capture_output=True, text=True)
        if run.returncode:
            raise ValueError('Cannot build %s from its own effect source. %s' % (name, run.stderr.strip()))
        rows = json.loads(run.stdout)
        path = 'digitakt-ii-modules/%s/%s.mwrm' % (name, version)
        if len(rows) != 1 or rows[0]['id'] != name or rows[0]['version'] != version or rows[0]['path'] != path:
            raise ValueError('The effect and module IDs and versions must match.')
        data = (Path(output) / path).read_bytes()
    if (data[:8] != b'MWRM\0\x09\0\0' or int.from_bytes(data[76:78], 'big') != 0x8000 or
            data[78:84] != b'\0\0DFX1' or not 1 <= int.from_bytes(data[88:92], 'big') <= 15 or
            (int.from_bytes(data[88:92], 'big') == 15) != (name == 'verberation' and data[84:88] == b'VRBN') or
            len(data) < 128 or len(data) % 32 or
            data[28:32] != hashlib.sha256(name.encode()).digest()[:4] or
            int.from_bytes(data[8:12], 'big') != len(data) - 80 or
            int.from_bytes(data[92:96], 'big') != len(data) - 96 or
            len(data) != rows[0]['bytes'] or hashlib.sha256(data).hexdigest() != rows[0]['sha256']):
        raise ValueError('Built effect identity, length or signature mismatch.')
    return data


def core_adapters(core, machine):
    """Only DMC2 machine ticks receive a view controller from the base."""
    templates = {event: text for event, (_, text) in ADAPTERS.items()}
    if machine:
        # The loader header declares this symbol with the API pointer type.
        # DMC2's dispatcher supplies the view controller as its opaque argument.
        templates['ev_tick'] = ('struct modwerk_runtime_api;\nextern void FN(void *);\n'
                                'void module_tick(struct modwerk_runtime_api *ctrl) { FN((void *)ctrl); }\n')
    return ''.join(templates[s['event']].replace('FN', s['fn']) for s in core)


def build_package(folder, release, cross='m68k-elf-', machine=False):
    effect = None if machine else effect_package(folder, release)
    if effect is not None:
        return effect
    sources, defines, symbols, subscribe = recipe(folder, release, machine)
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
        adapter.write_text(core_adapters(core, machine))
        units.append(adapter)
        raises = ()
        if machine:
            number, player = machine_image(folder, json.loads((folder / 'build.json').read_text()), release)
            handlers = {s['event']: s['fn'] for s in tables}
            if not all(re.fullmatch(r'[A-Za-z_]\w*', symbol) for symbol in handlers.values()):
                raise ValueError('Invalid machine handler symbol.')
            prefix = tmp / 'machine.s'
            prefix.write_text('.data\n.balign 4\n.long 0x444d4332, %s, %s\n'
                              '.global core_machine_sample_views\ncore_machine_sample_views: .long 0\n'
                              % (handlers['core_machines'], handlers.get('ev_frame_params', '0')))
            units.insert(0, prefix)
            with adapter.open('a') as f:
                f.write("""
void *memcpy(void *to, const void *from, unsigned long n) {
    unsigned char *dst = to;
    const unsigned char *src = from;
    while (n--) *dst++ = *src++;
    return to;
}
""")
        if tables:
            text = ''.join(source.read_text() for source in sources if source.suffix == '.c')
            support = tmp / 'support.c'
            support.write_text('#define PATTERN_OBJ %s\n' % stock['PATTERN_OBJ'] + SUPPORT)
            units.append(support)
            raises = () if machine else ('mw_additem',)
            if GENERATION.search(text):
                tables.append({'event': 'core_generation_mirror', 'fn': 'core_project_generation', 'order': 0})
        # A core-only tick subscriber also needs the OS binding for fw_brain.
        if tables or any(s['event'] == 'ev_tick' for s in core):
            for i, name in enumerate(('modwerk/fw-bindings.s', 'core-dt2/fw.s')):  # each defines its FW macro
                bindings = tmp / ('fw%d.s' % i)
                bindings.write_text(''.join('\t.set %s, %s\n' % kv for kv in stock.items())
                                    + '\t.include "%s"\n' % (DT2 / 'elekloader' / name))
                units.append(bindings)
        site_events, cflags = build.site_events, list(build.CFLAGS)
        build.site_events = events.load
        build.CFLAGS[:] = cflags + ['-I', str(DT2 / 'include')]
        try:
            if machine:
                return machine_package(units, cross, tmp, number, player, folder.name)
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
    parser.add_argument('--machine-preview', action='store_true',
                        help='Private ABI 9 SAMPLE machine package. Never for a released base.')
    args = parser.parse_args()
    if args.machine_preview and args.output.suffix != '.mwrm':
        parser.error('Choose a private .mwrm file.')
    try:
        if args.output.suffix == '.mwre':
            if args.module.name != 'midiverb':
                raise ValueError('Only Midiverb distributes a separate engine export.')
            data = effect_package(args.module, args.os, engine_only=True)
            if data is None:
                raise ValueError('Expected a Digitakt II sound module.')
        else:
            data = build_package(args.module, args.os, args.cross, args.machine_preview)
    except ValueError as error:
        sys.exit(str(error))
    args.output.write_bytes(data)
    print('%s: %s for OS %s, %d bytes' % (args.output, args.module.name, args.os, len(data)))


if __name__ == '__main__':
    main()
