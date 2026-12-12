# Short USB transfers while sending an Octatrack set, 12 December 2026

[Issue #2936](https://github.com/repeat98/modwerk/issues/2936) reports a Windows upload that failed at different offsets even with the smallest pieces. A short control transfer can leave the Octatrack reporting a refusal while the browser throws a NetworkError. The transport checked for a stall before accepting that refusal, so it could give up on the entire upload.

## What was reproduced

In a scripted USB exchange a NetworkError followed by REFUSED for the submitted sequence ended BEGIN and CHUNK immediately. Both failed before the change. With the change, each sends the same bytes under a fresh sequence. A stale refusal, no verdict and COMMIT still stop. A reply already marked pending or ready is read without resending. After the retry limit a CHUNK can still restart in smaller pieces.

The basis for the retry is the device's reply. In [vendor.c](../../sdk/runtime/upload/vendor.c), a short data stage goes to REFUSED before it can enter the queue. The counters alone cannot identify the reply the browser read.

## Limits

Host tests only. A unit was unavailable. Whether this resolves the reported Windows failure needs a USB run with short transfers and a matching refusal. It does not explain the short transfer or a failure where the device never answers. No change to the base, the activation commands or the card format.
