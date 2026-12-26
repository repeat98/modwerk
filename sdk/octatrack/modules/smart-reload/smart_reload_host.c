/* SMART RELOAD's host test: smart_reload.c (-DSR_HOST) against simulated memory and a stock RELOAD PART that copies the
 * saved Part's scenes back, as 0x4004aab4 does. */
#include <stdint.h>
#include <stdio.h>
#include <string.h>

unsigned sr_reload(unsigned part, uint32_t from, uint32_t sp);
#define SP 0x46001000u      /* a stack with no key press on it */
#define CUE 0x4005e060u     /* the main screen's FUNC + CUE call returns here */
#define MENU 0x4002dd5cu    /* the Part menu's RELOAD */
unsigned sr_last(void);
extern char sr_text[20];
void sr_tick(void *api);
#define STOCK "PART %d RELOADED"
#define OURS "ROW SCENES RELOADED"
static unsigned diag(void) { return sr_last(); }

#define N 4096
static uint32_t keys[N];
static uint8_t vals[N];
static int used, failures, checks, changed, posted, reloads;
static uint8_t saved_a = 0, saved_b = 7;     /* the Part's saved scenes: 1 and 8 */
static int part_saved = 1;

uint8_t host_rd8(uint32_t a)
{
    for (int i = 0; i < used; ++i) if (keys[i] == a) return vals[i];
    return 0;
}
void host_wr8(uint32_t a, uint8_t v)
{
    for (int i = 0; i < used; ++i) if (keys[i] == a) { vals[i] = v; return; }
    keys[used] = a; vals[used] = v; ++used;
}
static void wr32(uint32_t a, uint32_t v) { for (int i = 0; i < 4; ++i) host_wr8(a + (uint32_t)i, (uint8_t)(v >> (24 - 8 * i))); }
void host_scenes_changed(void) { ++changed; }
static unsigned sound[2][4]; static int sounds;   /* the last call per side: bank, part, scene; and how many */
void host_scene_sound(unsigned bank, unsigned part, unsigned scene, unsigned side)
{
    sound[side & 1][0] = bank; sound[side & 1][1] = part; sound[side & 1][2] = scene; sound[side & 1][3] = 1; ++sounds;
}
static char said[32]; static int says;   /* the message box: the last text shown over it, and how many */
void host_message(const char *t, unsigned time) { ++says; snprintf(said, sizeof said, "%s", time == 0x30u ? t : "?"); }
void host_post_event(uint32_t q, uint32_t e) { (void)q; (void)e; ++posted; }

#define ARR 0x10000004u
#define BANK(b) (0x400e21e0u + (uint32_t)(b) * 0x9b340u)
#define WORK(p) (0x100a4edeu + (uint32_t)(p) * 0x18b2u)
#define BANKSC(b, p) (BANK(b) + 0x8ed90u + (uint32_t)(p) * 0x18b2u)

/* Stock's reload: the saved Part's scenes back into the working Part and the bank's copy, its edited bit cleared. */
unsigned host_stock_reload(unsigned part)
{
    ++reloads;
    if (!part_saved) return 0;
    unsigned bank = host_rd8(0x80000002u);
    host_wr8(WORK(part), saved_a); host_wr8(WORK(part) + 1, saved_b);
    host_wr8(BANKSC(bank, part), saved_a); host_wr8(BANKSC(bank, part) + 1, saved_b);
    host_wr8(0x100b145eu, (uint8_t)(host_rd8(0x100b145eu) & ~(1u << part)));
    return 1;
}

static void check(const char *what, int ok) { ++checks; if (!ok) ++failures; printf("[%s] %s\n", ok ? "PASS" : "FAIL", what); }

