// SPDX-License-Identifier: GPL-2.0-or-later
// Modwerk's Analog Rytm MKII base: ev_sound_applied, in every variant (sound-applied.s is its site).
// Stock applied a sound to a track: a kit or sound load, a trig's sound lock, a SOUND SETTINGS change. The digital
// voices (voice.c, in the voices and send-bus variants) read the track's type first, then every subscriber runs, so a
// module reads the sound's mod storage (a sound-scope field) into what its audio code reads per track.

extern void (*const ev_sound_applied[])(void *sound, int track);
void mw_voice_applied(void *sound, int track) __attribute__((weak));

void mw_sound_applied(void *sound, int track)
{
    void (*const *f)(void *, int);
    if (mw_voice_applied)
        mw_voice_applied(sound, track);
    for (f = ev_sound_applied; *f; f++)
        (*f)(sound, track);
}
