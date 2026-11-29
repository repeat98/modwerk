Octatrack base: a module pick right after a pattern change gets the same answer every time.

- Right after you change patterns, the CPU check used to count the last few seconds of the pattern before. A pick could say CPU FULL and go through a minute later on the same pattern. It now goes by the pattern you are on.
- While PATTERN IS BUSY has a module machine paused, the base misread how busy the pattern was, so the pause could lift and come back every few seconds. It now counts what a paused machine still costs, and pauses the one whose pause frees the most first.
