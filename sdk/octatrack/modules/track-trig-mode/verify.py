"""TRACK TRIG MODE gate (no firmware): the take-hook frame the claims read, and trigmode.s assembles.

The claims of ev_project_load read the parser's apply flag through the base dispatcher's frame (TAKE_FRAME in
trigmode.s): 28 bytes of saved registers and the claim's return address. A base whose dispatcher changes that frame
fails here before a package reads the wrong word. Behaviour in ot_emu and on a unit is in TESTING.md.
"""
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / 'package.json').is_file())
SOURCE = (HERE / 'trigmode.s').read_text()
EVENTS = (ROOT / 'sdk/machines/octatrack/elekloader/runtime_events.s').read_text()

frame = int(re.search(r'\.set\s+TAKE_FRAME,\s*(\d+)', SOURCE).group(1))
for site in ('400866cc', '400867a2', '400888aa'):
    block = EVENTS.split('modwerk_site_%s:' % site, 1)[1].split('.L%s_entry:' % site, 1)[0]
    saved = int(re.search(r'lea\s+-(\d+)\(%sp\),%sp', block).group(1))
    if 'move.l  %d0,-(%sp)' in block or 'pea' in block or saved + 4 != frame:
        sys.exit('[FAIL] 0x%s: the dispatcher frame is not %d bytes: fix TAKE_FRAME in trigmode.s' % (site, frame))
print('[ok] take-hook frame %d bytes at 0x400866cc, 0x400867a2, 0x400888aa' % frame)

if not re.search(r'\.ascii\s+"#TRIG_MODES=00000000\\r\\n"', SOURCE):
    sys.exit('[FAIL] tm_text is not "#TRIG_MODES=" with eight digits: tm_ln_claims compares 12 characters')

assembler = shutil.which('m68k-elf-as')
if assembler:
    with tempfile.TemporaryDirectory() as scratch:
        subprocess.run([assembler, '-mcpu=5475', '-o', str(pathlib.Path(scratch) / 'trigmode.o'), str(HERE / 'trigmode.s')],
                       check=True)
    print('[ok] trigmode.s assembles')
else:
    print('[skip] m68k-elf-as not on PATH: trigmode.s not assembled')
print('[ok] track-trig-mode')
