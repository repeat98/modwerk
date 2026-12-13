# Midiverb for Digitakt II

Use **MIDIVERB** on a track's FX page for a blend of dry sound and reverb, or on an FX send for a wet return. Start with a short drum loop. Try **MV2** near the top of the program list for chorus and flanging. On a send, turn A for PROG and E for BANK. On an insert, use B and F.

| Control | Default | What changes |
| --- | --- | --- |
| PROG | 1 | Picks a program in the current bank. |
| LEVL | 64 | Drives the 12-bit input converter. 32 is unity and 64 adds about 6 dB. High levels can crunch. |
| BANK | MV1 | MV1 has 63 Midiverb programs, MV2 has 99 Midiverb II programs and FEX has 63 Midifex programs. |
| MIX | 40 | Blends the dry sound with the effect. 0 passes the input unchanged while the tail continues. On a send the base sets this to 127 and hides it. |

If a quiet part sounds grainy, feed the effect more signal before turning up the return. Try **LEVL 64**, then lower the return to compare at the same loudness. If strong hits crunch, back off towards **32**. This changes the drive into the 12-bit converter. It cannot remove the low-level steps in the delays. The port does not simulate the original units' analog filters or hiss.

Two Midiverbs on the send pages are labelled by slot. With **MVR1** on Delay and **MVR2** on Reverb, H sends the first return to the second. Turn H down to hear them in parallel.

The three banks share a 102-position selector. It preserves the [Octatrack module's](../../octatrack/modules/midiverb/README.md) numbering, including repeated positions. MV1 and FEX hold their last program beyond 63. A change fades the previous tail, clears the delay and starts the next program. The dry path keeps playing at its MIX level.

This is an experimental engine. The base controls admission and owns the FX pages, project settings and USB trial. Each active instance requires 35,520 bytes of private L1 memory and sufficient processing time. Changing the program resets the delay. The Digitakt II row has no dedicated tail-kill signal. [Testing](TESTING.md) distinguishes simulation results from checks still needed on the instrument.

A kit can use two independent instances across tracks and sends. Play the first for about five seconds so the base can measure headroom. The second may be refused on a busy pattern. On kit recall the second assignment waits for a new measurement. Two different programs ran together on the sends of a scratch pattern. Busy patterns and recall still need hardware verification.

## Source and credits

Jannik Aßfalg (repeat98) wrote the engine and the Octatrack reference. The Digitakt II processes 32 stereo frames at 48 kHz. A program runs every second frame at 24 kHz. This preserves the reference arithmetic on 24-bit input words. The different sample rate changes delay times relative to an Octatrack.

The port follows Eric Brombaugh's [description of the DSP](https://github.com/emeb/MIDIVerb_RE) and thement's [program layout research](https://github.com/thement/midiverb_emulator). Keith Barr and Alesis created the original programs. The processing code is MIT. The **225 programs are excluded** from that licence, including their packed form in a USB package. See [LICENSE](LICENSE). The repository owner's exception for this port does not transfer rights in the programs. No original ROMs are included.

## Local bank for the developer build

Import an authorised export once with `python3 -B sdk/digitakt-ii/midiverb/tests/mvot.py <directory>`. The directory supplies `programs.json` and the selector map in `stream.h`. The reference export for this build is the one at revision `3501db60815594a25d4e196962a5af73b5f5d44c`. The importer pins the complete bank and selector map by SHA-256 and writes `~/.cache/modwerk-local/dt2/midiverb-bank.json`. Set `MODWERK_MIDIVERB_BANK` to choose a different location for both the import and build. The package comparison test imports the pinned reference into a temporary directory and never touches this cache.

The package builder uses only that private input and the Digitakt II sources. It creates a temporary header and includes the packed programs in the USB package. Only the comparison tests load the Octatrack reference model. Keep the bank, header and complete package outside Git.

## Publishing the Digitakt II module

The owner confirmed distribution permission for the 225 programs in this Digitakt II package.
The engine licence stays separate. The public `.mwre` is a non-installable engine export.
Its linker layout reserves the program arrays and the export removes them entirely.
The ordinary `.mwrm` build always needs the verified private bank.

After regenerating the module exports, run `node scripts/digitakt-ii-midiverb-publish.mjs`.
It compares the complete USB build to the pin in `src/engine/elektron/dt2-midiverb.ts`
and its engine to the public export. The owner adds `--publish` to upload the complete
package to the private hosted bucket and verify the download before merging.
Sync checks both digests before touching the unit and uses the full digest for updates.
