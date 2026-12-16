# Octatrack effect order in Sync, 16 December 2026

When several effects arrive together, the loader chooses their numbers in order. An earlier effect can take the only number a later effect accepts. A large set can therefore be refused as full with plenty of free numbers. Base 0.8.6 can also stall during activation if the project map gives two rows the same number, as in [#2990](https://github.com/repeat98/modwerk/issues/2990).

The site now sends new effects with fixed numbers first, then effects with the default assignments used by the base, then the remaining new effects. Within each group the order stays the same. Updates, removals, machines and USB Audio keep their positions. An installed effect can still own the number. The site cannot see a project's custom assignments.

## Checks

- The planner regression uses released packages, including Tape Echo, BBD, VCA160 and E-Verb. It checks the payload order with a removal and an update in the same offer, and that every addition stays a new install. Since [#3037](https://github.com/repeat98/modwerk/pull/3037) the site sends no Undo packages, so the regression no longer checks them.
- Using the eight effects in the order from #2990, a host simulation of the 0.8.6 loader with the default project map stopped after publishing five. With the new planner it published eight and Undo returned to the starting inventory. Only the order changed in the planner. The simulation used synthetic effect descriptors and omitted non-effects.
- A second simulation with a flexible effect taking 15 before Tape Echo refused the set as full. Sending Tape Echo first let both load. A prior owner of 15 still blocked the addition.

These checks cover the site and host loader. They do not establish which assignments were on the reporting unit or qualify audio, card persistence or USB behaviour on hardware.

## Review, 19 December 2026

What the change cannot do, from the loader's choice in `sdk/machines/octatrack/elekloader/dsp.c` (`choose`, `free_for`):

- An installed effect never moves. An update keeps its number, and the planner leaves updates in place.
- An effect the project's map already names gets that number in any order, because no other module may take it.
- A flexible effect takes any free number, so only the count of free numbers decides whether it loads, not the order.
- An effect with a fixed number only moves earlier, behind fewer of the other rows. If the old order loaded it, the new order does too.

So a set the loader admits today is still admitted, and no saved effect slot changes. Only a new, flexible effect that the current project does not name yet can get a different free number than before. Nothing refers to that number until the musician uses it. The site also builds card files with this planner, so a new card file uses the same order. Whether a different order could cause a new 0.8.6 activation stall was checked only by the simulation above, for the #2990 order.

A replay of the shared sync records through the new order, counts only: 1,470 recorded syncs, 1,068 kept and 53 refused as full. The new order differs for 228 kept syncs and 25 refused ones. In 24 of the 25, a fixed or default effect came after a flexible new one. The records do not show the unit's installed effects or project map, so they cannot say whether those 24 would have loaded. The installed set was taken from the previous kept sync where there was one (1,039 syncs), otherwise every effect in the payload counted as new. 2,148 of 13,124 payload rows matched no published package, such as removal packages and USB Audio with its routing, and stayed in place.

Not tested on a unit.
