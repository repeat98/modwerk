. $HOME/.cache/modwerk-local/ot/q-hold/env.sh; set -e
tree=$R/trial; git clone -q --local --single-branch $W $tree; ln -s $W/node_modules $tree/node_modules; cd $tree
npm run prepare > /dev/null
nice -n 10 python3 -B $R/recapture.py $R --dev
nice -n 10 python3 -B - <<'P'
import sys,json,hashlib,os,subprocess
from pathlib import Path
sys.path.insert(0,'sdk/machines/octatrack/module-adapters')
from base_bound import build
out=Path(os.environ['R']); kit=Path(os.environ['KIT']); b=json.loads((out/'binding.json').read_text())
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
rel=json.loads(Path('src/engine/assets/octatrack-module-packages.json').read_text())['packages']; relbind=json.loads((Path(os.environ['W'])/'sdk/machines/octatrack/base-binding.json').read_text())
bound=[r for r in rel if r.get('requiredBase')==relbind['identity']]; got={}
for r in bound:
    m=r['id']; data,identity=build(m,kit,out/(m+'-work'),binding=b); assert identity==b['identity']
    (out/(m+'.mwrm')).write_bytes(data); got[m]=sha(out/(m+'.mwrm'))
main=(out/'release/NOT_FLASH_CANDIDATE.bin')
free=lambda n: 851712-n
pair=dict(base=b['identity'],version='0.8.11',packages=got,ramOnly=True,commit=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
 image=dict(path='base/NOT_FLASH_CANDIDATE.bin',sha256=sha(out/'base/NOT_FLASH_CANDIDATE.bin'),bytes=(out/'base/NOT_FLASH_CANDIDATE.bin').stat().st_size,mainSha256=sha(out/'base/MAIN.raw')),
 release=dict(base=relbind['identity'],image=dict(path='release/NOT_FLASH_CANDIDATE.bin',sha256=sha(main),bytes=main.stat().st_size,mainSha256=sha(out/'release/MAIN.raw')),freeFlashBytes=5880,
  packages={r['id']:r['sha256'] for r in bound},unbound={r['id']:dict(version=r['version'],sha256=r['sha256']) for r in rel if r['id'] in ('amiga','synth','cx-osc','grain','miniverb','tapeecho','euclid')}))
(out/'pair.json').write_text(json.dumps(pair,indent=1)+'\n'); print(json.dumps(pair,indent=1))
P
