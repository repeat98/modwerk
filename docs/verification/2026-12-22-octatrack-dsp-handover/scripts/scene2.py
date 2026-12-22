# C04 as a scratch pattern: T1-T8 trigs 1 5 9 13; 5 PTCH up, 9 RATE reversed, 13 PTCH down. Checks masks and locks. Unsaved. Run from q-fmcx.
import subprocess,re,sys
P=0x40218860+3*0x8ed8
def do(q):
    r=subprocess.run(['node','scripts/device.mjs','do',q,'--socket','/tmp/modwerk-share.sock'],capture_output=True,text=True).stdout
    return r
def mem(a,n):
    o=b''
    while n:
        k=min(1000,n); o+=bytes.fromhex(re.findall(r'^[0-9a-f]{2,}$',do('mem:0x%x:%d'%(a,k)),re.M)[-1]); a+=k; n-=k
    return o
mask=lambda t:int.from_bytes(mem(P+0x91a*(t-1)+6,2),'big')
do('STOP w300 NO w200 NO w200 PATTERN+TRIG4 w1300 T1 w200 SRC w300')
m=mask(1); do('TRIG2 w250'); 
if mask(1)==m: do('REC w400 TRIG2 w250')
assert mask(1)!=m,'no record mode'; do('TRIG2 w250'); assert mask(1)==m
for t in range(1,9):
    do('T%d w250'%t); have=mask(t); want=[(1,0),(5,4),(9,8),(13,12)]
    q=''.join('TRIG%d w90 '%n for n,b in want if not have>>b&1); 
    if q: do(q)
    assert mask(t)==0x1111,(t,hex(mask(t)))
    do('+TRIG5 w300 encA+60 w80 encA+60 w80 encA+60 w80 encA+60 w200 -TRIG5 w150 +TRIG9 w300 encD-60 w80 encD-60 w80 encD-60 w80 encD-60 w200 -TRIG9 w150 +TRIG13 w300 encA-60 w80 encA-60 w80 encA-60 w80 encA-60 w200 -TRIG13 w150')
    d=mem(P+0x91a*(t-1),0x91a); print(t,hex(mask(t)),[d[i] for i in (217,348,473)],flush=True)
do('REC w400 T1 w200')
