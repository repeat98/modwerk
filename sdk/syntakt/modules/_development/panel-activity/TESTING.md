# Panel Activity MWP1 test record

## Size

| Item | Bytes |
| --- | ---: |
| MAIN image | 260 |
| BSS | 4 |
| Resident total | 264 |
| Per-module resident budget | 320 |
| MWRM package | 340 |
| Saved record, including the module set | 432 |

The saved record fits in one 512-byte +Drive sector. The shared runtime pool
is 2,048 bytes and the upload and saved-set staging buffers are 1,024 bytes each.

Build MWP1 was made from official OS 1.42 with m68k-elf GCC 13.2.0.

| Artifact | SHA-256 |
| --- | --- |
| Install SysEx | `67d097ae805e0a313e6b160e3fb17e58357995a1422793f0010ed7dfd9e867e1` |
| Resident base identity | `ad278afcbaf40400856408052093f113b7f21be6ffbb25fc65c933f4838a0443` |
| Panel Activity MWRM | `790f2e1d7cbb610bee50301c8cca6a720bc29794a3df613f067784f203e9828c` |

## Observations

The linked OS 1.42 MAIN image ran in Unicorn. The drawing test executed the
stock rectangle routine on a 128×64 framebuffer. The USB and +Drive fixture
passed a real upload through the loader and reused the written sectors across
simulated restarts.

| Case | Emulation result |
| --- | --- |
| Key and encoder with the module active | Stock handlers received both inputs. A key drew the square and an encoder drew the bar. |
| Drawing after the pulse expires | The framebuffer returned to the stock pixels. |
| Undo while a mark is visible | The base requested a redraw. The stock pixels returned and the Trial left the saved set untouched. |
| Changed package | The loader refused the upload and performed no writes. |
| Keep, then restart | The first reserved slot was written. Generation 1 loaded at restart and drew on the next encoder event. |
| Clear, then restart | The second reserved slot was written. Generation 2 loaded an empty set and encoder input produced no mark. |

## Syntakt unit report

The submitter ran the [private test](README.md#private-syntakt-test) over
Windows USB MIDI. Source revision `03bb2e388a914ab62940378b91d938ea6b413d7d`
reproduces the MWP1 SysEx and package hashes above.

| Case | Result |
| --- | --- |
| Initial status | MWP1 reported `phase: normal`, `restore: 1`, generation 0 and zero ticks. |
| Trial and automatic Undo | Trial ran for 626 UI ticks and reported `draw`, `key` and `encoder` as true. Undo left generation 0 and `keepPending: false`. |
| Keep and power cycle | Keep saved generation 1. After restart the unit reported `phase: normal`, `restore: 0`, generation 1, 397 ticks and `draw: true`. |
| Clear and power cycle | Clear saved generation 2. After restart the unit reported `phase: normal`, `restore: 0`, generation 2, zero ticks and all three hook flags false. |
| Stock recovery | The submitter reported returning to official OS 1.42 without problems. |

The unit report contains the CLI readings. The visual marks, stock control
response and audio during Trial still need the submitter's observations.
