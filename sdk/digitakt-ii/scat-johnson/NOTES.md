# Scat Johnson port checks

The [Octatrack model](../../octatrack/modules/scat-johnson/reference.py) supplies the seeded
decisions. The Digitakt II runs the audio path at 48 kHz in 32-sample blocks.
The timing fields follow the [shared effect contract](../../effects/README.md).
The controller stores settings with the kit. Recorded audio is temporary.

The 304-byte state must fit one 384-byte track slot. A track’s index selects its own
48,096-float DDR ring. Only the sixteen aligned track states can request one.
The distance between rings is 192,448 bytes including a 64-byte guard line.
A watermark prevents playback of stale audio. A missing guard fades the repeat out.
Do not infer how many inserts can run at once from the number of rings.

Run `python3 -B -m unittest sdk/tests/test_dt2_scat.py sdk/tests/test_dt2_fx_packages.py`
from the repository root. The host checks cover the render, boundaries and track isolation,
and check that the package is absent from send lists. The prices in effect.json are
provisional until worst-case playback and modulation on hardware have been measured.
