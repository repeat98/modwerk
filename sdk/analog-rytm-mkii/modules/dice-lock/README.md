# Dice Lock

Random movement that rides on your knob. An Analog Rytm MKII mod by @chevyone, version 0.1.0-experimental, for OS 1.74.

## In one breath

Hold any knob on a sound page and turn LEVEL. Turn right for steps that jump, left for steps that glide. The further you turn, the wider it swings around the knob.

While you hold, it keeps rolling, a new bar every time. Let go when you hear one you like and it stays. Then play the knob as usual: the movement follows it.

On TUN the notes keep to the pattern's PAD SCALE. It's all normal p-locks in your pattern.

![The DICE LOCK window on FLTR's frequency: four squares to the right, STEPPED.](media/window-stepped.png)

## Controls

| Do this | And |
| --- | --- |
| Hold a knob + turn LEVEL | Right: STEPPED. Left: SMOOTH. Centre: off. |
| Let go of the knob | Keeps the bar you hear. |
| NO while holding | Undo this hold. |
| YES + press the knob | Roll again at the same depth. |
| NO + press the knob | Take DICE LOCK off: the locks you had before come back. |

Works on the SRC, SMPL, FLTR, AMP and LFO pages. Up to eight parameters keep their own dice at once, each following its own knob.

## Try it

1. Play a pattern with a synth sound and open FLTR.
2. Hold the cutoff knob and turn LEVEL a few clicks right. The cutoff jumps on every step.
3. Keep holding until a bar grabs you, then let go.
4. Turn the cutoff knob: the whole movement moves with it.
5. Set TRACK menu > PAD SCALE to a scale. On SRC, hold TUN and turn LEVEL left: a melody that glides, always in the scale.
6. Back on FLTR, hold YES and press the cutoff knob for new dice. Hold NO and press it to take them away.

![DICE LOCK on TUN.](media/window-tun.png)

## Good to know

- LEVEL moves two clicks a square, and the centre takes four to leave, so it's easy to find again.
- On TUN the notes are counted from the knob's middle with the trig playing its own note, so a trig with a note of its own can land outside the scale. CHROMATIC uses every semitone.
- SMOOTH uses the step's parameter slide, so every locked parameter on that track glides on those steps.
- DICE LOCK fills every step with a lock, adding lock trigs on empty steps. If the pattern's lock memory runs out, the window says LOCK MEM FULL!
- After a power cycle or a pattern change the locks stay, but they no longer follow the knob, and YES and NO + knob no longer reach them. A ninth parameter takes the slot of the oldest, whose locks stay but stop following.
- Tried on 16-step patterns so far.
