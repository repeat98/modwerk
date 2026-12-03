# MAXSAW — test report

Version 0.1.0-experimental, OS 1.13, on Modwerk's Model:Cycles base 6ecdd4b9.

## On the author's unit (2026-12-03)

Built into the image together with Attack and Control All Config. Everything passed:

- CONTOUR brings in the sub from 0 to 127, an octave below the note.
- Hold MACHINES and press PUNCH: the sub drops another octave. Press it again and it comes back up.
- Hold MACHINES and turn CONTOUR: the display shows MaxSaw Phase. At 0 every note starts the same, with a hard attack.
- A step can lock the sub's level. The sub comes and goes between steps without a click.

An earlier build had the sub as a switch and Phase on CONTOUR. It also passed with six MAXSAW tracks with the sub on, and
after saving the project, switching the unit off and on and loading it again. Those two were not repeated with this build.
