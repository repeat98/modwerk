"""Relink the development control inside the disposable checkout made by build.py."""
if not __debug__: raise RuntimeError("Enable Python assertions")
import sys,json,hashlib,subprocess,os
from pathlib import Path
out=Path(sys.argv[1]); dev=sys.argv[2:]; A=Path('sdk/machines/octatrack/module-adapters')
if dev != ['--dev'] or Path.cwd() != out.parent / 'source' or not out.is_dir() or any(out.iterdir()):
    raise SystemExit('Run build.py to create a fresh, isolated checkout and output directory')
stock,kit=os.environ['STOCK'],os.environ['KIT']
flags=[*dev,'--stock',stock,'--upstream',kit,'--dsp-loader','--usb-input','--usb-midi','--packaged-usb-audio','--site-events','--cached-modules','--table-owners',A/'table-owners.json','--resident-stock-hooks','--resident-on-demand','--stream-channel','--module-sets','--sample-editor','--part-menu','--module-ui-roots']
run=lambda *c: subprocess.run(c,check=True)
run(sys.executable,'-B',A.parent/'elekloader/build_core.py',*flags,'--output',out/'empty')
sym=out/'empty/symbols.json'
sys.path.insert(0,str(A.resolve()))
from base_bound import MACHINES
for m in MACHINES:
    if m not in json.loads((A/'machine-recipes.json').read_text())['ports']: continue
    recipe,image,lease=(out/(m+s) for s in ('-recipe.json','-controller.mwrm','-lease.json'))
    run(sys.executable,'-B','sdk/runtime/loader/build.py','--octabam-machine',m,'--stock',stock,'--upstream',kit,'--base-symbols',sym,'--capture-stock-recipe',recipe,'--lease-policy',lease,'-o',image)
    p=A/'machine-recipes.json'; r=json.loads(p.read_text()); old=r['ports'][m]; new=json.loads(recipe.read_text())
    original=json.loads((A.parent/'base-binding.json').read_text())['symbols']; linked=json.loads(sym.read_text())
    assert dict(new,imageSha256=0)==dict(old,imageSha256=0),'recipe changed'
    data=image.read_bytes(); info=json.loads(lease.read_text()); start=76+4*int.from_bytes(data[20:24],'big'); code=bytearray(data[start:start+info['imageBytes']])
    assert data[:6]==b'MWRM\0\x08' and hashlib.sha256(code).hexdigest()==new['imageSha256']
    for fn in ('begin','end'):
        n='modwerk_controller_write_'+fn; end=info[fn+'Return']
        print(n,hex(original[n]),'->',hex(linked[n]))
        assert code[end-6:end-4]==b'\x4e\xb9' and int.from_bytes(code[end-4:end],'big')==linked[n]
        code[end-4:end]=original[n].to_bytes(4,'big')
    assert hashlib.sha256(code).hexdigest()==old['imageSha256'],'more than the lease calls moved'
    print(m, ': only the two lease calls moved')
    r['ports'][m]=new; p.write_text(json.dumps(r,indent=1,ensure_ascii=False)+'\n')
if dev:   # the twin: second pass with rows, then every base-bound package against it
    sys.path.insert(0,str(A.resolve())); from base_bound import bind,build,rows
    k=Path(kit); policies=rows(sym,k,out/'trust')
    run(sys.executable,'-B',A.parent/'elekloader/build_core.py',*flags,'--output',out/'base','--controller-policies',out/'trust/controller-policies.json','--controller-layout',sym)
    b=bind(out/'base',policies); (A.parent/'base-binding.json').write_text(json.dumps(b,indent=1)+'\n'); json.dump(b,open(out/'binding.json','w'),indent=1)
    print('twin',b['identity'])