/* A row: pattern (bank, pattern), scenes a and b (0xff: "--"). */
static void row(unsigned r, uint8_t type, unsigned bank, unsigned pattern, uint8_t a, uint8_t b)
{
    uint32_t at = ARR + 0x14u + r * 22u;
    for (unsigned i = 0; i < 22u; ++i) host_wr8(at + i, 0);
    host_wr8(at, type); host_wr8(at + 1, (uint8_t)(bank << 4 | pattern)); host_wr8(at + 8, a); host_wr8(at + 9, b);
}
static void setup(void)
{
    sr_tick(0); used = 0; changed = posted = reloads = sounds = says = 0; said[0] = 0; part_saved = 1; memset(sound, 0, sizeof sound);
    memset(sr_text, '?', sizeof sr_text);
    for (unsigned i = 0; i < sizeof STOCK; ++i) host_wr8(0x400b41aau + i, (uint8_t)STOCK[i]);
    host_wr8(0x100b14ceu, 1);                            /* the bank the scene call is given */
    wr32(0x10000000u, ARR);
    host_wr8(ARR + 0x12, 0); host_wr8(ARR + 0x13, 3);    /* three rows */
    row(0, 0, 1, 2, 1, 2);                               /* B03, scenes 2 and 3 */
    row(1, 0, 1, 4, 3, 0xff);                            /* B05, scene 4 and "--" */
    row(2, 2, 0, 0, 0, 0);                               /* a REM row */
    host_wr8(BANK(1) + 2u * 0x8ed8u + 0x8e57u, 0);       /* B03 plays Part 1 (0) */
    host_wr8(BANK(1) + 4u * 0x8ed8u + 0x8e57u, 0);
    host_wr8(0x80000002u, 1); host_wr8(0x80000003u, 0);  /* bank B, Part 1 */
    wr32(0x460d1aecu, 1);                                /* arranger mode */
    wr32(0x80006698u, 0);                                /* on row 0 */
    host_wr8(WORK(0), 1); host_wr8(WORK(0) + 1, 2);      /* as the row start left them */
}

