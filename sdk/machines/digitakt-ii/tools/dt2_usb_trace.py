# SPDX-License-Identifier: GPL-3.0-or-later
"""Host timings for one audio observation. Never add requests to the measured link."""
from collections import deque
from contextlib import contextmanager
import json
import math
import time

import dt2_link as link


class Trace:
    def __init__(self):
        self.origin = time.monotonic_ns()
        self.start_ms = time.time_ns() // 1_000_000
        self.events = deque(maxlen=48)
        self.requests = 0
        self.identities = deque(maxlen=32)
        self.last = None
        self.frames = 0
        self.audio = {}
        self.max_gap = 0
        self.first_warning = None
        # The recorder delivers 2048 frames per callback. Keep about 11 s
        # of timing on a long take, even if MIDI goes quiet.
        self.blocks = deque(maxlen=256)
        self.reply_us = None
        self.shortest = None

    def now(self):
        return (time.monotonic_ns() - self.origin) // 1000

    def midi(self, phase, command, seq, status=None, received=None):
        if phase == 'send':
            self.requests += 1
        event = dict(us=self.now(), phase=phase, command=command, seq=seq)
        if phase == 'reply':
            self.reply_us = event['us']
        elif phase == 'send' and self.reply_us is not None:
            wait = event['us'] - self.reply_us
            event['afterReplyUs'] = wait
            if 'started' in self.audio and 'stopRequested' not in self.audio and self.reply_us >= self.audio['started']:
                if self.shortest is None or wait < self.shortest:
                    self.shortest = wait
            self.reply_us = None
        if status is not None:
            event['status'] = status
        if received is not None:
            # The counter also includes requests from other clients. A reset
            # or a lost request makes subtraction ambiguous. Keep both counts.
            item = dict(us=event['us'], sent=self.requests, received=received)
            if self.identities:
                last = self.identities[-1]
                item['unaccounted'] = received - last['received'] - (self.requests - last['sent'])
            self.identities.append(item)
        self.events.append(event)

    def callback(self, frames, warning, timing=None):
        # No file or MIDI access here. Only the audio thread updates these.
        now = self.now()
        if self.last is not None:
            self.max_gap = max(self.max_gap, now - self.last)
        if warning and self.first_warning is None:
            self.first_warning = now
        # PortAudio and the trace have different clock origins. Use only a
        # difference on the stream clock. A callback may deliver old samples.
        block = dict(frame=self.frames, frames=frames, deliveredUs=now)
        adc = getattr(timing, 'inputBufferAdcTime', None)
        current = getattr(timing, 'currentTime', None)
        if adc and current and math.isfinite(adc) and math.isfinite(current) and 0 <= current - adc < 10:
            block['estimatedInputUs'] = now - round((current - adc) * 1_000_000)
        self.blocks.append(block)
        self.last = now
        self.frames += frames

    def mark(self, phase):
        event = dict(us=self.now(), phase=phase, lastInputUs=self.last, frames=self.frames)
        self.audio[phase] = event['us']  # Keep opening times even after a long soak.
        self.events.append(event)

    def report(self):
        return dict(startUnixMs=self.start_ms, audioUs=self.audio, requests=self.requests,
                    identities=list(self.identities), inputBlocks=list(self.blocks),
                    shortestAudioReplyGapUs=self.shortest,
                    events=list(self.events), lastInputUs=self.last, inputFrames=self.frames,
                    maxCallbackGapUs=self.max_gap, firstWarningUs=self.first_warning)


@contextmanager
def observe(path):
    # Exclusive creation before any interaction. Never replace an earlier run.
    with path.open('x') as out:
        trace = Trace()
        token = link.exchange_observer.set(trace.midi)
        failure = None
        try:
            yield trace
        except BaseException as exc:
            failure = type(exc).__name__
            raise
        finally:
            link.exchange_observer.reset(token)
            json.dump(dict(trace.report(), failure=failure), out)
