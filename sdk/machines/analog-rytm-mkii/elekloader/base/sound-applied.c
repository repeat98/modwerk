// SPDX-License-Identifier: GPL-2.0-or-later
// Modwerk's Analog Rytm MKII base: ev_sound_applied, in every variant (sound-applied.s is its site).
// Stock applied a sound to a track: a kit or sound load, a trig's sound lock (from the sequencer, inside the audio
// interrupt), a SOUND SETTINGS change. Every subscriber runs, lowest order first, so a module reads the sound's mod
// storage (a sound-scope field) into what its audio code reads per track. The digital voices (voice.c, in the voices
// and send-bus variants) subscribe at order 0 and so read the track's type before any module's handler.

extern void (*const ev_sound_applied[])(void *sound, int track);

void mw_sound_applied(void *sound, int track)
{
    void (*const *f)(void *, int);
    for (f = ev_sound_applied; *f; f++)
        (*f)(sound, track);
}
