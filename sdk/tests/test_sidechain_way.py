# SPDX-License-Identifier: GPL-3.0-or-later
"""A saved machine's DSP voice comes before Sidechain Compressor: dsp.c with the key bus's price (resident_engines.dsp),
as built, against the measured stock effects. The board's side (Sidechain goes off, and comes back) is mode 40 of
test_resident_engines_board.py."""
import shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

SDK = Path(__file__).resolve().parents[1]
OT = SDK / 'machines/octatrack'
sys.path[:0] = [str(OT / 'elekloader'), str(OT / 'module-adapters')]
import build_core  # noqa: E402
import resident_engines  # noqa: E402

TEST = r'''
#define main other_main
#include "harness.c"
#undef main
extern const uint32_t test_stock[32];
uint8_t modwerk_sidechain_priced, modwerk_keybus_readers;
unsigned modwerk_dsp_arena_now(unsigned c) { (void)c; return 0; }
static unsigned ways, allowed = 1;
int mw_project_sidechain_way(void) { ways += allowed; return (int)allowed; }
static uint8_t A[0x9504a + 4 * 6322], B[sizeof A];
static void bank(uint8_t *k, const uint8_t *s) /* the bank with this Part, playing */
{
    memcpy(k + 0x8ed80, s, 16), memcpy(k + 0x9504a, s, 16);
    modwerk_test_bank = k;
    for (unsigned i = 0; i < 16; ++i) modwerk_test_live_fx[i] = s[i];
}
enum { COMP = 24, FUZZ = 26, KEYED = 79 };
static void sidechain(int on) /* controller_board.c's keybus_tick and keybus_release */
{
    if (!on) modwerk_sidechain_priced = 0, dl_catalog[COMP].cycles = test_stock[COMP], modwerk_dsp_keybus_charge(0);
    else if (!modwerk_sidechain_priced) {
        dl_catalog[COMP].cycles = test_stock[COMP] + KEYED;
        if (modwerk_dsp_keybus_charge(1)) modwerk_sidechain_priced = KEYED; else dl_catalog[COMP].cycles = test_stock[COMP];
    }
}
static int amiga(uint32_t voice, int pick) { return source_claim(7, 7, voice, 0, RUNTIME_HARDWARE, pick); }
int main(void)
{
    for (unsigned k = 0; k < 32; ++k) dl_catalog[k].cycles = test_stock[k];
    dl_catalog[FUZZ].cycles = 543, owner[FUZZ] = 1;
    uint8_t a[16] = {0}, b[16] = {0};
    a[4] = COMP; for (unsigned t = 4; t < 8; ++t) b[t] = COMP; for (unsigned t = 12; t < 15; ++t) b[t] = FUZZ;
    /* Bank B as loaded: four COMPRESSOR, three FUZZBOX and Amiga's voice fit; Sidechain then does not. */
    bank(B, b); CHECK(amiga(1120, 0) == RUNTIME_OK && !ways);
    sidechain(1); CHECK(!modwerk_sidechain_priced);
    /* Bank A plays with Sidechain on, then bank B: the voice was refused on every tick. It asks Sidechain to go, and has its
     * room the moment the price is gone. Its tap alone, on its way out, is waited for too. */
    modwerk_dsp_source_engine_off(7), bank(A, a), sidechain(1); CHECK(modwerk_sidechain_priced == KEYED);
    bank(B, b); uint32_t compressor = dl_catalog[COMP].cycles;
    CHECK(amiga(1120, 0) == RUNTIME_BUSY && ways == 1u && dl_catalog[COMP].cycles == compressor && !source_voice[7]);
    CHECK(amiga(1120, 1) == RUNTIME_CYCLES && ways == 1u);                     /* a pick is not the Part's: refused as before */
    CHECK(amiga(1600, 0) == RUNTIME_CYCLES && ways == 1u);                     /* nor does it go for a voice that fits neither way */
    allowed = 0; CHECK(amiga(1120, 0) == RUNTIME_CYCLES); allowed = 1;         /* ten seconds on: the box says so */
    modwerk_sidechain_priced = 0, dl_catalog[COMP].cycles = test_stock[COMP];
    while (amiga(1120, 0) == RUNTIME_OK) amiga(1120, 0), source_voice[7] = 0, dl_catalog[FUZZ].cycles += 5u; /* until the tap is what is missing */
    ways = 0; CHECK(amiga(1120, 0) == RUNTIME_BUSY && ways == 1u);
    modwerk_keybus_readers = 1; CHECK(amiga(1120, 0) == RUNTIME_CYCLES && ways == 1u); /* a reader's tap stays */
    modwerk_keybus_readers = 0, sidechain(0); CHECK(amiga(1120, 0) == RUNTIME_OK);
    return failures != 0;
}
'''


class SidechainWay(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'no host C compiler')
    def test_saved_voice_before_sidechain(self):
        loader = OT / 'elekloader'
        with tempfile.TemporaryDirectory() as temp:
            temp = Path(temp)
            (temp / 'dsp_built.c').write_text(resident_engines.dsp((loader / 'dsp.c').read_text()))
            harness = (loader / 'test_dsp.c').read_text()
            self.assertEqual(harness.count('#include "dsp.c"'), 1)
            (temp / 'harness.c').write_text(harness.replace('#include "dsp.c"', '#include "dsp_built.c"'))
            (temp / 'dsp_ledger.h').write_text('#define MW_DSP_KEYBUS_HARDWARE 43u\n#define MW_DSP_KEYBUS_EXECUTED 25u\n')
            (temp / 'costs.c').write_text('#include <stdint.h>\n' + build_core.dsp_costs_c() + 'const uint32_t test_stock[32]={%s};\n' %
                                          ','.join(str(build_core.STOCK_CYCLES.get(f, 0)) for f in range(32)))
            (temp / 'test.c').write_text(TEST)
            room = ['-DMODWERK_DSP_%s%d=%d' % (key, n, value) for key, percent in (('ALLOWANCE', 90), ('LOADED', build_core.DSP_LOADED_CEILING))
                    for n, value in enumerate(build_core.dsp_allowance(percent))]
            subprocess.run(['cc', '-std=c99', '-w', '-DMODWERK_HOST', '-DMODWERK_DSP_RESERVE=%d' % build_core.DSP_RESERVE, *room,
                            '-I', temp, '-I', loader, '-I', SDK / 'octabam/platform/dsp-dynload-transport', '-I', SDK / 'runtime/upload',
                            '-I', SDK / 'runtime/loader', temp / 'costs.c', temp / 'test.c', '-o', temp / 't'], check=True)
            result = subprocess.run([temp / 't'], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == '__main__':
    unittest.main()
