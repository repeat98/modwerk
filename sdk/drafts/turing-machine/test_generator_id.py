"""Check saved MIDI-generator IDs, not registry ordering or page masks."""
import ast
import json
from pathlib import Path
import re
import struct
import unittest

ROOT = next(p for p in Path(__file__).resolve().parents if (p/'sdk/catalog.json').is_file())
# Historical VECTOR 0.3.0 (e531e71d8): record id='V', pages=1. MOTIF, its standalone MIDI half, keeps it.
# Reserve the old private Turing signature too; never auto-adopt it.
RESERVED = {86: 'motif', 1: 'retired-private-turing'}

def source_id(folder, symbol):
    sources = '\n'.join(p.read_text() for p in folder.rglob('*.c'))
    found = re.search(r'\bstruct\s+modwerk_midi_generator\s+' + re.escape(symbol) +
                      r'\s*=\s*\{\s*[^,]+,\s*"[^"]+",\s*([^,]+),', sources)
    if not found:
        raise AssertionError(f'{folder}: declare a readable generator ID for {symbol}')
    value = found.group(1).strip()
    define = re.search(r'^\s*#define\s+'+re.escape(value)+r'\s+([^\s/]+)', sources, re.M)
    if define:
        value = define.group(1)
    if value.startswith("'"):
        return ord(ast.literal_eval(value))
    return int(value.rstrip('uUlL'), 0)

def package_id(data):
    abi = struct.unpack_from('>H', data, 4)[0]
    hooks = struct.unpack_from('>I', data, 20)[0]
    if abi < 8 or hooks <= 31:
        return None
    header = 80 if abi >= 9 else 76
    word = struct.unpack_from('>I',data,header+4*31)[0]
    if word == 0xffffffff:
        return None
    image = header + 4*hooks
    record = image+(word & 0xffffff)
    version, _, generator, _ = struct.unpack_from('>4I',data,record)
    assert version == 2 and 1 <= generator <= 255, 'unexpected generator record'
    return generator

class GeneratorIds(unittest.TestCase):
    def test_unique_generator_ids(self):
        owners = dict(RESERVED)
        def claim(ident, owner):
            self.assertTrue(1 <= ident <= 255)
            self.assertIn(owners.get(ident,owner),(owner,),f'ID {ident}: {owners.get(ident)} and {owner}')
            owners[ident] = owner
        for module_root in ('sdk/octatrack/modules','sdk/drafts'):
            for runtime in (ROOT/module_root).glob('*/runtime.json'):
                for row in json.loads(runtime.read_text()).get('contribute',[]):
                    if row['to']=='ot_midi_generators':
                        claim(source_id(runtime.parent,row['data']),runtime.parent.name)
        for row in json.loads((ROOT/'src/engine/assets/octatrack-module-packages.json').read_text())['packages']:
            ident = package_id((ROOT/'public'/row['path']).read_bytes())
            if ident is not None:
                claim(ident,row['id'])
        self.assertEqual(owners[42],'turing-machine')

if __name__ == '__main__':
    unittest.main()
