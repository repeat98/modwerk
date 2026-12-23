"""Verify the CPU and same-boot DSP comparisons from the portable timing tables."""
import csv
from collections import defaultdict
from pathlib import Path
from statistics import median

DATA = Path(__file__).resolve().parent / "data"


def rows(table):
    with (DATA / table).open(newline="") as stream:
        return list(csv.DictReader(stream))


def group(table, keys, value, count):
    groups = defaultdict(list)
    for row in rows(table):
        groups[tuple(row[k] for k in keys)].append(float(row[value]))
    if not groups or any(len(v) != count for v in groups.values()):
        raise ValueError(f"unexpected window count in {table}")
    return {key: median(series) for key, series in groups.items()}


def main():
    active = "cpu-only90/windows.csv"
    records = rows(active)
    frames = sum(int(r["Frames"]) for r in records)
    if (len(records), frames) != (77, 124282):
        raise ValueError("incomplete CPU trial")
    print(len(records), "active windows covering", frames, "frames")
    cpu = group(active, ["Case", "Note"], "Mean CPU interrupt us", 7)
    idle = group("cpu-only90/idle.csv", ["Case", "State"], "Mean CPU interrupt us", 3)
    dsp = group("fm-frame90/windows.csv", ["Build", "Package"], "CPU frame mean (us)", 7)
    pairs = [
        ("CPU FM idle", idle["FM 0.1.7 direct", "assigned"], idle["CPU FM matched", "assigned"], -13.25),
        ("CPU FM playing", cpu["FM 0.1.7 direct", "synth-active"], cpu["CPU FM matched", "synth-active"], 0.28),
        ("FM CPU to DSP", dsp["voice", "synth_release"], dsp["voice", "synth"], 24.93),
        ("Grain CPU to DSP", dsp["voice", "grain_release"], dsp["voice", "grain"], 41.05),
    ]
    for label, before, after, expected in pairs:
        print(f"{label}  {before:.2f} to {after:.2f} us  ({after - before:+.2f} us)")
        if round(after - before, 2) != expected:
            raise ValueError(f"unexpected change in {label}")


if __name__ == "__main__":
    main()
