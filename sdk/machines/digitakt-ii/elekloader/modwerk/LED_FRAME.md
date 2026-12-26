# Digitakt II final key LEDs (proposal, OS 1.17)

Use `ev_key_leds` to set a key before the stock views. Use `ev_led_frame` to propose a colour for a key already lit by the completed UI. This needs a base built with this hook. No shipped base is claimed to support it.

In the module's `build.json`, subscribe with `{"event":"ev_led_frame","fn":"paint","order":30}`. Include [mk2/led-frame.h](../../include/mk2/led-frame.h).

```c
void paint(const struct dt2_led_frame *f, struct dt2_led_colours *p)
{
    if (!f->temporary[1] && f->value[1] == 0x11)
        p->colour[1] = 4;
}
```

Each handler sees the same snapshot, indexed as `fw_led_set` (1-49), and a fresh zeroed proposal. Zero passes. The first valid proposal for each key wins, including an explicit choice of its existing colour. Linked subscriptions run first, then live packages. Each group runs in ascending order with module ID breaking ties. The runtime row holds four functions and a terminator. The linked collection uses four-byte entries terminated by a zero entry. Keep callbacks bounded, with no blocking, allocation, LED writes or retained pointers. The panel mutex is released during callbacks.

For native values `0x11`, `0x21`, `0x41` and `0x71`, choose any high nibble from 1, 2, 4 and 7. The low nibble stays 1. Layer 1 sends `0x01` for off. Leave `0x10`, other unverified combinations and all temporary indications untouched. These are observed setter arguments, not a measured brightness scale. No blanking or lighting a dark key. A module can still make two different colours look alike. Preserve distinctions such as mute versus unmute and verify each target key on a unit.

## Why this site

Static inspection of the OS 1.17 MAIN image identified in [usb-link-bindings.json](../../usb-link-bindings.json), using the Modwerk core and local instruction analysis. No external receiver code or stock data is needed in the tree.

- The UI clears at the existing site `0x400311a2`, calls early handlers, then draws stock views at `0x400311a8`. The finisher at `0x400309b6` fills unclaimed keys. The new [base site](../base.json) replaces its six-byte tail jump at `0x400309f0` with a jump to `mw_led_frame`. The SDK records the same SHA-256 guard. No module should patch this site.
- The setter at `0x400308e0` handles layer 1. Layer 2 examples occur at `0x4005d8c0`, `0x400d05a0`, `0x40085a06` and `0x4007ef7e`. The panel setter at `0x40134040` maps keys, updates the normal bank and can send immediately. The normal bank alone misses temporary indications. The group sender at `0x40133d00` selects those first.
- [led-frame.c](led-frame.c) borrows the normal bank under the same mutex as the native timeout path, calls the original flush at `0x40133da4` once and restores it before unlocking. A changed normal byte or active temporary indication wins on recheck. A stable proposal adds no dirty bit. Removing the last proposal dirties its key once on the next UI frame. With no history and no subscribers the original flush runs directly.
- OS 1.17's temporary setter at `0x40133e58` writes the colour before setting the selector. All identified timed callers supply nonzero bytes, including `0x01` for off. The timeout at `0x40133dd6` clears the selector, sends the normal colour and leaves the temporary byte dormant. The sender ignores that byte while inactive.
- Under the panel lock, the base saves and clears just the dormant byte of each recoloured key. A new nonzero byte means stock used it again, even if two identical pulses each fit between frames. Refresh once on the next UI frame. On removal restore the saved byte only if still inactive and untouched. Never modify selectors, timers or selected temporary bytes. The timeout packet itself remains native, so check for visible flashes on hardware. A custom zero-byte pulse is indistinguishable from no pulse. Recheck this contract for other OS versions.

## Lifetime and checks

SDK event position 11 and [runtime index 11](../../events.json) are independent. For example, SDK 7 is the early key event while runtime 7 is the project archive. The package builder omits trailing unused words. Older loaders refuse a package needing word 11. Regenerate with `python3 sdk/machines/digitakt-ii/events.py --write`.

The generated wrapper holds its return PC inside the loader's dispatch range through the runtime walk. The pinned loader's `in_flight` refuses a row switch while a paused task holds that address. A caller can retry after dispatch. No package pointer survives the frame. Undo takes effect on the next UI frame after a successful switch.

From the repository root with host cc, Python and the reviewed ColdFire tools, run

```sh
python3 sdk/machines/digitakt-ii/events.py --check
python3 -m unittest discover -s sdk/tests -p test_dt2_led_frame.py -v
python3 scripts/machine-base.py digitakt-ii --dev --stock /private/Digitakt_II_OS1.17.syx
```

Before a unit test, run the final OS 1.17 base-only candidate through the ColdFire check with Node 24 and Python with Unicorn 2.1.4. Give it the private directory from `scripts/digitakt-ii-candidate.py`.

```sh
python3 sdk/machines/digitakt-ii/tools/check_led_image.py /private/candidate
```

The check loads the final image and its controller bytes into a CFV4E CPU. It starts at the UI tail jump with initialized RAM, executes the real handler and runtime dispatch, and checks the return stack and saved registers. It supplies two small callbacks in the runtime pool and runs the OS setter, expiry, flush and packet construction, including repeated pulses between frames. Only the mutex calls and serial transport are simulated along this path. It does not boot the OS, exercise USB loading or measure physical timing. A host test alone missed GCC 16.2 folding numeric function pointers in the panel into unreachable paths at -O2. Keep the calls bound through `fw-bindings.s`. Reject a trap or missing normal return even on the empty path.

For later [unit qualification](../../RELEASE_TESTS.md), record the installed build and SHA-256. Compare no subscriber, one USB subscriber, then linked and USB handlers on separate and overlapping keys. Check PLAY, REC, mute, trig position and PAGE while stopped and running. Watch temporary indications expire. Stop, remove the winner, undo the remaining trial and check the next frame without changing page. Reject flicker, missing or stuck status, stale callbacks, lag or audio disruption. Hardware observations remain outstanding.
