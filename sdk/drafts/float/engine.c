// SPDX-License-Identifier: MIT
// FLOAT host reference. Q23 audio, 32-bit wrapping oscillator phases.
#include <stdint.h>
extern double sin(double), tan(double), exp2(double);

enum { PTCH, SHAP, MIX, FREQ, RES, DRFT, WAV1, WAV2, TUNE, DET, NOIS,
       GLID, ATK, DEC, SUS, REL, ENV, KEY, AMP_ATTACK, HOLD, AMP_RELEASE, AMP_DECAY, AMP_SUSTAIN, VELOCITY, COUNT };
enum { Q = 8388608, BLOCK = 16, N = 256, BANKS = 8, VOICES = 4 };
static int p[COUNT], rate;
static uint32_t random_state, serial;
static int32_t table[3][BANKS][N+1], output[128];
static double pitch[129], cutoff[128];
typedef struct {
    uint32_t phase[2], age;
    int id, note, velocity, released, stage, amp_decay, remaining;
    double key, amp, env, offset, drift, target, amp_release_step, release_step;
    int32_t low, band, gain, last, tail;
} Voice;
static Voice voices[VOICES];

static int32_t mul(int32_t x,int32_t y) { return (int32_t)(((int64_t)x*y)>>23); }
static double limit(double x,double lo,double hi) { return x<lo?lo:x>hi?hi:x; }
static uint32_t next(void) { return random_state=random_state*1664525u+1013904223u; }
static double bipolar(void) { return next()/2147483648.0-1; }
static double norm(int i) { return p[i]/127.; }
static double seconds(int i) { double t=norm(i); return p[i] ? .002+5*t*t*t : .001; }
void control(int i,int value) {
    if ((unsigned)i<COUNT) p[i]=(int)limit(value,0,i==WAV1||i==WAV2?3:127);
}
void stop(void) {
    for(int i=0;i<VOICES;i++) voices[i]=(Voice){0};
}
void init(int hz) {
    rate=hz;
    stop();
    random_state=17;
    serial=0;
    for(int i=0;i<=128;i++) {
        pitch[i]=440*exp2((i-69)/12.);
        if(i<128) cutoff[i]=tan(3.14159265359*limit(35*exp2(i/14.),0,.40*rate)/rate);
    }
    for(int i=0;i<=N;i++) {
        double a=6.28318530718*i/N, saw=0, tri=0;
        for(int b=0,h=1;b<BANKS;b++) {
            for(;h<=(1<<b);h++) {
                double s=sin(a*h)/h;
                saw-=.57*s;
                if(h&1) tri+=(h&2?-1:1)*.81*s/h;
            }
            table[0][b][i]=(int32_t)(Q*sin(a));
            table[1][b][i]=(int32_t)(Q*tri);
            table[2][b][i]=(int32_t)(Q*saw);
        }
    }
}
static void release(Voice *v) {
    if(v->released) return;
    v->released=1;
    v->amp_release_step=v->amp*BLOCK/(rate*seconds(AMP_RELEASE));
    v->release_step=v->env*BLOCK/(rate*seconds(REL));
}
void off(int id) {
    for(int i=0;i<VOICES;i++) if(voices[i].age && voices[i].id==id) release(&voices[i]);
}
int active(void) {
    int n=0;
    for(int i=0;i<VOICES;i++) n+=!!voices[i].age;
    return n;
}
int held(int id) {
    for(int i=0;i<VOICES;i++) if(voices[i].age && voices[i].id==id) return !voices[i].released;
    return 0;
}
void on(int id,int note,int velocity) {
    if(!velocity) { off(id); return; }
    Voice *v=voices, *legato=0, *same=0;
    for(int i=0;i<VOICES;i++) {
        Voice *w=voices+i;
        if(w->age && w->id==id) same=w;
        if(w->age && !w->released && (!legato || w->age>legato->age)) legato=w;
        if(!w->age || (v->age && (w->released!=v->released?w->released:w->age<v->age))) v=w;
    }
    if(same) v=same;
    double start=legato && p[GLID]?legato->key:note;
    int32_t tail=v->last;
    *v=(Voice){.age=++serial,.id=id,.note=note,.key=start,.velocity=(int)limit(velocity,1,127),
               .remaining=-1,.tail=tail};
    v->phase[0]=next();
    v->phase[1]=next();
    v->offset=bipolar();
    v->target=bipolar();
    if(p[HOLD]<127) v->remaining=1+(int)(seconds(HOLD)*rate/BLOCK);
}
static double lookup(const double *values,double i) {
    int j=(int)i;
    return values[j]+(values[j+1]-values[j])*(i-j);
}
static int32_t wave(int kind,int bank,uint32_t phase) {
    const int32_t *t=table[kind][bank]+(phase>>24);
    return t[0]+mul(t[1]-t[0],(phase>>1)&(Q-1));
}
static int32_t osc(int kind,int bank,uint32_t phase,int32_t shape) {
    if(kind==3) {
        uint32_t width=0x80000000u-(uint32_t)shape*225u;
        return (wave(2,bank,phase)-wave(2,bank,phase+width))*3/4;
    }
    int32_t x=wave(kind,bank,phase);
    return shape?x+mul(wave((kind+1)%3,bank,phase)-x,shape):x;
}
static void render(Voice *v,int32_t *out) {
    const double dt=(double)BLOCK/rate;
    double drift=norm(DRFT), variation=drift*v->offset;
    if(v->remaining>0 && !--v->remaining) release(v);
    if(v->released) {
        v->amp=limit(v->amp-v->amp_release_step,0,1);
        v->env=limit(v->env-v->release_step,0,1);
    } else {
        if(!v->amp_decay) {
            v->amp=limit(v->amp+dt/seconds(AMP_ATTACK),0,1);
            if(v->amp>=1) v->amp_decay=1;
        } else {
            double sustain=norm(AMP_SUSTAIN);
            v->amp=limit(v->amp-dt*(1-sustain)/seconds(AMP_DECAY),sustain,1);
        }
        double t=dt*(1+.08*variation);
        if(!v->stage) {
            v->env=limit(v->env+t/seconds(ATK),0,1);
            if(v->env>=1) v->stage=1;
        } else v->env=limit(v->env-t/seconds(DEC),norm(SUS),1);
    }
    if(next()<4294967296.*dt*2) v->target=bipolar();
    v->drift+=(v->target-v->drift)*dt*6;
    v->key+=(v->note-v->key)*(p[GLID]?limit(dt/seconds(GLID),0,1):1);
    uint32_t inc[2];
    int bank[2];
    for(int j=0;j<2;j++) {
        double note=v->key+(p[PTCH]-64)/5.+(j?p[TUNE]-24+(p[DET]-64)/128.:0)
                    +drift*(.08*v->offset+(j?-.18:.14)*v->drift);
        double hz=lookup(pitch,limit(note,0,127.999));
        inc[j]=(uint32_t)(hz*4294967296./rate);
        bank[j]=0;
        while(bank[j]<BANKS-1 && hz*(2<<bank[j])<rate*.47) bank[j]++;
    }
    double f=p[FREQ]+(p[ENV]-64)*v->env+norm(KEY)*(v->key-60)*14/12+variation*2;
    double g=lookup(cutoff,limit(f,0,126.999)), k=2-1.82*norm(RES);
    double a=1/(1+g*(g+k));
    int32_t a1=Q*a,a2=Q*g*a,a3=Q*g*g*a;
    int32_t mix=Q*norm(MIX), shape=Q*norm(SHAP), noise=Q*norm(NOIS)/2;
    int32_t gain=Q*v->amp*(1-norm(VELOCITY)*(1-v->velocity/127.)), step=(gain-v->gain)/BLOCK;
    for(int i=0;i<BLOCK;i++) {
        int32_t x=osc(p[WAV1],bank[0],v->phase[0],shape);
        int32_t y=osc(p[WAV2],bank[1],v->phase[1],0);
        v->phase[0]+=inc[0]; v->phase[1]+=inc[1];
        x+=mul(y-x,mix);
        if(noise) x+=mul((int32_t)next()>>8,noise);
        // Trapezoidal state variable low-pass. Bound integrators at extreme resonance.
        int32_t diff=x-v->low;
        int32_t band=mul(a1,v->band)+mul(a2,diff);
        int32_t low=v->low+mul(a2,v->band)+mul(a3,diff);
        v->band=limit(2*band-v->band,-6*Q,6*Q);
        v->low=limit(2*low-v->low,-6*Q,6*Q);
        v->gain+=step;
        v->tail=mul(v->tail,8126464);
        v->last=mul(low,v->gain)/8+v->tail;
        out[i]+=v->last;
    }
    v->gain=gain;
    if(v->released && !gain && v->tail<32 && v->tail>-32) *v=(Voice){0};
}
int32_t *process(void) {
    for(int i=0;i<128;i++) output[i]=0;
    for(int b=0;b<128;b+=BLOCK)
        for(int i=0;i<VOICES;i++) if(voices[i].age) render(voices+i,output+b);
    for(int i=0;i<128;i++) output[i]=limit(output[i],-Q,Q-1);
    return output;
}
