/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_PROJECT_A4_H
#define EN_PROJECT_A4_H
#include "engine.h"
void en_project_read(unsigned track, en_pattern *pattern);
void en_project_write(unsigned track, const en_pattern *pattern);
#endif
