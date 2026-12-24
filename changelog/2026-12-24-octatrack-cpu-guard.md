Improvement: the Octatrack CPU guard drops fewer notes and wastes less of the unit's time. Ships with the next base.
- A note start the guard has to drop now plays one audio frame (0.4 ms) later instead of being lost. One heavy step a bar no longer makes a frame run late in every bar, and STOP no longer brings a stream of retries.
- Going back to a pattern that already played fine no longer silences its machines for four seconds. Picks are no longer refused because of what the last project played, trigs you have since cleared, or an installed module that no track uses.
- The guard and the base's track handling do less work in each audio frame, most of all with eight FLEX tracks. Counted in an emulator, not timed on an Octatrack.
