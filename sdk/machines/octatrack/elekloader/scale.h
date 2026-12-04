/* SPDX-License-Identifier: GPL-3.0-or-later
 * The project's shared scale (scale.c): what fxmap.c and machine_registry.c call. */
#ifndef MODWERK_SCALE_SERVICE_H
#define MODWERK_SCALE_SERVICE_H
#include <stdint.h>

/* The project file (fxmap.c's seams): a storing load begins, meets a '#' line, ends; the writer asks for the line.
 * project_line returns the line's length (CR LF included, NUL-ended in out), 0 when the project keeps none. */
void modwerk_scale_project_begin(void);
void modwerk_scale_project_read(const char *line);
void modwerk_scale_project_loaded(int ok);
unsigned modwerk_scale_project_line(char *out, unsigned capacity);
/* ev_project_new (events.json "base"): SCALE OFF, ROOT C, every track following. */
void modwerk_scale_project_new(void);
/* events.json ev_scale_snap's provider. */
int modwerk_scale_snap_track(unsigned track, int pitch);
/* PROJECT > CONTROL > SEQUENCER: the base's rows, after stock's three and before any module's. */
struct modwerk_sequencer_row;
unsigned modwerk_scale_rows(const struct modwerk_sequencer_row **rows);
/* The packed state in force (scale_state.h) and whether the project's line could not be read (1 damaged, 2 newer). */
uint32_t modwerk_scale_value(void);
unsigned modwerk_scale_unreadable(void);
#endif
