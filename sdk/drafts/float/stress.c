#include "engine.c"
#include <assert.h>
int main(void) {
    for(int r=44100;r<=96000;r=r==44100?48000:r*2) {
        init(r);
        for(int i=0;i<20000;i++){
            int slot=next()%COUNT;
            control(slot,next()%128);
            if(i%5==0) on(i,next()%128,127);
            if(i%11==0) off(i-5);
            process();
            assert(active()<=4);
        }
        stop();
    }
}
