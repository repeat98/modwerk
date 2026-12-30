Octatrack base: when the kept module set cannot be saved to the card, the unit's log now says where the save stopped. That is the step (opening the file, a card job or playing, writing a sector, closing it, reading it back), stock's answer and the sector, with the bytes to write and the file's size before. It logs each new kind of failure once, at most four a start, so a save that keeps retrying does not push the rest out of the log (#2255).

A save that fails part way through writing no longer shortens the set file at its close. A full card retrying every ten seconds could leave the file's tail linked to freed clusters (#1830).

Not yet on a unit: both wait for the next base build.
