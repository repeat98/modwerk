"""List the new engine's DSP instruction forms that neither the original OS nor Analog BD 0.1.7 runs on the chip.

  python3 forms.py OCTATRACK_OS1.40C.bin     # your own OS file; nothing from it is saved or printed

The arithmetic and parallel-move halves of an instruction are compared apart: the chip decodes them as separate fields.
"""
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from bench import SDK, current, gate
from engine import rewrite

sys.path[:0] = [str(SDK), str(SDK / 'octabam/tools/build')]
import ab_records as records
from firmware_builder import formats


def form(text):
    for pattern, name in ((r'#([<>]?)-?\$?[0-9a-f]+', r'#\1I'), (r'\b(func|int|lab|loc)_\w+', 'L'),
                          (r'[xyp]:[<>]?\$[0-9a-f]+', 'M:A'), (r'\$[0-9a-f]+', 'D'), (r'\(r[0-7][+-]D\)', '(rN+d)'),
                          (r'\b([rnm])[0-7]\b', r'\1N'), (r'\b(dor?)\s+(#I|#[<>]I|[xyab][01]?|nN|rN|M:A),\s*\S+', r'\1 \2,L'),
                          (r'\b([bj])(sr|ra|cc|cs|eq|ne|lt|ge|gt|le|mi|pl|mp)\s+[^(\s]\S*', r'\1\2 L'), (r'\s+', ' '),
                          (r'^(t(?:ge|lt|gt|le|eq|ne|cc|cs|pl|mi)) [abxy][01]?,[ab]$', r'\1 R,acc'),
                          (r'^[abxy][01]?,[abxy][01]?$', 'R,R')):
        text = re.sub(pattern, name, text)
    return text.strip()


def forms(blob, org):
    listing = subprocess.run([str(gate.tool('dsp_disasm')), '-in', str(blob), '-pc', f'{org:x}', '-le'],
                             capture_output=True, text=True, check=True).stdout
    found = {}
    for line in listing.splitlines():
        code = re.match(r'[0-9a-f]{6}:\s+(.*?)\s*;', line)
        if not code or ' dc ' in line:
            continue
        name, *rest = code[1].split(None, 1)
        moves = re.split(r'\s{2,}', rest[0]) if rest else []
        head = [] if name == 'move' else [form(' '.join([name, *moves[:1]]))]
        for part in head + ['move ' + form(m) for m in moves[len(head):]]:
            found.setdefault(part, code[1])
    return found


def main():
    parsed, device, _ = formats.load(sys.argv[1])
    image, known = bytes(formats.main_image(parsed, device)), {}
    with tempfile.TemporaryDirectory() as work:
        blob = Path(work) / 'part.bin'
        for payload in (records.PAYLOAD_A, records.PAYLOAD_B):
            for space, address, count, offset in records.records(image, *payload)[0]:
                if space == 0:
                    blob.write_bytes(image[offset:offset + 3 * count])
                    known.update(forms(blob, address))
        stock = len(known)
        old = gate.assemble(current()[0], work, name='old')
        known.update(forms(old.blob, old.org))
        new = gate.assemble(rewrite()[0], work, name='new')
        found = forms(new.blob, new.org)
    missing = {f: line for f, line in found.items() if f not in known}
    print(f'{stock} forms in the original OS, {len(known)} with 0.1.7, {len(found)} here, {len(missing)} new')
    for f, line in missing.items():
        print(f'  {f:40} e.g. {line}')
    return bool(missing)


if __name__ == '__main__':
    sys.exit(main())
