# Analog Rytm MKII: the release bases' runtime loader on a unit — 22 December 2026

The three release bases that carry the loader again (repeat98/modwerk#2557, sources and packages at 960140eb4), checked on Nathaniel Pavel's Analog Rytm MKII, OS 1.74, in a scratch project. Each release package was linked alone on stock 1.74 and RAM-booted from the unit's flashed development base; a power cycle came between images and after the last one, which brought the flashed build back.

| Variant | Package (SHA-256) | Image (SHA-256) | Set identity |
| --- | --- | --- | --- |
| send-bus | `644850ab99e96558a9c4af8e8a4a8d78032b048424e60e8b48e0115bbd7b3bf4` | `ae4fbbb0c1778415173864d55ef04b0ee053b762c81d94a0f184d9e778173849` | `9a0f5754`, 75,080 B |
| voices | `10094e43155d3065625385394b67e425c08c9a91710348f7c9cbc98e3ce2aea2` | `e4d08acfc02224ce50075c32f4bf0fa04d4a80903dbc39edcfbc0c2409008d54` | `14713b85`, 58,136 B |
| plain | `8c2aecf98010aeb3cef8a7384a363a03dc68f331014799a7c80cd75ca27238ec` | `858fde5b6f98403a989a6ea716cf5f172003dd342ac767912d7c524775c2dc72` | `4581e597`, 53,768 B |

All three images booted in the emulator and answered first. The unit steps were run by the agent over the link with the sequencer stopped; "seen" below is what Nathaniel Pavel saw on the unit's screen.

## Passed on all three variants

- The boot named the linked set identity and an empty pool of 65,536 B.
- `rytm_link.py test` with `elekloader/examples/hello.c` restored the starting set.
- A trial listed the module live; its rollback removed it.
- An accepted module (the protocol's ACCEPT, which the tools no longer offer) was still listed 20 s later without a transfer request.
- The removal of that active module on trial left no live module; its rollback listed it again. `rytm_link.py test-remove` then restored the set as well.

## Send-bus only

- **An active module with input, removed and restored.** A test module, not committed: `examples/sited.c`'s stock-code site and moving block, plus bars that grow with key presses and knob turns. Seen: the block moving and both bars growing. After its removal on trial and the rollback, with no reinstall: all three still working.
- **USB cable pulled mid-transfer.** With a 6,144-byte transfer open and one of three chunks sent, the cable was pulled and plugged back. Checked 42 s after the link dropped: phase normal, the same live module, pool and set identity as before the transfer.

## Not run

- A removal while a pattern plays (the loader should refuse it), a cable pull during a trial, and a trial lapsing by itself.
- A screen observation or a cable pull on the voices and plain variants.
- The developer MCP's device tools, the site's page, and the audio load with a module live.