int main(void)
{
    check("message: words before the first reload (an install during one), never an empty window", !strcmp(sr_text, "PART RELOADED"));
    setup();
    unsigned rc = sr_reload(0, CUE, SP);
    check("arranger mode, row 0: stock reloads the Part", reloads == 1 && rc == 1);
    check("then the row's scenes A and B are back in the working Part", host_rd8(WORK(0)) == 1 && host_rd8(WORK(0) + 1) == 2);
    check("and in the bank's copy of the Part, as the row start writes them", host_rd8(BANKSC(1, 0)) == 1 && host_rd8(BANKSC(1, 0) + 1) == 2);
    check("the Part marked edited again, as the row start marks it", (host_rd8(0x100b145eu) & 1) && (host_rd8(BANK(1) + 0x95048u) & 1));
    check("stock's scene update and two redraws, one per side", changed == 2 && posted == 2);
    check("the diagnostic word: row 0, done, bank 1, pattern 2, its Part 0, Part 0, bank in use 1", diag() == 0x10021700u);
    check("and each scene into the sound at once, as SCENE A/B + TRIG does: bank, Part, scene, side", sounds == 2
          && sound[0][0] == 1 && sound[0][1] == 0 && sound[0][2] == 1 && sound[1][2] == 2 && sound[1][3] == 1);

    setup(); wr32(0x80006698u, 1);
    sr_reload(0, CUE, SP);
    check("row 1, scene B \"--\": scene A from the row, B as row 0 above left it", host_rd8(WORK(0)) == 3 && host_rd8(WORK(0) + 1) == 2 && changed == 2);
    check("both sent to the sound", sounds == 2 && sound[0][2] == 3 && sound[1][2] == 2);

    setup(); row(0, 0, 1, 2, 0xff, 0xff); wr32(0x80006698u, 1);   /* nothing set above row 1's B */
    sr_reload(0, CUE, SP);
    check("\"--\" with nothing set above: the Part's scene", host_rd8(WORK(0)) == 3 && host_rd8(WORK(0) + 1) == saved_b && changed == 1 && sounds == 1);

    setup(); host_wr8(0x10000004u + 0x13, 4); row(3, 0, 1, 2, 0xff, 0xff); wr32(0x80006698u, 3);   /* rows 0-2 above, row 2 REM */
    sr_reload(0, CUE, SP);
    check("a \"-----\" row after 2/3 and 4/--: 4 and 3, as it plays", host_rd8(WORK(0)) == 3 && host_rd8(WORK(0) + 1) == 2);

    setup(); host_wr8(0x10000004u + 0x13, 4); row(1, 0, 1, 6, 5, 6); host_wr8(BANK(1) + 6u * 0x8ed8u + 0x8e57u, 2);
    row(3, 0, 1, 2, 0xff, 0xff); wr32(0x80006698u, 3);    /* row 1 plays Part 3: its scenes are not Part 1's */
    sr_reload(0, CUE, SP);
    check("a row above of another Part is passed over", host_rd8(WORK(0)) == 1 && host_rd8(WORK(0) + 1) == 2);

    setup(); wr32(0x460d1aecu, 0);
    sr_reload(0, CUE, SP);
    check("pattern mode: stock's reload only", host_rd8(WORK(0)) == saved_a && host_rd8(WORK(0) + 1) == saved_b && changed == 0 && sounds == 0);

    setup(); wr32(0x80006698u, 0xffffffffu);
    sr_reload(0, CUE, SP);
    check("no current row: stock's reload only", host_rd8(WORK(0)) == saved_a && changed == 0);

    setup(); wr32(0x80006698u, 3);
    sr_reload(0, CUE, SP);
    check("a row past the last: stock's reload only", host_rd8(WORK(0)) == saved_a && changed == 0);

    setup(); wr32(0x80006698u, 2);
    sr_reload(0, CUE, SP);
    check("a REM row: stock's reload only", host_rd8(WORK(0)) == saved_a && changed == 0);

    setup(); host_wr8(0x80000002u, 2);
    sr_reload(0, CUE, SP);
    check("the row's pattern in another bank: stock's reload only", host_rd8(WORK(0)) == saved_a && changed == 0);
    check("and the diagnostic word says why: another bank", ((diag() >> 8) & 15u) == 4u);

    setup(); host_wr8(BANK(1) + 2u * 0x8ed8u + 0x8e57u, 2);
    sr_reload(0, CUE, SP);
    check("the row's pattern plays another Part: stock's reload only", host_rd8(WORK(0)) == saved_a && changed == 0);

    setup(); host_wr8(0x80000003u, 1);
    sr_reload(0, CUE, SP);
    check("another Part reloaded (Part menu) than the one in use: stock's reload only", changed == 0);

    setup(); part_saved = 0;
    rc = sr_reload(0, CUE, SP);
    check("nothing to reload: stock's answer (0) back to its caller, nothing written", rc == 0 && changed == 0 && host_rd8(WORK(0)) == 1);

    setup();
    rc = sr_reload(0, MENU, SP);
    check("the Part menu's RELOAD: the row's scenes as for FUNC + CUE", rc == 1 && host_rd8(WORK(0)) == 1 && host_rd8(WORK(0) + 1) == 2);

    setup();
    rc = sr_reload(0, 0x40d84abcu, SP);
    check("another caller (a module's own reload: Kits, Temp Save): stock's reload only", rc == 1 && reloads == 1 && changed == 0
          && sounds == 0 && host_rd8(WORK(0)) == saved_a);

    setup();
    sr_reload(0, CUE, SP);
    check("message: ROW SCENES RELOADED when the row's scenes came back", !strcmp(sr_text, OURS));
    wr32(0x460d1aecu, 0); sr_reload(0, CUE, SP);
    check("message: stock's again on the next reload, in pattern mode", !strcmp(sr_text, STOCK));
    wr32(0x460d1aecu, 1); sr_reload(0, MENU, SP);
    check("message: the same from the Part menu", !strcmp(sr_text, OURS));
    host_wr8(0x80000003u, 1); sr_reload(0, MENU, SP);
    check("message: stock's for another Part than the one in use", !strcmp(sr_text, STOCK));
    setup(); row(0, 0, 1, 2, 0xff, 0xff); sr_reload(0, CUE, SP);
    check("message: stock's when no row sets a scene", !strcmp(sr_text, STOCK));
    setup(); row(0, 0, 1, 2, 1, 0xff); sr_reload(0, CUE, SP);
    check("message: ROW SCENES RELOADED when only one side is set", !strcmp(sr_text, OURS));

    /* A module's own code answers the key: stock's call for the press is further up the stack. */
    setup(); wr32(SP + 60u, 0x40031922u); wr32(SP + 64u, 0x2a); wr32(SP + 68u, 1);
    rc = sr_reload(0, 0x40d84abcu, SP);
    check("FUNC + CUE answered by another module (a Kit's reload): the row's scenes all the same", rc == 1 && reloads == 1
          && host_rd8(WORK(0)) == 1 && host_rd8(WORK(0) + 1) == 2 && sounds == 2);
    setup(); wr32(SP + 60u, 0x40031922u); wr32(SP + 64u, 0x32); wr32(SP + 68u, 1); sr_reload(0, 0x40d84abcu, SP);
    check("another key's press (Temp Save's undo): stock's only", sounds == 0 && host_rd8(WORK(0)) == saved_a);
    setup(); wr32(SP + 60u, 0x40031922u); wr32(SP + 64u, 0x2a); sr_reload(0, 0x40d84abcu, SP);
    check("no press beside the key: stock's only", sounds == 0);
    setup(); wr32(SP + 256u, 0x40031922u); wr32(SP + 260u, 0x2a); wr32(SP + 264u, 1); sr_reload(0, 0x40d84abcu, SP);
    check("a press further up than it looks: stock's only", sounds == 0);

    setup(); row(1, 0, 1, 4, 0xff, 0xff); wr32(0x80006698u, 1); sr_reload(0, CUE, SP);
    check("message: ROW SCENES RELOADED for a \"--\"/\"--\" row that takes both scenes from the rows above", !strcmp(sr_text, OURS)
          && host_rd8(WORK(0)) == 1 && host_rd8(WORK(0) + 1) == 2);

    /* The message where another module answers FUNC + CUE and shows its own after the reload. */
#define KITS() (wr32(SP + 60u, 0x40031922u), wr32(SP + 64u, 0x2a), wr32(SP + 68u, 1), sr_reload(0, 0x40d84abcu, SP))
#define BOX(v) wr32(0x460d1e70u, (v))
    setup(); KITS(); BOX(0x460d175cu); check("beside Kits: nothing shown during the reload itself", says == 0);
    sr_tick(0); check("beside Kits: the next tick says ROW SCENES RELOADED over Kits' message", says == 1 && !strcmp(said, OURS));
    sr_tick(0); check("beside Kits: once only", says == 1);
    setup(); KITS(); sr_tick(0); BOX(0x460d175cu); sr_tick(0);
    check("no message open at the next tick: none shown, then or later", says == 0);
    setup(); wr32(0x460d1aecu, 0); KITS(); BOX(0x460d175cu); sr_tick(0);
    check("beside Kits in pattern mode: Kits' message stays", says == 0);
    setup(); row(0, 0, 1, 2, 0xff, 0xff); KITS(); BOX(0x460d175cu); sr_tick(0);
    check("beside Kits, no row sets a scene: Kits' message stays", says == 0);
    setup(); part_saved = 0; KITS(); BOX(0x460d175cu); sr_tick(0);
    check("beside Kits, nothing saved: the other module's message stays", says == 0);
    setup(); sr_reload(0, CUE, SP); BOX(0x460d175cu); sr_tick(0); sr_reload(0, MENU, SP); sr_tick(0);
    check("stock's own two reloads: the message is stock's box, no second one", says == 0);
    setup(); sr_reload(0, 0x40d84abcu, SP); BOX(0x460d175cu); sr_tick(0);
    check("a Kit loaded from a list: no message of ours", says == 0);

    printf("%d checks, %d failed\n", checks, failures);
    return failures != 0;
}
