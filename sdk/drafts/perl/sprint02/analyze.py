"""Compare the DSP traces and the de-rotated ESAI MAIN channels independently."""
import argparse
import hashlib
import json
from pathlib import Path
import re

import numpy as np
from scipy.io import wavfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("run", type=Path)
parser.add_argument("out", type=Path)
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
names = ("native", "unity", "drybase", "dormant")
prefix = {name: args.run/("live-" + name) for name in names}
trace = {k: np.fromfile(str(v)+".trace", "<i4").reshape(-1,40) for k,v in prefix.items()}
audio = {}
report = {"tracks": {}, "runs": {}}

def stage(name, track, number):
    rows = trace[name]
    return rows[(rows[:,2] == track-1) & (rows[:,3] == number),8:].reshape(-1,2)

for name, path in prefix.items():
    rate, slots = wavfile.read(str(path)+"_core0.wav")
    assert rate == 44100 and slots.shape[1] == 8
    audio[name] = slots[:,2:4] >> 8  # scipy left-justifies PCM24 in int32
    clock = [int.from_bytes(Path(f"{path}-{frame}.clock").read_bytes(), "big") for frame in (100,4400)]
    log = path.with_suffix(".log").read_text()
    report["runs"][name] = dict(clock=clock, delta_samples=clock[1]-clock[0],
                                transport_reported_playing="sequencer  : playing bank 0 pattern 0" in log,
                                transport_start_esai=int(re.findall(r"transport start at frame (\d+)",log)[-1]),
                                wav_frames=len(slots), main_peak=int(np.max(np.abs(audio[name]))),
                                wav_sha256=hashlib.sha256(Path(str(path)+"_core0.wav").read_bytes()).hexdigest())
assert all(r["delta_samples"] == (4400-100)*16 and r["transport_reported_playing"] for r in report["runs"].values())
assert all(r["main_peak"] > 0 for r in report["runs"].values())
assert np.array_equal(trace["native"][:,:8], trace["unity"][:,:8])
for track in range(1,9):
    before = stage("native",track,0)
    signal = stage("native",track,2)
    ref = stage("unity",track,2)
    assert np.array_equal(stage("unity",track,0), before)
    assert np.array_equal(ref, before)
    expected = before >> 1 if track in (3,5) else before
    assert np.array_equal(expected, signal)
    assert np.array_equal(signal, stage("native",track,3))
    rows = trace["native"][trace["native"][:,2] == track-1]
    assert set(rows[:,6]) == {0}
    assert set(rows[:,1]) == {int(track <= 4)}
    result = dict(core=int(track <= 4), stereo_frames=len(signal), peak_before=int(np.abs(ref).max()),
                  word_mismatches=int(np.count_nonzero(expected != signal)))
    if track in (3,5):
        rms = np.sqrt(np.mean(signal.astype(float)**2,axis=0)/np.mean(ref.astype(float)**2,axis=0))
        assert len(signal) >= 22050 and np.all(np.abs(rms - 0.5) < 1e-5)
        result["gain_db_LR"] = (20*np.log10(rms)).tolist()
    report["tracks"][str(track)] = result

# Preserve native absolute levels in two matching stereo excerpts, T3 then T5.
for name in ("native", "unity"):
    excerpt = np.concatenate([stage(name,t,2)[-22050:] for t in (3,5)])
    wavfile.write(args.out/(name+"-pre-fx.wav"),44100,(excerpt * 256).astype(np.int32))
    wavfile.write(args.out/(name+"-main.wav"),44100,(audio[name][-44100:] * 256).astype(np.int32))
steps = {str(f): list((args.run/f"step{f}").read_bytes()) for f in (100,1200,4400)}
assert all(len(value) == 8 for value in steps.values())
assert all(steps["100"][t] < steps["1200"][t] < steps["4400"][t] for t in range(8))
report["audio_playhead"] = steps
common = min(len(audio["drybase"]), len(audio["dormant"]))
difference = audio["drybase"][:common] != audio["dormant"][:common]
report["dormant_common_frames"] = common
report["dormant_common_unequal_main_words"] = int(np.count_nonzero(difference))
report["main_dormant_equals_stock"] = np.array_equal(audio["dormant"], audio["drybase"])
report["main_half_equals_unity"] = np.array_equal(audio["native"], audio["unity"])
report["main_unity_equals_stock"] = np.array_equal(audio["unity"], audio["drybase"])

# Project each uniquely tagged tone onto sine and cosine on the same MAIN frames.
def magnitude(pcm, freq):
    signal = pcm[-44100:].astype(float)
    n = np.arange(len(signal))
    return abs(np.exp(-2j*np.pi*freq*n/44100) @ signal) / len(n)

for t in range(1,9):
    gains = []
    for channel,hz in enumerate((200+t*100,250+t*100)):
        x = magnitude(audio["unity"][:,channel], hz)
        y = magnitude(audio["native"][:,channel], hz)
        gains.append(float(20*np.log10(y/x)) if min(x,y)>0 else None)
    if t in (3,5):
        assert all(g is not None and abs(g + 6.0206) < 0.05 for g in gains)
    report["tracks"][str(t)]["main_tone_ratio_db_LR"] = gains
(args.out/"measurements.json").write_text(json.dumps(report, indent=2, allow_nan=False)+"\n")
