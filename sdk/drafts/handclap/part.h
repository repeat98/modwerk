// SPDX-License-Identifier: MIT
// OS 1.40C. As in VECTOR, use the track's six unused NEIGHBOR SETUP
// bytes. All are legal 7-bit values. A new assignment clears the tag in
// FLEX sensitivity (0..127), so stale settings never follow a new pick.
enum { HC_STRIDE=30, HC_PART_SIZE=6322, HC_SETUP=0x1ec, HC_TAG=0x1e5, HC_FORMAT=113 };

static int belongs(const volatile uint8_t *part, unsigned t)
{
    if (!part || t>=8 || part[0x22+t]!=1) return 0;
    const volatile uint8_t *sig=part+0x3c+HC_STRIDE*t;
    return sig[0]=='H' && sig[1]=='C' && sig[2]==1;
}

static void read_setup(const volatile uint8_t *part, unsigned t, volatile uint8_t *out)
{
    const volatile uint8_t *values=hc_default+6;
    if (belongs(part,t) && part[HC_TAG+HC_STRIDE*t]==HC_FORMAT)
        values=part+HC_SETUP+HC_STRIDE*t;
    for (unsigned i=0;i<6;++i) {
        uint8_t v=values[i];
        out[i]=v<hc_count[i+6] ? v : hc_default[i+6];
    }
}

static int store_setup(volatile uint8_t *part, volatile uint8_t *shadow, unsigned t,
                       unsigned knob, int delta, volatile uint8_t *out)
{
    if (knob>=6 || !shadow || !belongs(part,t)) return 0;
    uint8_t values[6];
    read_setup(part,t,values);
    int old=values[knob], top=hc_count[knob+6]-1;
    int value=delta < -old ? 0 : delta > top-old ? top : old+delta;
    if (value==old) return 0;
    values[knob]=(uint8_t)value;
    unsigned row=t*HC_STRIDE;
    for (unsigned i=0;i<6;++i)
        shadow[row+HC_SETUP+i]=part[row+HC_SETUP+i]=values[i];
    shadow[row+HC_TAG]=part[row+HC_TAG]=HC_FORMAT;
    for (unsigned i=0;i<6;++i) out[i]=values[i];
    return 1;
}
