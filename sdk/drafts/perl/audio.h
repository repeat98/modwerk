/* SPDX-License-Identifier: MIT */
#ifndef PERL_AUDIO_H
#define PERL_AUDIO_H
#include "perl.h"
struct perl_filter {
    double x1[2], x2[2], y1[2], y2[2];
};
/* One stereo frame at 44.1 kHz. PCM words use signed 24-bit values. */
void perl_audio(struct perl_track *, struct perl_filter *, int32_t pcm[2]);
#endif
