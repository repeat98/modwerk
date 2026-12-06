The 128-entry FX chooser tables can contain nonzero stock placeholder descriptors outside the development MEM windows. The qualification script used to read every nonzero descriptor's label, and `device pick` did the same while resolving a name. Both aborted before testing the requested effect.

Read labels only from descriptors inside the development MEM windows. Keep the table's zero terminator as the end of the list. This lets a named module effect or a readable stock row be selected without treating an unreadable placeholder as a test failure.

Observed in an offline Ghost Cut emulator procedure: the trial installed, then qualification read `0x40d4c8a9` from a placeholder and stopped. The same address later stopped `pick:T1:FX2:DELAY` while restoring the previous effect. This is a tooling fix; the emulator's 100% CPU meter still prevents a meaningful effect pick or price.
