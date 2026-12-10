/* Host test for dj_xfade.c, built and run by verify.py. */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

volatile int32_t test_xf;
#define XF_POSITION test_xf
#include "dj_xfade.c"

static int failures;
#define CHECK(c, ...) do { if (!(c)) { ++failures; printf("[FAIL] " __VA_ARGS__); printf("\n"); } } while (0)

static double gain(uint16_t before, uint16_t after)
{
    double r = (double)after / (double)before;
    return r * r; /* the DSP squares the word */
}

static void page_at(uint32_t word, int32_t xf, uint16_t *page)
{
    for (unsigned k = 0; k < 10; ++k) {
        page[4 * k] = 0x1111;            /* cue send: never touched */
        page[4 * k + 1] = 0x7f00;        /* LEVEL 127 */
        page[4 * k + 2] = 0x7f00;        /* table index */
        page[4 * k + 3] = 0x0003;        /* split */
    }
    page[40] = 0x0040;                   /* $28 and on: untouched */
    xf_apply(word);
    test_xf = xf;
    xf_level_page(page);
}

int main(void)
{
    uint16_t page[48];
    /* A = T1, B = T4, EQP: the developer's starting set */
    uint32_t w = 0;
    w = xf_choose(w, 0, 1);
    w = xf_choose(w, 3, 2);
    CHECK(w == ((1u << 0) | (2u << 6)), "choose: word %#x", (unsigned)w);
    CHECK(xf_in_use() == 0, "rests before apply");

    page_at(w, 127, page);  /* fader at A */
    CHECK(page[1] == 0x7f00, "A side: T1 kept, %#x", page[1]);
    CHECK(page[13] == 0, "A side: T4 silent, %#x", page[13]);
    CHECK(page[5] == 0x7f00, "T2 ungrouped untouched");
    for (unsigned k = 0; k < 10; ++k) {
        CHECK(page[4 * k] == 0x1111 && page[4 * k + 2] == 0x7f00 && page[4 * k + 3] == 3,
              "slot %u: cue, index and split untouched", k);
    }
    CHECK(page[40] == 0x0040, "bus words untouched");
    CHECK(xf_in_use() == 1, "in use once grouped");

    page_at(w, 0, page);    /* fader at B */
    CHECK(page[1] == 0, "B side: T1 silent, %#x", page[1]);
    CHECK(page[13] == 0x7f00, "B side: T4 kept, %#x", page[13]);

    /* EQP: equal power along the whole travel, -3 dB each in the middle */
    double worst = 0;
    for (int32_t xf = 0; xf <= 127; ++xf) {
        page_at(w, xf, page);
        double ga = gain(0x7f00, page[1]), gb = gain(0x7f00, page[13]);
        double sum = ga * ga + gb * gb;
        if (fabs(sum - 1) > worst) worst = fabs(sum - 1);
    }
    CHECK(worst < 0.002, "EQP power sum off by %.5f", worst);
    page_at(w, 64, page);
    double mid = 20 * log10(gain(0x7f00, page[1]));
    CHECK(mid > -3.4 && mid < -2.6, "EQP middle %.2f dB", mid);
    printf("EQP: worst power-sum error %.5f, middle %.2f dB\n", worst, mid);

    /* LIN: -6 dB each in the middle */
    uint32_t lin = xf_choose(w, 10, 1);
    page_at(lin, 64, page);
    double lmid = 20 * log10(gain(0x7f00, page[1]));
    CHECK(lmid > -6.4 && lmid < -5.6, "LIN middle %.2f dB", lmid);

    /* CUT: both full in the middle, closed at the ends */
    uint32_t cutw = xf_choose(w, 10, 2);
    page_at(cutw, 64, page);
    CHECK(page[1] == 0x7f00 && page[13] == 0x7f00, "CUT middle: both full");
    page_at(cutw, 0, page);
    CHECK(page[1] == 0, "CUT at B: T1 closed");
    page_at(cutw, 4, page);
    CHECK(page[1] == 0x7f00, "CUT four steps from B: T1 open");

    /* A muted track (stock or Mute Modes wrote 0) stays silent */
    page_at(w, 64, page);
    page[1] = 0;
    xf_level_page(page);
    CHECK(page[1] == 0, "muted stays muted");

    /* Inputs AB and CD are slots 8 and 9 */
    uint32_t in = xf_choose(xf_choose(0, 8, 1), 9, 2);
    page_at(in, 127, page);
    CHECK(page[33] == 0x7f00 && page[37] == 0, "inputs: AB in A, CD in B");

    /* Out-of-range positions clamp; bad saved words are cleaned */
    page_at(w, 400, page);
    CHECK(page[1] == 0x7f00 && page[13] == 0, "xf above 127 clamps to A");
    page_at(w, -5, page);
    CHECK(page[1] == 0 && page[13] == 0x7f00, "xf below 0 clamps to B");
    CHECK(xf_clean(0xffffffffu) == 0, "garbage word cleans to the rest state");

    /* The settings page */
    struct modwerk_choice_page p;
    memset(&p, 0, sizeof p);
    xf_page(w, MODWERK_SETTING_FIELDS, &p);
    CHECK(p.count == 11 && !strcmp(p.names[0], "TRACK 1") && !strcmp(p.values[0], "A") &&
          !strcmp(p.values[3], "B") && !strcmp(p.values[1], "-") && !strcmp(p.values[10], "EQP"),
          "field list");
    for (unsigned i = 0; i < p.count; ++i) CHECK(strlen(p.names[i]) <= 15, "field %u name length", i);
    memset(&p, 0, sizeof p);
    xf_page(w, 3, &p);
    CHECK(p.count == 3 && p.active == 2 && !strcmp(p.label, "TRACK 4"), "TRACK 4 choices");
    memset(&p, 0, sizeof p);
    xf_page(w, 10, &p);
    CHECK(p.count == 3 && p.active == 0 && !strcmp(p.names[0], "EQUAL POWER"), "CURVE choices");
    CHECK(xf_choose(w, 11, 1) == w && xf_choose(w, 0, 3) == w, "out-of-range choices ignored");
    CHECK(strlen(xf_setting.label) <= 15 && xf_setting.abi == MODWERK_SETTING_GROUP_ABI, "record");

    if (failures) { printf("%d failure(s)\n", failures); return 1; }
    printf("[PASS] dj_xfade host test\n");
    return 0;
}
