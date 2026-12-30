Improvement: the Octatrack base takes less of the CPU in most audio frames, with Sam Banks' shorter loops from Octabam 0.7.4. Ships with the next base.
- Trigs with parameter locks take less, most of all when several tracks trig at once.
- Scene locks take less, also with a scene muted. Many scene locks on all tracks can take slightly more than before.
- 16-bit stereo samples take less, and so does a track while none of its settings move.
- The first trigs after a change to another Part take much less, unless POLY8 is installed.
- Everything in this base together, measured on one MKII with a sample starting on all eight tracks at once: the busiest moment took 87 % of the time there is instead of 97 %, the average 44 % instead of 56 %.
