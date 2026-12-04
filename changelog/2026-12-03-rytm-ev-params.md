Analog Rytm MKII base: a new hook, `ev_params`, runs once an audio block where every track's parameters are final, right before stock's LFOs, so a module can add modulation of its own (a second LFO) or move an LFO's knobs. With nothing subscribed the base costs two instructions a block more than stock.

`ev_sound_applied`, where a module reads a sound's own settings as stock applies the sound to a track, is now in every variant of the base, not only those with digital voices, so a module that keeps per-sound settings works in any set.
