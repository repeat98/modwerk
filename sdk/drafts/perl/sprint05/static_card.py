"""Change only T3/T5 and their two sample slot types on an extracted dry test card."""
from pathlib import Path
import tempfile
import sys
repo, card, output=map(Path,sys.argv[1:])
sys.path[:0]=[str(repo/"sdk/octabam/tools"/s) for s in ("emu","hw")]
import emu_card
import ot_project as ot
with tempfile.TemporaryDirectory() as work:
    tree=Path(work)/"tree"
    emu_card.extract_image(card.read_bytes(),tree)
    project=next(tree.rglob("bank01.work")).parent
    for p in (project/"project.work",project/"project.strd"):
        data=p.read_bytes()
        for track in (3,5):
            token=f"TYPE=FLEX\r\nSLOT={track:03d}\r\n".encode()
            assert data.count(token)==1
            data=data.replace(token,token.replace(b"FLEX",b"STATIC"))
        p.write_bytes(data)
    for p in project.glob("bank*.*"):
        data=bytearray(p.read_bytes())
        for part in range(ot.NPARTS_ALL):
            base=ot.PART_BASE+part*ot.PART_STRIDE
            for t in (2,4):
                data[base+ot.MTYPE_OFF+t]=0
                data[base+ot.SLOT_OFF+t*5]=t
        data[-2:]=(sum(data[16:-2])&65535).to_bytes(2,"big")
        p.write_bytes(data)
    for track in (3,5):
        row=ot.track_map(project)[1,1][track-1]
        assert row[1]=="STATIC" and row[3].endswith(f"T{track}.wav"),row
    output.write_bytes(emu_card.build_image(str(tree)))
