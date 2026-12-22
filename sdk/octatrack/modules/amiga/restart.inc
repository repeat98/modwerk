/* Shared FLEX restart for the normal and hybrid renderers. */
uint32_t window = v->window, rel = back ? window - (uint32_t)at : (uint32_t)at, place = v->origin + rel;
uint32_t tail = flex_sample(track, voice) ? U32(voice + 68u) : NONE; /* where the last grain would go on */
uintptr_t record = U32(voice + 8u), slice = v->slice && record >> 20 == 0x100u ? record + 300u + 12u * v->slice : 0; /* its start, end and loop */
if (!back && slice) {
    /* Sliced, STRT picks the slice: for this one START the slice starts at our frame. */
    uint32_t start = U32(slice);
    if (place + 64u < U32(slice + 4u)) {
        U32(slice) = place; U16(fp + 2u) = (uint16_t)v->strt;
        FLEX_START(track, v->sample, v->flags);
        U32(slice) = start;
        uint32_t reader = U32(voice + 40u) - v->origin;
        amiga_seek(v, reader < window ? reader : rel, tail, 0);
    }
} else if (!back && !v->slice) {
    uint32_t strt = amiga_strt(v->first + rel, v->length), frame = amiga_frame(strt, v->length);
    U16(fp + 2u) = (uint16_t)strt;
    FLEX_START(track, v->sample, v->flags);
    amiga_seek(v, frame > v->first ? frame - v->first : 0, tail, 0);
} else if (record >> 20 == 0x100u && (!slice || place > U32(slice) + 64u)) {
    /* Backwards, stock starts a note at its end (its slice's, sliced), wherever STRT is. So for this one START
     * that end is our frame; then the sample and the note have their own ends again, which a loop wraps to. */
    uintptr_t ends = slice ? slice + 4u : record + 304u;
    uint32_t to = U32(ends);
    U32(ends) = place < to ? place : to;
    if (slice) U16(fp + 2u) = (uint16_t)v->strt;
    FLEX_START(track, v->sample, v->flags);
    U32(ends) = to;
    uint32_t reader = U32(voice + 68u); /* where it put the reader */
    U32(voice + 44u) = v->end;
    if (reader < v->origin || reader > v->end) reader = place;
    amiga_seek(v, window > reader - v->origin ? window - (reader - v->origin) : 0, tail, 1);
}
