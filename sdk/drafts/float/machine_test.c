#include <assert.h>
#include <string.h>
#include "machine.c"

static char said[24]; static unsigned sayings;
static void say(const char *text) { strcpy(said,text); sayings++; }

static unsigned asked, ended; static int grant;
int modwerk_controller_write_begin(uintptr_t entry, uint32_t feature, struct mw_controller_write_lease *lease) {
    (void)lease;
    assert(entry == (uintptr_t)float_render && feature == 16);
    asked++;
    return grant;
}
int modwerk_controller_write_end(struct mw_controller_write_lease *lease) {
    (void)lease;
    assert(grant);
    ended++;
    return 1;
}

static int at; static unsigned placed; static uint8_t steps[8][32];
static int place(unsigned track, uint32_t context) { (void)track; (void)context; placed++; return at; }
static void lock(unsigned track, unsigned slot, unsigned value, int step, uint32_t context) {
    assert(track == 2 && context == 9 && step >= 0);
    steps[step][slot] = (uint8_t)value;
}
static void strike(unsigned code, unsigned semitone, uint32_t ms) {
    float_key((int)code,1);
    record_key(2,5*semitone + 4,9,ms*132000u);
}

static uint32_t record[FLOAT_LONGS];
static struct input in;

static void block(unsigned trigger) {
    in.trigger = trigger;
    play(&in);
    float_record(&player,in.knob,record);
    in.trigger = 0;
}
static void blocks(unsigned n) { while (n--) block(0); }
static void press(unsigned code, unsigned key) {
    assert(!float_key(code,1));
    in.held = key + 1;
    in.pitch = (5*key + 4) << 8;
    block(1);
}
static unsigned playing(int rel) { // fifths of a semitone from note 60, knob not included
    unsigned n = 0;
    for (unsigned i = 0; i < FLOAT_VOICES; i++)
        n += player.voice[i].age && !player.voice[i].release && player.voice[i].target == 60*65536 + rel*13107;
    return n;
}

