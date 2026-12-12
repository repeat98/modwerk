"""Verify the reached stage from passive snapshots. A missing write fails --delivery."""
import argparse
import json
from pathlib import Path

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument("events",type=Path)
parser.add_argument("--delivery",action="store_true")
args=parser.parse_args()
events=json.loads(args.events.read_text())
assert all(s["fx"]==[0]*16 for s in events.values())
for track, opening in ((3,0),(5,1)):
    before=events[f"T{track} down"]["boxes"]
    after=events[f"T{track} release"]["boxes"]
    assert before[track-1][0]==0 and after[track-1][0]==1
    seq, sample, frames, target, direction, mode, curve=after[track-1]
    assert (frames,target,direction,mode,curve)==(441000,track-1,opening,0,0)
    assert all(a==b for i,(a,b) in enumerate(zip(before,after)) if i!=track-1)
    assert events[f"T{track} push turn release"]["boxes"]==after
    print(f"PASS_EMULATOR release T{track} sample={sample} sequence={seq}")
if args.delivery:
    cores=events[next(reversed(events))]["cores"]
    for c,core in enumerate(cores):
        expected=[0]*24
        expected_ack=[0]*4
        track=3 if c else 5
        seq,sample,frames,target,opening,mode,curve=events[f"T{track} release"]["boxes"][track-1]
        local=target%4
        expected[6*local:6*local+6]=[target,opening | mode<<8 | curve<<16,frames,sample&0xffffff,sample>>24,seq]
        expected_ack[local]=seq
        assert core["words"]==expected and core["ack"]==expected_ack,(c,core)
        print(f"PASS_EMULATOR P mailbox T{track} DSP {'AB'[c]}")
