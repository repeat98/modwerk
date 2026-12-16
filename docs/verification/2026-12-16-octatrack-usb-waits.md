# Octatrack USB waits in the diagnostics summary, 16 December 2026

A tester’s Octatrack on 0.8.6 stopped ticking until restart. The last keys suggested an OS reflash, yet all four samples (5, 6, 7 and 8 seconds) placed the processor in the same level 4 USB interrupt wait. A synthetic log with those conditions counted zero freezes. It now counts one.

On OS 1.40C the loop at `0x4001d06e` waits for a mass storage reply slot to become inactive. A host can poll this interface outside disk mode. The loop at `0x4001d6d8` waits for the endpoint flush during bus reset. These waits have different causes to investigate. The [November reset fix](2026-11-26-octatrack-base-0-8-3.md) already retires the reply slots after a reset.

The summary gives all four samples in one such loop precedence over key history. A confirmed change of base still takes precedence, and incomplete or mixed samples leave the menu heuristic alone. The wait identifies where execution stopped. It cannot tell us whether the host was still reading, the bus suspended, or a reply was left pending.

To distinguish these cases, reproduce on a unit while recording the host’s USB traffic, reset and suspend timing, and the active reply slot. Check both playback and disk mode. No change to device code or recovery behaviour in this investigation.
