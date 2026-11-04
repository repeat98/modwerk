/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "store_a4.h"
#include "settings_codec.h"
#include "analog-four-mk2/store.h"
STORE_FIELD(en_a4_preferences);
STORE_FIELD(en_a4_variation_t1);
STORE_FIELD(en_a4_variation_t2);
STORE_FIELD(en_a4_variation_t3);
STORE_FIELD(en_a4_variation_t4);
static const unsigned variation[4]={STORE(en_a4_variation_t1),STORE(en_a4_variation_t2),
                                    STORE(en_a4_variation_t3),STORE(en_a4_variation_t4)};
int en_a4_preferences_read(void *raw,unsigned track,en_settings *settings)
{
    if(!raw || track>=4 || !settings)return 0;
    uint32_t words[2]={core_store_get(STORE(en_a4_preferences),raw,(int)track),
                       core_store_get(variation[track],raw,0)};
    return en_settings_unpack(settings,words);
}
void en_a4_preferences_write(void *raw,unsigned track,const en_settings *settings)
{
    if(!raw || track>=4 || !settings)return;
    uint32_t words[2];en_settings_pack(settings,words);
    /* Write validity-bearing metadata last. There is no concurrent consumer
     * in the current UI task; the core masks interrupts around each field. */
    core_store_set(variation[track],raw,0,words[1]);
    core_store_set(STORE(en_a4_preferences),raw,(int)track,words[0]);
}
