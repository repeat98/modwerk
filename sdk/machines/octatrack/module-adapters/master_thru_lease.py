# SPDX-License-Identifier: GPL-3.0-or-later
"""Master Thru's controller port (machine-ports.json "controller"): nothing to port.

Its one leased write is in the module's own unit.s: mt_frame, the ev_audio_frame_prepare hook, asks for the base's
write lease in every frame while MASTER TRACK is on and writes halfword 3 of track 8's DSP record (the input modes,
tagged) only when Begin grants it. The package names the two lease entries by absolute address (the port's
"imports"), so it is bound to one base link, and machine_lease_policy.py reads the trust row's entry and both
continuations from the linked image: exactly one Begin call and one End call, both inside mt_frame. The module is
unchanged here.
"""


def port(module, sdk_root, work):
    return module
