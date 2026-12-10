Octatrack base: fewer clicks at a Part change with module machines.

- A pattern change to another Part, with notes on the new pattern's first step, could click loudly on every track for a moment when the Part held module machines such as FM Synth or Amiga. The two busy moments came right after each other, and the unit missed one frame of audio. A tester found that moving those first-step notes a hair later stopped it.
- Now the base sees the second busy moment coming and leaves a module machine's track silent for a third of a millisecond, too short to hear, so no audio frame is missed.
- Found from a tester's shared diagnostics and their workaround. Not yet heard on a unit.
