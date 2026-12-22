Octatrack base: a module knob with a very long range can no longer freeze the unit, and a freeze says who caused it.

- Turning a module's knob that has more than 32,768 values gave the Octatrack's knob code a step of 0, and the screen froze until a power cycle. The knob now moves 256 values a detent instead. No released module has such a knob; this closes the door before one does.
- When the screen freezes, the unit's own log now also keeps what the frozen code was doing, so a shared diagnostics record can name where it got stuck. One unit froze this way in a knob turn on 30 November, and its record could not say why.
