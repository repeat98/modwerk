Octatrack base: the project's SCALE, ROOT and FOLLOW belong to the base, and any module can ask it to snap a note (#1145).

- PROJECT > CONTROL > SEQUENCER shows SCALE (OFF or one of the 52 catalogue scales), ROOT, TRACK and FOLLOW with no module installed. The project saves them, and a power cycle or RAM boot keeps them.
- `ev_scale_snap(track, pitch)` answers the nearest note in the project's scale, the lower one on a tie, for an audio track (semitones, 64 the untransposed note) or a MIDI track (MIDI notes). SCALE OFF or FOLLOW OFF leaves the note as it is.
- Projects saved with Scale Quantizer or FM Synth keep their scale: the base reads their 24-scale lines and saved settings once through the shared table. A scale line from a newer base is kept as it is and plays no scale.
- Draft limit: published Scale Quantizer and FM Synth still keep their own scale, so this base refuses to install them until their updates read the base's.
- SDK: the shared scale (`modwerk_scale.s`) finds its table through a 32-bit PC-relative offset word, so it links into the base, whose `.rodata` lies more than 32 KB from its code. Its bytes and its snap are unchanged for card builds and runtime packages.
