/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Analog Drums for the Digitakt II: an analogue-style drum synth machine (machine type 8, standing for SAMPLE).
 *
 * The base lists Analog Drums in the track's machine list and plays its voices through the module's sound-chip
 * player (src/player.sharc). Its knobs are SAMPLE's own parameters under Analog Drums' names, so saving, trig locks,
 * live recording, MIDI and LFOs work as on SAMPLE:
 *
 *   A TUNE   the pitch (SAMPLE's TUNE)
 *   B MODL   the model (SAMPLE's play mode): 808, 808D, 909 or 909D (D: driven)
 *   C INST   the instrument (SAMPLE's crossfade, which SAMPLE itself does not show): kick, snare, toms, rim, clap,
 *            hats, cymbal, cowbell
 *   D        unused: the machine plays no sample
 *   E TONE   the instrument's tone or snap (SAMPLE's START)
 *   F DEC    the decay: full (a new track's value) is the instrument's natural decay (SAMPLE's LENGTH)
 *   G ATK    the attack click (SAMPLE's LOOP position), 0 on a new track
 *   H LEV    the track level
 *
 * The sounds are this module's own models of the published analyses of those circuits, not copies of any other
 * product's machines, code or samples. Polyphony comes from the base's linked voices (SETTINGS > VOICES).
 */
#include <stdint.h>
#include <mk2/core.h>
#include <mk2/machines.h>

/* Indexed by SAMPLE's play-mode value: 0 REV, 1 REV.L, 2 FWD.L, 3 FWD (a new track's value). */
static const char *const models[] = { "909D", "909", "808D", "808", 0 };

const struct dt2_machine analog_drums_machine = {
    .type = 8,
    .stands_for = 0, /* SAMPLE */
    .strings = { "AnDrums", "ADR", 0 },
    .knobs = {
        { "Model", "MODL", models },
        { "Instrument", "INST", 0 },
        { "Tone", "TONE", 0 },
        { "Decay", "DEC", 0 },
        { "Attack", "ATK", 0 },
    },
};
