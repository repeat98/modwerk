# Persistent Buffers testing

Version `0.1.0-experimental`. Recorded 29 November 2026.

## Gate (`verify.py`)

From the vendored octabam root (`sdk/octabam`), with `section_3_MAIN_OS.bin`
present and the module mirrored as `modules/persistent-buffers`:

```sh
python3 modules/persistent-buffers/verify.py
```

**Proves:** all `pbf_st_*` symbols link; with `out/emu/ot_emu` (or `OT_EMU`):
empty save-smoke; staged `BUFFERS/REC1.wav` loads into slot 128 (PATH and ctl length).

**Does not prove:** record-then-PROJECT SAVE from the panel; USB Keep/Undo;
physical reboot.

## Upstream hardware (octabam)

Author's MKII, builds R2–R7 (17–22 Oct 2026), commit `ea03487c`. Short and long
takes, eight slots, empty skip, load/reload, overwrite, save play matches load play.

## Modwerk USB

No unit exercise in this release (deferred). When ready on a Modwerk beta base, suggested check:

1. Record into REC1, **PROJECT > SAVE**, confirm `BUFFERS/REC1.wav` on the card.
2. **PROJECT > LOAD**, confirm slot shows REC1 and plays.
3. Try **Keep** / removal if loaded over USB only.

## Performance

Not measured. Work runs only on project save/load events.