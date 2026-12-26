/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Host tests for BREAK_LAB's FX steps: every row mode, filter and link, and FREEZE's repeatable draws.
 * Run by test_steps.py. */
#include <stdio.h>
#include "../src/steps.h"

static long checks, failures;
#define CHECK(c, ...) do { checks++; if (!(c)) { failures++; if (failures < 20) { printf("FAIL %s:%d: ", __FILE__, __LINE__); printf(__VA_ARGS__); printf("\n"); } } } while (0)

static int popcount(unsigned int v)
{
    int n = 0;
    for (; v; v &= v - 1)
        n++;
    return n;
}

/* FX steps: every mode, filter and link. */
static void test_rows(void)
{
    blab_row rows[2];
    blab_u32 r, g;
    unsigned int gate, ok;
    int mode, filt, n, k, rot, i, hits[16];
    blab_seed(&r, 7);
    blab_seed(&g, 11);
    blab_row_init(&rows[0]);
    blab_row_init(&rows[1]);
    /* MAN: exactly the steps switched on, both rows */
    CHECK(blab_block_gate(rows, 0xffff, 0, &r) == 0xffff, "MAN all");
    CHECK(blab_block_gate(rows, 0x8421, 0, &r) == 0x8421, "MAN some");
    CHECK(blab_block_gate(rows, 0, 0xffff, &r) == 0, "MAN none");
    /* filters */
    rows[0].filt = BLAB_FILT_TRIG;
    CHECK(blab_block_gate(rows, 0xffff, 0x0f0f, &r) == 0xff0f, "TRIG filter row 1 only");
    rows[0].filt = BLAB_FILT_ODD; rows[1].filt = BLAB_FILT_EVEN;
    CHECK(blab_block_gate(rows, 0xffff, 0, &r) == 0xaa55, "ODD / EVEN");
    rows[0].filt = rows[1].filt = BLAB_FILT_ALL;
    /* EUC: k hits of n, evenly, rotation turns them */
    for (n = 8; n <= 16; n += 8)
        for (k = 0; k <= n; k++)
            for (rot = 0; rot < n; rot++) {
                blab_row e;
                blab_row_init(&e);
                e.mode = BLAB_ROW_EUC; e.euc = (unsigned char)k; e.rot = (unsigned char)rot;
                gate = blab_row_gate(&e, 0xffff, 0, n, &r);
                CHECK(popcount(gate) == k, "EUC %d/%d rot %d: %d hits", k, n, rot, popcount(gate));
                if (k > 0)
                    CHECK((gate >> (rot % n)) & 1, "EUC rot %d starts on a hit", rot);
                if (k > 1) {                            /* gaps differ by at most one */
                    int a = -1, j, gap, mn = 99, mx = 0;
                    for (j = 0; j < 2 * n; j++)
                        if ((gate >> (j % n)) & 1) {
                            if (a >= 0) { gap = j - a; if (gap < mn) mn = gap; if (gap > mx) mx = gap; }
                            a = j;
                        }
                    CHECK(mx - mn <= 1, "EUC even gaps %d/%d", k, n);
                }
            }
    CHECK(blab_row_gate(&(blab_row){ BLAB_ROW_EUC, 0, 4, 0, 0, 0 }, 0xff, 0, 8, &r) == 0x55, "EUC 4/8 = every other");
    CHECK(blab_row_gate(&(blab_row){ BLAB_ROW_EUC, 0, 3, 0, 0, 0 }, 0x0f, 0, 8, &r) == (blab_row_gate(&(blab_row){ BLAB_ROW_EUC, 0, 3, 0, 0, 0 }, 0xff, 0, 8, &r) & 0x0f), "EUC within the steps on");
    /* PRB: 0 never, 100 always, 50 about half, only on allowed steps */
    for (mode = 0; mode <= 100; mode += 50) {
        blab_row p;
        long sum = 0;
        blab_row_init(&p);
        p.mode = BLAB_ROW_PRB; p.prb = (unsigned char)mode;
        for (i = 0; i < 4000; i++) {
            gate = blab_row_gate(&p, 0x3c, 0, 8, &r);
            CHECK((gate & ~0x3cu) == 0, "PRB outside the steps on");
            sum += popcount(gate);
        }
        if (mode == 0) CHECK(sum == 0, "PRB 0");
        if (mode == 100) CHECK(sum == 4000 * 4, "PRB 100");
        if (mode == 50) CHECK(sum > 4000 * 4 * 45 / 100 && sum < 4000 * 4 * 55 / 100, "PRB 50: %ld", sum);
    }
    /* RND: exactly min(k, allowed) distinct hits, spread over every allowed step */
    for (i = 0; i < 16; i++) hits[i] = 0;
    for (filt = 0; filt < BLAB_FILTERS; filt++)
        for (k = 0; k <= 16; k++)
            for (i = 0; i < 200; i++) {
                blab_row q;
                unsigned int on = blab_rand(&g) & 0xffff, trigs = blab_rand(&g) & 0xffff;
                blab_row_init(&q);
                q.mode = BLAB_ROW_RND; q.rnd = (unsigned char)k; q.filt = (unsigned char)filt;
                ok = blab_row_allowed(&q, on, trigs, 16);
                gate = blab_row_gate(&q, on, trigs, 16, &r);
                CHECK((gate & ~ok) == 0, "RND outside allowed");
                CHECK(popcount(gate) == (k < popcount(ok) ? k : popcount(ok)), "RND count");
            }
    for (i = 0; i < 16000; i++) {
        blab_row q;
        int b;
        blab_row_init(&q); q.mode = BLAB_ROW_RND; q.rnd = 1;
        gate = blab_row_gate(&q, 0xffff, 0, 16, &r);
        for (b = 0; b < 16; b++) if ((gate >> b) & 1) hits[b]++;
    }
    for (i = 0; i < 16; i++) CHECK(hits[i] > 800 && hits[i] < 1200, "RND uniform step %d: %d", i, hits[i]);
    /* LINK: the first row over all 16 */
    rows[0].mode = BLAB_ROW_EUC; rows[0].euc = 4; rows[0].rot = 0;
    rows[1].mode = BLAB_ROW_LINK;
    CHECK(blab_block_gate(rows, 0xffff, 0, &r) == 0x1111, "LINK EUC 4/16");
    CHECK(blab_block_allowed(rows, 0xffff, 0) == 0xffff, "LINK allowed");
    rows[1].mode = BLAB_ROW_MAN;
    CHECK(blab_block_gate(rows, 0xffff, 0, &r) == 0xff55, "EUC 4 of 8 on row 1, row 2 MAN");
    /* the same seed gives the same draws: FREEZE repeats */
    {
        blab_u32 a = 99, b = 99;
        blab_row q;
        blab_row_init(&q); q.mode = BLAB_ROW_PRB; q.prb = 50;
        for (i = 0; i < 100; i++)
            CHECK(blab_row_gate(&q, 0xffff, 0, 16, &a) == blab_row_gate(&q, 0xffff, 0, 16, &b), "same seed");
    }
}

int main(void)
{
    test_rows();
    printf("%ld checks, %ld failures\n", checks, failures);
    return failures != 0;
}
