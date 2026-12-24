Improvement: the Octatrack CPU guard drops fewer notes and wastes less of the unit's time. Ships with the next base.
- A note start the guard has to drop now plays late instead of being lost: mostly 0.4 to 3 ms, more under a lasting overload. A bar's heavy step makes fewer frames run late, and STOP no longer brings a stream of retries.
- Going back to a pattern that already played fine no longer silences its machines for four seconds. Picks are no longer refused because of what the last project played, trigs you have since cleared, or an installed module that no track uses.
- The guard and the base's track handling do less work in each audio frame, most of all with eight FLEX tracks. Counted in an emulator, not timed on an Octatrack.
- Two new messages show on the Octatrack for three seconds. CPU IS BUSY, SOUND GAPS ON names the tracks that keep losing sound. MACHINES OFF, UNTIL STOP says the guard has silenced the module machines. Neither changes what the guard does.
