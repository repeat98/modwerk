/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_SYNTAKT_RUNTIME_EVENTS_H
#define MODWERK_SYNTAKT_RUNTIME_EVENTS_H

/* SETTINGS uses the shared loader's ordered site-event rows after the four UI hooks. */
#define RUNTIME_SITE_EVENTS 1u
#define RUNTIME_SITE_EVENT_SPANS { {0x4005f176u, 6u} }
#define RUNTIME_SITE_EVENT_ROOM { RUNTIME_MODULES }
#define RUNTIME_SITE_EVENT_TABLES { 0 }
#define RUNTIME_SITE_EVENT_WORDS (RUNTIME_MODULES + 1u)
#define RUNTIME_SITE_EVENT_ROWS(words) { (words) }

#endif
