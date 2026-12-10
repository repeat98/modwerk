## Octatrack base

- Adds guarded, page-specific hooks for CTRL1/CTRL2 SETUP encoder, text and press callbacks, plus the shared MIDI-track value emitter. Modules can build compatible NRPN controls without taking shared stock sites.
- These are base hooks only; MIDI NRPN send and receive behavior is not included.
- Prevents two effects in a module-set trial from being assigned the same reserved effect handle.
