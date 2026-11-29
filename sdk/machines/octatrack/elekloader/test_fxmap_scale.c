/* SPDX-License-Identifier: GPL-3.0-or-later
 * Host check of the project file's seams (fxmap.c) carrying the shared scale's line (scale.c, linked as its own unit
 * with -DSC_HOST): a storing load hands every '#' line to the scale and puts it in force only when the load succeeds,
 * the parse-only pass changes nothing, and the writer adds '#MODWERK_SCALE=' after the effect and machine lines.
 * sdk/tests/test_base_scale.py builds it (cc -DMODWERK_HOST). */
#include "fxmap.c"
#include "scale.h"
#include <stdio.h>
#include <string.h>
const fx_set modwerk_fx_modules = {{1u << 9}};
const struct fx_legacy modwerk_fx_legacy[] = {{0x873d83ccu, 27, "E-Verb"}};
const uint32_t modwerk_fx_legacy_count = 1;
uint8_t modwerk_test_live_fx[16];
void modwerk_machine_map_begin(void) {}
void modwerk_machine_map_stage(const uint8_t *sig, unsigned lo, unsigned hi, uint32_t module, const char *name)
{ (void)sig, (void)lo, (void)hi, (void)module, (void)name; }
void modwerk_machine_map_loaded(int ok) { (void)ok; }
int modwerk_machine_map_line(unsigned k, uint8_t *sig, unsigned *lo, unsigned *hi, uint32_t *module, char *name)
{ (void)k, (void)sig, (void)lo, (void)hi, (void)module, (void)name; return 0; }
static char written[512];
static int capture(uint32_t file, const void *data, unsigned length)
{
    (void)file;
    strncat(written, (const char *)data, length);
    return 1;
}
static unsigned failures;
#define CHECK(x) do { if (!(x)) { failures++; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)
static void project(const char *const *lines, unsigned n, int32_t result)
{
    modwerk_fxmap_begin(0); /* the parse-only pass first, as stock's loader runs it */
    for (unsigned i = 0; i < n; ++i) modwerk_fxmap_line(lines[i], 1);
    modwerk_fxmap_begin(1);
    for (unsigned i = 0; i < n; ++i) modwerk_fxmap_line(lines[i], 0);
    modwerk_fxmap_loaded(result);
}
int main(void)
{
    modwerk_test_write = capture;
    /* A project Scale Quantizer saved: BLUES on D# with AUDIO 1 and 8 OFF, beside an effect line. */
    const char *legacy[] = {"#MODWERK_FX=9:00000009:1:Nine", "#SEQUENCER_SCALE=13", "#SEQUENCER_ROOT=3",
                            "#SEQUENCER_AUDIO_SCALE_OFF=129", "#SYNTH_GLIDE=12"};
    project(legacy, 2, -1); /* a failed load: nothing changes */
    CHECK(modwerk_scale_value() == 0);
    modwerk_fxmap_begin(0); /* the parse-only pass alone (a validation): nothing changes */
    for (unsigned i = 0; i < 5; ++i) modwerk_fxmap_line(legacy[i], 1);
    modwerk_fxmap_loaded(0);
    CHECK(modwerk_scale_value() == 0);
    project(legacy, 5, 0);
    CHECK(modwerk_scale_value() == (41u | 3u << 8 | 129u << 16) && modwerk_fxmap_read == 1);
    /* The save: the effect, then the scale, in the base's own line. */
    modwerk_test_live_fx[0] = 9;
    modwerk_fxmap_write(7);
    CHECK(!strcmp(written, "#MODWERK_FX=9:00000009:1:Nine\r\n#MODWERK_SCALE=1:41:3:129:0\r\n"));
    /* ... and that file read again: the same scale, from the canonical line. */
    char copy[512];
    strcpy(copy, written);
    const char *again[4];
    unsigned n = 0;
    for (char *line = copy, *end; (end = strstr(line, "\r\n")) && n < 4; line = end + 2) *end = 0, again[n++] = line;
    modwerk_scale_project_new();
    CHECK(modwerk_scale_value() == 0);
    project(again, n, 0);
    CHECK(modwerk_scale_value() == (41u | 3u << 8 | 129u << 16));
    if (failures) { fprintf(stderr, "FAIL fxmap scale: %u\n", failures); return 1; }
    puts("PASS fxmap scale: the project file carries the shared scale");
    return 0;
}
