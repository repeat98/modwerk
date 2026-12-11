# Panel Activity

Panel Activity briefly shows a square at the lower right of the Syntakt screen
when a key event arrives and a bar when an encoder event arrives. The most
recent event chooses the mark. The existing controls and shortcuts receive both
events normally. The mark disappears after 60 idle UI ticks.

The module subscribes to MAIN tick, draw, key and encoder. It marks a small
screen rectangle while active, requests a stock redraw at both ends of a pulse,
and saves no project or audio data. Undo and Clear remove the overlay. Keep
saves the module in the Modwerk set on the +Drive. After restart the module is
idle until the next panel event.

## Private Syntakt test

Build MWP2 from the official OS 1.42 file. Use the same checkout for both the
builder and the probe commands.

```sh
node scripts/verify-syntakt-base.mjs --firmware /private/Syntakt_OS1.42.syx --out /private/mwp2 --panel-activity --verify-stream --elemod
```

Install the resulting SysEx with Transfer, close Transfer, and stop playback
before Trial, Keep or Clear. Each tool command takes the directory containing
the build report and its `panel-activity.mwrm`.

1. Run `node scripts/syntakt-module-probe.ts status /private/mwp2`. Confirm that the build is MWP2 and note its kept generation.
2. Run `node scripts/syntakt-module-probe.ts try-ui /private/mwp2`. Start the pattern once the 20-second Trial window opens. Tap a key, turn an encoder and then wait. Stop the pattern a few seconds before Undo so the device can restore the prior set. Look for the square, the bar and the stock screen after the mark expires. Both controls should still do their normal jobs.
3. Check that the mark goes away after automatic Undo and that a key or turn no longer shows it. The kept generation should match the first reading. Play a pattern and check that it sounds normal.
4. Stop playback. Run `node scripts/syntakt-module-probe.ts keep /private/mwp2`, then power-cycle the unit. Run `status` and check for successful restore and the new kept generation. Tap a key and turn an encoder to confirm the module is active again.
5. Run `node scripts/syntakt-module-probe.ts clear /private/mwp2` with playback stopped. Restart and confirm that the new generation restores with no mark on key or encoder input.

Use the [stock recovery procedure](../../../../machines/syntakt/README.md#flash-and-recover)
to return to the official OS. The private MWP2 image has a different base
identity from MWT1 and MWH3, so use a test saved set.

[Build and verification record](TESTING.md)
