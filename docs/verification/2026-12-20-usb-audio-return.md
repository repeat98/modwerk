# USB Audio reconnect during Octatrack sync

On Windows with bases 0.8.8 and 0.8.9, some USB Audio syncs disconnected during the final step and came back about 23 seconds later with the previous set still active. The timing fits the base’s 20-second wait for the first vendor request after USB comes back (`UF_LEASE` in `usb_function.c`). It does not show whether Windows exposed the interface during that wait.

On the site at `69c55d801`, suppressing the browser’s connect event left the page waiting even when WebUSB could list the returning unit. With the fix, the page finds a single previously paired Octatrack or lets the player select it. It checks the original transfer before saving.

With the fake USB link and the published packages for base 0.8.9, both adding USB Audio to Analog BD and adding the pair together kept the trial after a missed event. Each staged one upload. The link tests also cover an expired trial, two Octatracks, a different transaction and an unresponsive device list.

Hardware and Windows enumeration remain unverified. To distinguish an unreported browser event from a missing interface, compare the time Windows exposes the vendor interface with the browser’s paired-device list and the end of the trial on the same sync.
