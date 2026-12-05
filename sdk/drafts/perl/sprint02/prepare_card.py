"""Stage the sprint 01 eight-Flex signature project with native FX1/FX2 NONE."""
import argparse
from pathlib import Path
import sys
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("project", type=Path)
parser.add_argument("card", type=Path)
args = parser.parse_args()
tools = Path(__file__).resolve().parents[3] / "octabam/tools"
sys.path.extend([str(tools / "emu"), str(tools / "hw")])
import emu_card
import ot_project as ot

with tempfile.TemporaryDirectory() as work:
    dry = Path(work)/"dry"
    ot.make_clean_project(args.project, dry)
    for path in dry.glob("bank*.*"):
        if path.suffix not in (".strd",".work"):
            continue
        data = bytearray(path.read_bytes())
        for part in range(ot.NPARTS_ALL):
            first = ot.PART_BASE + part*ot.PART_STRIDE + ot.FX2_OFF
            data[first:first+8] = bytes(8)
        data[-2:] = (sum(data[16:-2]) & 65535).to_bytes(2,"big")
        path.write_bytes(data)
    audio = [f"{p}:{p.relative_to(dry)}" for p in (dry/"AUDIO").rglob("*.wav")]
    if len(audio) != 8:
        raise ValueError("Expected the eight-stem signature project")
    card,_ = emu_card.stage_project(dry,"PERL","SIGNAL",tree=Path(work)/"stage",audio=audio)
    with args.card.open("xb") as target:
        target.write(card)
