import sys; sys.path.insert(0,'$HOME/coding/modwerk-worktrees/q-base11/scripts')
import importlib.util,numpy as np
sp=importlib.util.spec_from_file_location('c','$HOME/coding/modwerk-worktrees/q-base11/scripts/octatrack-clicks.py'); m=importlib.util.module_from_spec(sp); sp.loader.exec_module(m)
for f in sys.argv[1:]:
    x,r=m.read(f); print(f.split('/')[-1],x.shape,r,'peak',np.abs(x).max(0).round(4),'rms',np.sqrt((x**2).mean(0)).round(5))
