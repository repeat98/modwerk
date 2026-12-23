# USB Multi

A fourth USB CONFIG choice for the Digitone II, **USB MULTI/MIDI**. With it the Digitone shows up as a
class-compliant USB Audio 2.0 device with 42 inputs at 48 kHz and 24 bits, no driver needed.

| USB inputs | what |
| --- | --- |
| 1-32 | the 16 tracks as stereo pairs: track 1 on 1-2, track 2 on 3-4, and so on to track 16 on 31-32 |
| 33-34 | the main mix |
| 35-36 | the delay's return |
| 37-38 | the reverb's return |
| 39-40 | the chorus's return |
| 41-42 | the audio inputs |

USB AUDIO/MIDI stays the stock stereo mode. USB MIDI, OVERBRIDGE and audio from the computer are unchanged.

## Quick tutorial

1. Open SETTINGS (FUNC + PROJECT), then SYSTEM > USB CONFIG.
2. Choose USB MULTI/MIDI, the fourth item, and press YES. The Digitone leaves the computer and comes back with 42
   inputs.
3. In your audio app, pick the Digitone as the input device and arm the pairs you want.
4. Before an OS update, or before going back to the stock OS, pick one of Elektron's three choices again.

## How it works

The DSP already produces these 42 channels every 32-sample block: 14 arrive in the SSI0 words, 28 in the DSP's SPI
reply. Stock USB AUDIO/MIDI sends two of them (USB OUT's choice). With USB MULTI/MIDI chosen, the mod packs all 42
into a larger packet ring (15 packets of 882 bytes, 3-byte subslots) and gives the stream and the mode-5 descriptors
42 channels. The stock sender's rate estimate and restart flags are kept and used as the stock uses them; every packet
stays inside its slot whatever the rate estimate says (0.4).

The choice is stored as USB CONFIG 3. Every stock reader of USB CONFIG turns a 3 into 2, so the stock code runs USB
AUDIO/MIDI's mode as it always does; only this mod tells the two apart. Switching between USB AUDIO/MIDI and USB
MULTI/MIDI restarts USB with the stock's own stop and start, so the computer sees the device leave and come back.

The mod uses no core event. It patches nine sites of its own (`build.json`), none of them a base site.

## Changes to stock flows

- **SETTINGS > SYSTEM > USB CONFIG** gets a fourth item. The three stock items are unchanged; USB AUDIO/MIDI's
  check box is not ticked while USB MULTI/MIDI is chosen. The item exists only while the module is in the build.
- **Going back to the stock OS:** the stock OS reads a saved USB MULTI/MIDI as USB MIDI at power-on. Choosing USB
  CONFIG again there sets it right.

## Limitations

- 48 kHz and 24 bits only. All 42 inputs are always sent, whatever USB OUT is set to.
- Sending audio from the computer to the Digitone works as in USB AUDIO/MIDI (stereo).
- Not yet run on Modwerk's Digitone II base; see [TESTING.md](TESTING.md).

## Credits and licence

By naturarum, from a study of OS 1.12. First released in Digiwerk (github.com/naturarum/dn2-cfw), built there with
an elekloader fork; this folder is now its source. GPL-2.0-or-later ([LICENSE](LICENSE)).
