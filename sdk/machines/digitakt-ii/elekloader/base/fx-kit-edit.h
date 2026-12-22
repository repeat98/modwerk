/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Included in the development store translation unit. */
#ifdef MODWERK_FX_PACKAGES
/* A panel edit changes one linked block in the working copy. A full pack here
 * could erase a runtime package which is temporarily absent. Leave a foreign
 * layout, a kit being replaced and the project archive alone. */
int core_kitdata_edit(uint8_t *record, int kit, const void *live, const core_kitdata_t *data)
{
    if (kit < 0 || kit_index(live) != kit || get32(record) != 0xbeefbaceu ||
        get32(record + 4) != 4 || get32(record + KIT_PAD - 4) != 0xbacef00cu)
        return 0;
    uint8_t *area = record + KIT_PAD;
    const int empty = blank(area, AREA);
    if (!empty && !runtime_at(area)) {
        ++core_store_conflicts;
        return 0;
    }
    uint32_t at = HEAD;
    for (const core_kitdata_t *const *d = core_kitdata; *d; ++d) {
        if ((*d)->size > AREA - at)
            break;
        if (*d == data) {
            if (empty) {
                area[0] = MARK;
                area[1] = (uint8_t)(layout() >> 8);
                area[2] = (uint8_t)layout();
            }
            copy(area + at, (const uint8_t *)data->data + kit * data->size, data->size);
            return 1;
        }
        at += (*d)->size;
    }
    return 0;
}
#endif
