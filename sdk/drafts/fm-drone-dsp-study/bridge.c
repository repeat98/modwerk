/* SPDX-License-Identifier: MIT
 * FM DRONE: productor de mandos del ColdFire para la voz DSP, y la referencia en C.
 * Incluye el motor sin tocarlo: fd_frame (las leyes de los mandos) es la misma. */
#include "fd_engine.c"

/* Un paquete de 32 medias palabras por bloque de 16 muestras (en las mitades altas de los longs L y R).
 * 0 banderas  1 bits altos  2..17 incrementos (ya doblados) de 4 pares  18..21 indice (destino)  22 feedback
 * 23 anchura  24 su paso  25 ganancia  26 su paso  27 drive  28 paso  29 mezcla  30 paso  31 sesgo / CRSH */
__attribute__((noinline)) void fd_packet(Fd *k, const FdControls *c, volatile uint32_t *out, int fresh)
{
    unsigned first = 0, ran = 0;
    if (!k->ready) fd_frame(k, c, 1, 0), k->ready = 1, first = ran = 1;
    else if (fresh == 2 && !k->fr.fading) { if (!(++k->half & 3u)) fd_frame(k, c, 0, 2), ran = 1; }
    else if (fresh) fd_frame(k, c, 0, 0), ran = 1;

    const unsigned d = c->dtyp & 3u, hf = d != 2u, m = hf ? 8u : 16u, np = k->fr.np;
    const unsigned clean = d <= 1u && k->mix_s < 128 && !k->fr.mixd;
    const unsigned quiet = settled(k, c);
    const int32_t drived = k->fr.drived * (1 << hf), mixd = k->fr.mixd * (1 << hf);
    const int32_t comp1 = k->comp_s + k->fr.compd * 16;
    int32_t fade1 = k->fade;
    for (unsigned i = 0; i < 16u; i += 4u) fade1 += ((20000 << 8) - fade1) >> 11;
    const int32_t g = ((k->comp_s >> 4) * (k->fade >> 8)) >> 12;
    const int32_t g1 = ((comp1 >> 4) * (fade1 >> 8)) >> 12;
    const int32_t gd = quiet ? 0 : hf ? (g1 - g) >> 3 : (g1 - g) >> 4;
    const int32_t wstep = quiet ? 0 : ((k->fr.width - k->width_s) >> 3) / (int32_t)m;

    uint32_t hi = 0;
    const uint32_t mixb = (uint32_t)(k->mix_s + 0x8000), drive = (uint32_t)k->drive_s;
#define PUT(i, v) (out[i] = (uint32_t)(v) << 16)
    PUT(0, 0x8000u | d | (np - 1u) << 2 | first << 4 | ran << 5 | (uint32_t)k->fr.fbi << 6 | clean << 7);
    for (unsigned p = 0; p < FD_PAIRS; ++p) {
        const uint32_t cinc = k->fr.cinc[p] << 1, minc = k->fr.minc[p] << 1, dqt = (uint32_t)k->fr.dqt[p];
        PUT(2 + 4 * p, cinc), PUT(3 + 4 * p, cinc >> 16), PUT(4 + 4 * p, minc), PUT(5 + 4 * p, minc >> 16);
        PUT(18 + p, dqt);
        hi |= ((dqt >> 16) & 3u) << (2u * p);
    }
    hi |= ((mixb >> 16) & 1u) << 8 | ((drive >> 16) & 31u) << 9;
    PUT(1, hi);
    PUT(22, k->fr.fbt[0] >> 4);                 /* el del ultimo frame de mandos, no el del mando ahora */
    PUT(23, k->width_s);
    PUT(24, wstep + 0x8000);
    PUT(25, g);
    PUT(26, gd + 0x8000);
    PUT(27, drive);
    PUT(28, drived + 0x8000);
    PUT(29, mixb);
    PUT(30, mixd + 0x8000);
    PUT(31, d == 2u ? (uint32_t)k->fr.crush_shift | (uint32_t)k->fr.hold_len << 8 : (uint32_t)k->fr.bias);
#undef PUT

    /* el mismo estado de mandos que dejaria el motor despues de rendir el bloque */
    if (k->fr.fading) {
        for (unsigned p = 0; p < k->fr.nr; ++p) {
            const int32_t s = k->fr.pgd[p], t = k->fr.pgt[p];
            int32_t v = k->pg[p] + s;
            if (s > 0 ? v > t : s < 0 && v < t) v = t;
            k->pg[p] = v;
        }
        const int32_t s = k->fr.monod, t = k->fr.monot;
        int32_t v = k->mono + s;
        if (s > 0 ? v > t : s < 0 && v < t) v = t;
        k->mono = v;
    }
    if (!quiet) {
        const int32_t width = k->width_s + wstep * (int32_t)m;
        k->width_s = (width - k->fr.width < 8 && k->fr.width - width < 8) ? k->fr.width : width;
        k->drive_s += drived * (int32_t)m, k->mix_s += mixd * (int32_t)m;
        k->comp_s = comp1, k->fade = fade1;
    }
}

#ifndef FD_CF
/* filas: ptch rtio rtio_frac dept beat fdbk dist voic brng move dtyp sprd fresh */
static void controls(const uint16_t *r, FdControls *c)
{
    c->ptch = r[0];
    c->rtio = (uint8_t)r[1], c->rtio_frac = (uint8_t)r[2], c->dept = (uint8_t)r[3], c->beat = (uint8_t)r[4];
    c->fdbk = (uint8_t)r[5], c->dist = (uint8_t)r[6], c->voic = (uint8_t)r[7], c->brng = (uint8_t)r[8];
    c->move = (uint8_t)r[9], c->dtyp = (uint8_t)r[10], c->sprd = (uint8_t)r[11];
}

/* words == 0: rinde la referencia (la misma salida que en la unidad, fd_render_out); si no, los paquetes */
void stream(const uint16_t *row, unsigned n, uint32_t *words, int16_t *pcm)
{
    Fd k;
    FdControls c;
    fd_reset(&k);
    for (unsigned b = 0; b < n; ++b, row += 13) {
        controls(row, &c);
        if (words) fd_packet(&k, &c, words + 32u * b, row[12]);
        else {
            uint32_t out[32];
            fd_render_out(&k, &c, out, 16u, row[12]);
            for (unsigned i = 0; i < 32u; ++i) pcm[32u * b + i] = (int16_t)((int32_t)out[i] >> 16);
        }
    }
}

void seeds(uint32_t *ph)     /* las fases de arranque: cph y mph de los cuatro pares */
{
    Fd k;
    fd_reset(&k);
    for (unsigned p = 0; p < FD_PAIRS; ++p) ph[2 * p] = k.cph[p], ph[2 * p + 1] = k.mph[p];
}
void tables(int16_t *s1k, int16_t *s4k)
{
    for (unsigned i = 0; i < 1025u; ++i) s1k[i] = fd_sine[i];
    for (unsigned i = 0; i < 4096u; ++i) s4k[i] = fd_sine4k[i];
}
#endif
