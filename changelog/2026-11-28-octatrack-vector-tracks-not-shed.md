Octatrack base: VECTOR tracks no longer drop out when the CPU runs short.

- A track VECTOR writes plays the Octatrack's own sample playback, but the base treated it as VECTOR's sound and silenced it first whenever a frame ran short, so notes went missing or crackled. It now plays like any track without a module.
- POLY8 and other module machines are still held to their share of the frame, as before.