int main(void) {
    uint8_t part[320] = {0}, flex[MODWERK_PAGE_BYTES] = {0};
    char s[8];

    // The first lease is asked for by the panel task, until the base grants it, then once in LEASE_TICKS; never for a
    // track that is not ours, nor over a note.
    lease_ready(0); assert(!asked);
    lease_ready(1); lease_ready(1); assert(asked == 2 && !ended);
    grant = 1;
    lease_ready(1); assert(asked == 3 && ended == 1);
    for (unsigned i = 1; i < LEASE_TICKS; i++) lease_ready(1);
    assert(asked == 3);
    tail = 1; lease_ready(1); assert(asked == 3);
    tail = 0; player.voice[0].age = 1; lease_ready(1); assert(asked == 3);
    player.voice[0].age = 0; lease_ready(1); assert(asked == 4 && ended == 2);
    lease_ready(0); lease_ready(1); assert(asked == 5 && ended == 3);

    assert(admit(part,7) && !admit(part,8) && !sayings);
    part[0x22] = 1;
    part[60] = 'F'; part[61] = 'L'; part[62] = 1;
    assert(admit(part,0) && !sayings && !admit(part,1) && sayings == 1 && !strcmp(said,"DRSYNTH IS ON T1"));
    part[61] = 'M';
    assert(admit(part,1));

    // All pages: every slot named and enabled.
    setup_page(flex);
    for (unsigned n = 0; n < LAYER; n++) {
        assert(page[n][0x41]=='V' && page[n][0x1c9]==0x11 && page[n][0x1c6]==0x11 && page[n][0x1c5]==0x11);
        for (unsigned i = 1; i < 12; i++)
            assert(!strcmp((char *)page[n] + 0x4e + 6*i,knobs[i < 6 ? i : i + 6*(n ? n - 1 : 0)].name));
    }
    for (unsigned i = 0; i < 6; i++) assert(knobs[i].start == defaults[i] && !defaults[6 + i]);
    for (unsigned i = 0; i < 6; i++) {
        assert(!strcmp((char *)page[LAYER] + 0x4e + 6*i,knobs[layer[i]].name));
        // Same ranges as SRC: stock clamps and stores the SRC byte by them.
        assert(!memcmp(page[LAYER] + 0xd2 + 4*i,page[0] + 0xd2 + 4*i,4) && page[LAYER][0x96 + i] == page[0][0x96 + i]);
    }
    assert(dial(P_OCT1,0) == 0 && dial(P_OCT1,3) == 63 && dial(P_OCT1,6) == 127 && dial(P_TUNE,48) == 127);
    text_tune(s,0); assert(!strcmp(s,"-24"));
    text_octave(s,3); assert(!strcmp(s,"0"));
    text_cents(s,127); assert(!strcmp(s,"+49"));
    text_amount(s,0); assert(!strcmp(s,"-64"));
    text_wave(s,3); assert(!strcmp(s,"PULS"));

    // A new track's zeros read as the starting sound. Each setting keeps every value, changes no other,
    // and touches only bytes stock shows as "---", within the 0 to 127 it allows there.
    static uint8_t bank[PART_BYTES], mirror[PART_BYTES];
    for (unsigned k = 6; k < P_COUNT; k++) assert(setting(bank,3,k) == knobs[k].start);
    for (unsigned k = 6; k < P_COUNT; k++) for (unsigned v = 0; v < knobs[k].count; v++) {
        set_setting(bank,mirror,3,k,v);
        for (unsigned j = 6; j < P_COUNT; j++)
            assert(setting(bank,3,j) == (j == k ? v : j < k ? knobs[j].count - 1u : knobs[j].start));
        assert(!memcmp(bank,mirror,sizeof bank));
        for (unsigned i = 0; i < sizeof bank; i++)
            assert(!bank[i] || (bank[i] < 128 && ((i >= 153 && i < 156) || (i >= 0x240 && i < 0x24f))));
    }
    forget(bank,mirror,3);
    for (unsigned i = 0; i < sizeof bank; i++) assert(!bank[i]);
    assert(turned(P_SHAP,120,20) == 127 && turned(P_SHAP,5,-20) == 0);
    assert(turned(P_WAV1,1,1) == 1 && turned(P_WAV1,1,1) == 2 && turned(P_WAV1,2,-1) == 2 && turned(P_WAV1,2,-1) == 1);

    for (unsigned i = 0; i < P_COUNT; i++) in.knob[i] = knobs[i].start;
    in.knob[P_ATK] = 4; in.knob[P_REL] = 66;
    in.knob[P_DRFT] = 0; in.shape = NO_LOCK;
    in.pitch = 64 << 8;
    block(1);
    assert(playing(0) == 1);
    // The knob transposes what already sounds.
    in.knob[P_PTCH] = 84; in.pitch = 84 << 8;
    block(0);
    
    uint32_t up = record[10];
    in.knob[P_PTCH] = 64; in.pitch = 64 << 8;
    block(0);
    assert(up > record[10]*5/4 && up < record[10]*13/10);
    block(1);
    assert(playing(0) == 1);              // a new sequenced trig releases the last one
    in.pitch = 79 << 8; block(1);
    assert(playing(15) == 1 && !playing(0)); // a locked note
    in.pitch = (64 << 8) + 90; block(1);
    assert(playing(0) == 1);              // an LFO on SRC A is not a lock
    float_stop(); block(0);
    assert(!float_sounding(&player));

    // Chromatic keys: a chord holds while the keys are down, and each is released by its own.
    in.chromatic = 1; in.base = 12;
    in.knob[P_PTCH] = 84;
    press(0,12); press(4,16); press(7,19);
    assert(playing(0) == 1 && playing(20) == 1 && playing(35) == 1);
    blocks(5000);
    assert(playing(0) == 1 && playing(20) == 1 && playing(35) == 1);
    float_key(4,0); block(0);
    assert(playing(0) == 1 && !playing(20) && playing(35) == 1);
    press(0,12);
    assert(playing(0) == 1);
    float_key(0,0); float_key(7,0);
    block(0);
    assert(playing(0) == 1 && !playing(35)); // the tap keeps its minimum length
    blocks(300);
    assert(!playing(0));
    blocks(900);
    assert(!float_sounding(&player));
    // Key up before its trig arrives: the note ends by itself.
    float_key(3,1); float_key(3,0);
    in.held = 16; in.pitch = 79 << 8;
    block(1);
    assert(playing(15) == 1);
    blocks(2600);
    assert(!float_sounding(&player));
    // Leaving CHROMATIC releases held keys.
    press(2,14);
    in.chromatic = 0;
    blocks(1200);
    assert(!float_sounding(&player));

    block(1);
    assert(!float_key(0x2d,1) && !float_key(0x27,1) && !float_key(0x2d,0));
    block(0);
    assert(float_sounding(&player));
    float_key(0x27,1);
    block(0);
    assert(!float_sounding(&player));
    block(1);
    float_stop();
    block(0);
    assert(!float_sounding(&player));

    // Chords on a step: every shape is there once, and comes back as it was.
    float_stop(); block(0);
    shapes_make();
    for (unsigned i = 0; i < SHAPES; i++) {
        uint8_t raw[4]; unsigned n = 0, low;
        for (unsigned b = 16; b--;) if (shapes[i] >> b & 1) raw[n++] = (uint8_t)(5*(b + 6) + 4);
        assert(n > 1 && n < 5 && shape_of(raw,n,&low) == i + 1 && low == 34);
    }
    // Four keys a few ms apart across a step's end: one trig, the lowest note and the rest.
    memset(steps,255,sizeof steps);
    at = 1; strike(7,19,1000); at = 2; strike(0,12,1010); strike(4,16,1030); strike(11,23,1060);
    assert(placed == 1 && steps[1][0] == 64 && steps[2][0] == 255);
    in.chromatic = 0; in.held = 0; in.knob[P_PTCH] = 64;
    in.pitch = 54 << 8; in.shape = steps[1][30];  // a lock away from the knob
    block(1);
    assert(playing(-10) == 1 && playing(10) == 1 && playing(25) == 1 && playing(45) == 1);
    for (unsigned c = 0; c < 16; c++) float_key((int)c,0);
    // A later key on the same step replaces the chord, unless the chord is still held.
    at = 1; strike(2,14,2000);
    assert(steps[1][0] == 74 && steps[1][30] == 255);
    strike(5,17,2200);
    assert(steps[1][0] == 74 && shapes[steps[1][30] - 1] == (1u | 1u << 3));
    at = 3; strike(6,18,2400);
    assert(steps[3][0] == 94 && steps[3][30] == 255);
    // Too wide for a shape: the top note goes, the rest stay.
    for (unsigned c = 0; c < 16; c++) float_key((int)c,0);
    at = 4; strike(0,0,3000); strike(4,4,3005); strike(7,7,3010); strike(15,15,3015);
    assert(steps[4][0] == 4 && shapes[steps[4][30] - 1] == (1u | 1u << 4 | 1u << 7));
    // Recording refused (no trig placed): nothing is locked.
    for (unsigned c = 0; c < 16; c++) float_key((int)c,0);
    at = -1; strike(0,0,9000); strike(4,4,9300);

    // The trig is for an earlier key than the last one struck: each key still plays its own note.
    float_stop(); in.shape = 0; in.chromatic = 1; in.knob[P_PTCH] = 64; block(0);
    float_key(4,1); float_key(11,1);
    in.held = 12 + 4 + 1; in.pitch = (5*16 + 4) << 8;
    block(1);
    assert(playing(5*16 + 4 - 64) == 1 && playing(5*23 + 4 - 64) == 1);
    float_key(4,0); float_key(11,0); float_stop(); block(0);
    // Four keys in one scan, one trig: all sound, each is held by its own key.
    for (unsigned c = 0; c < 16; c++) float_key((int)c,0);
    float_stop(); in.shape = 0; in.chromatic = 1; in.knob[P_PTCH] = 64; block(0);
    float_key(0,1); float_key(4,1); float_key(7,1); float_key(11,1);
    in.held = 12 + 11 + 1; in.pitch = (5*23 + 4) << 8;
    block(1);
    assert(playing(0) == 1 && playing(20) == 1 && playing(35) == 1 && playing(55) == 1);
    int32_t amp = player.voice[0].amp;
    block(1);                             // the others' trigs after it start nothing again
    assert(playing(0) == 1 && float_sounding(&player) == 4 && player.voice[0].time == 2 && player.voice[0].amp >= amp);
    blocks(400); float_key(4,0); block(0);
    assert(playing(0) == 1 && !playing(20) && playing(35) == 1 && playing(55) == 1);

    // MONO plays a chord's lowest note, and the newest of the keys.
    for (unsigned c = 0; c < 16; c++) float_key((int)c,0);
    float_stop(); in.knob[P_VOIC] = MONO; block(0);
    press(0,12); press(4,16);
    assert(float_sounding(&player) == 1 && playing(20) == 1);
    blocks(400); float_key(4,0); block(0);
    assert(playing(0) == 1);
    float_key(0,0); float_stop(); block(0);
    in.chromatic = 0; in.held = 0; in.pitch = 54 << 8; in.shape = 8; block(1);
    assert(float_sounding(&player) == 1 && playing(-10) == 1);
    assert(amp_release(127) == 66 && amp_release(126) == 126 && amp_release(0) == 0);
    text_voices(s,2); assert(!strcmp(s,"UNI"));

    // The track's own envelope: opened from silence, then left alone while notes sound.
    unsigned open = 0;
    assert(command(0x2d3,0,&open) == 0x2d3 && open);
    assert(command(0x240,1,&open) == 0x240 && open);
    assert(command(0x2d3,1,&open) == 0x240 && open);    // another key
    assert(command(0x260,1,&open) == 0x240 && open);    // a key up
    assert(command(0x205,1,&open) == 0x205 && !open);   // AMP HOLD ran out
    assert(command(0x2d3,1,&open) == 0x2d3 && open);    // so this one opens it

    // Only a lock of this trig is a chord, and only once; any other byte in the slot is not.
    for (unsigned value = 0; value < 256; value++) {
        volatile uint8_t live = (uint8_t)value;
        assert(!take_shape(~(1u << CHORD_SLOT),&live));
        live = (uint8_t)value;
        assert(take_shape(1u << CHORD_SLOT,&live) == (value == NO_LOCK ? 0 : value));
        assert(!take_shape(1u << CHORD_SLOT,&live));
    }

    // A trig's note starts one frame after it, as it was read: its own pitch, locks and chord. Trigs in consecutive
    // frames all play; STOP drops a waiting one, but not the trig in its own frame.
    struct input a = {.trigger = 1, .pitch = 54 << 8, .shape = 3}, b = {.trigger = 1, .pitch = 64 << 8}, none = {0}, now;
    now = a; start_later(&now,0); assert(!now.trigger && !now.shape && now.pitch == a.pitch);
    now = b; start_later(&now,0); assert(!memcmp(&now,&a,sizeof now));
    now = none; start_later(&now,0); assert(!memcmp(&now,&b,sizeof now));
    now = none; start_later(&now,0); assert(!now.trigger);
    now = a; start_later(&now,0); now = none; start_later(&now,1); assert(!now.trigger);
    now = none; start_later(&now,0); assert(!now.trigger);
    now = a; start_later(&now,1); assert(!now.trigger); now = none; start_later(&now,0); assert(now.trigger);
}
