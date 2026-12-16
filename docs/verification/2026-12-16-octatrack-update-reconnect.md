# Octatrack base update waiting at Restart

An MKII on OS 1.40C started 0.8.7 in RAM during a USB update from 0.8.5. At 38% the browser was waiting for the USB connection needed to send the container for saving. The host could not give the unit a USB address and stopped trying. A power cycle brought back 0.8.5. The next update reconnected, the active digest matched the 0.8.7 container and all eight modules were restored.

When the unit looks ready at Restart, compare the host’s USB device list with the browser’s connection events. An absent device cannot be opened by a browser retry. Seeing the target version on the unit alone does not confirm a save. Only follow the power prompt when the updater explicitly shows it. Keep power on throughout Save.

The dialog change distinguishes the USB wait from startup and the temporary version from a verified save. It leaves the update sequence, timeouts and power prompts in place. The regression uses a simulated link. The cause of the failed USB addressing remains open.
