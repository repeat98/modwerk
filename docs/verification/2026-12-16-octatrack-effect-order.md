# Octatrack effect order in Sync, 16 December 2026

When several effects arrive together, the loader chooses their numbers in order. An earlier effect can take the only number a later effect accepts. A large set can therefore be refused as full with plenty of free numbers. Base 0.8.6 can also stall during activation if the project map gives two rows the same number, as in [#2990](https://github.com/repeat98/modwerk/issues/2990).

The site now sends new effects with fixed numbers first, then effects with the default assignments used by the base, then the remaining new effects. Within each group the order stays the same. Updates, removals, machines and USB Audio keep their positions. An installed effect can still own the number. The site cannot see a project's custom assignments.

## Checks

- The planner regression uses released packages, including Tape Echo, BBD, VCA160 and E-Verb. It checks the payload order and the matching Undo for each addition, with a removal, an update and a non-effect in the same offer.
- Using the eight effects in the order from #2990, a host simulation of the 0.8.6 loader with the default project map stopped after publishing five. With the new planner it published eight and Undo returned to the starting inventory. Only the order changed in the planner. The simulation used synthetic effect descriptors and omitted non-effects.
- A second simulation with a flexible effect taking 15 before Tape Echo refused the set as full. Sending Tape Echo first let both load. A prior owner of 15 still blocked the addition.

These checks cover the site and host loader. They do not establish which assignments were on the reporting unit or qualify audio, card persistence or USB behaviour on hardware.
