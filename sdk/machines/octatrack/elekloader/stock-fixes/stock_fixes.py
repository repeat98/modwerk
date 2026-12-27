# SPDX-License-Identifier: GPL-3.0-or-later
"""The stock OS 1.40C fixes every Modwerk Octatrack base carries (README.md here): their sources and stock sites.

Each site is (address, length, SHA-256 of the stock bytes there, op, target). build_core.py checks every guard against
the owner's OS file and patches the site with a jmp or jsr to the base's own entry; no stock byte is kept here. No stock
branch lands inside any of the first six sites (only on their first byte, where one does), checked on OS 1.40C."""

SOURCES = ('pattern_led.s', 'part_reapply.s', 'trigless_locks.s', 'plays_free.s',
           'cap.s', 'publish.s', 'timer.s', 'clock.s', 'lforeload.s', 'browser.s', 'frame_loops.s',
           'advance.s', 'slide.s',
           'lock_skip.s', 'lfo_rest.s', 'scene_rest.s', 'part_copy.s', 'dir_edge.s')

SITES = (
    # Empty-pattern LED (Zac-Kyoti, EMPTY_PATTERN_LED_FIX): the content test 0x4009a464 (pattern, bank).
    (0x4009a464, 6, '9eab14ed9d527816054c9f68837b2e021fba5470d105516b94b63ffb8ed1f45d', 'jmp', 'mw_fix_pattern_led'),
    # Part-change carryover (Zac-Kyoti, PART_CHANGE_CARRYOVER_FIX): the "select Part" handler's head and tail.
    (0x400621da, 6, '2632ff0358536cd6b85e363a80fd9c9e33f2f117dbfc65e8e23debdb91ddcb79', 'jsr', 'mw_fix_part_head'),
    (0x40062216, 6, '1240ac0416e043919eaedd12200e392705724809c194c889241b438966804513', 'jsr', 'mw_fix_part_tail'),
    # Erase empty trigless locks (Zac-Kyoti, ERASE_EMPTY_TRIGLESS_LOCKS): the audio and MIDI erase stores.
    (0x40038a5c, 6, '612015c5099dac1d34325eae9360c13ff49c8772328be7ca7efab93f0ed32e23', 'jsr', 'mw_fix_trigless_audio'),
    (0x400387b8, 6, 'cc76ec4d0b51d0e6725e69eb5acdf241029c0f9b7dee253a76756525bd2705ec', 'jsr', 'mw_fix_trigless_midi'),
    # MIDI Plays-Free trig (Zac-Kyoti's analysis; Modwerk's entry, beside Direct Jump Kyoti's splice at 0x4009b6f2).
    (0x4009b708, 6, '877dfbf7a379ed5f28ec6ae2afb044cde276f6692f5d0d0a4633ee5a7fec42df', 'jsr', 'mw_fix_plays_free'),
)


def recipe_sites(stock_at, sha):
    """The recipe's site entries, each guard checked: stock_at(address, n) reads the owner's OS, sha() hex-digests."""
    sites = []
    for address, n, guard, op, target in SITES:
        stock = stock_at(address, n)
        if sha(stock) != guard:
            raise ValueError('Stock bytes at %#x are not the ones stock-fixes/stock_fixes.py names (%s).' % (address, target))
        sites.append(dict(addr=hex(address), stock=stock.hex(), op=op, target=target))
    return sites


# sambanks/octabam at 513012d. The seven moves keep the in-progress audio mask
# in a1 until psf_publish. Every original branch target keeps its address.
STABILITY = (
    # Sample advance and slide rest (sambanks/octabam e56480b6).
    (0x4000888a, 'dfd2a0564c053cbb75362e53724ad60461923c397659261ac6a649d35db26c0f', 'jmp', 'advance_fwd'),
    (0x40008e60, 'dfd2a0564c053cbb75362e53724ad60461923c397659261ac6a649d35db26c0f', 'jmp', 'advance_rev'),
    (0x4000cbfc, '1b94983d363987b20ae96a1daea6c58378324c795e57da4658bcc4cfbb2199fa', 'jmp', 'sl_entry'),
    # Lock skip (v0.7.4) and LFO rest (1eb9a511). Keep Modwerk's depth callback and store hook intact.
    (0x4000c436, '1e1b28b257a2186dd9fa6e769c6178bc799e9d7179b58e4a9cb67905dca75c17', 'jmp', 'lskip_rest'),
    (0x4000c5a4, '77a26e4588f8aeaada89b4c7ae099b4c7bae87fb9bb665b8ec5c856f7bd5d31d', 'jmp', 'lskip_apply'),
    (0x4000d014, '64fd13439665c5c2a3d74c167595627e15ecec18f0138ff2e01b49d90fe97e66', 'jmp', 'lfo_rest'),
    # Scene rest (v0.7.4): the three loops that blend a track's parameters between scenes A and B, one for each mute.
    (0x4000ce42, '234ee7f1c4ac0264d74f4c3f54bd54912d6dd2f82a90c44849a8172194ffb793', 'jmp', 'sr_morph'),
    (0x4000cc96, 'bbfa482ccdbfd2dd7143b6be72bfba9ce98b60642e66217f8e0e148a8ad44aba', 'jmp', 'sr_bonly'),
    (0x4000cd7a, '234ee7f1c4ac0264d74f4c3f54bd54912d6dd2f82a90c44849a8172194ffb793', 'jmp', 'sr_aonly'),
    # Sample browser. Keep the two LEAs and JSR, replace only their absolute operands.
    (0x4006a59a, '1e35143789e655162c2073384f74e9f0ae53cfade6145575f1800b27c4849fd4', 'ptr', 'bpg_cat'),
    (0x4006a7e0, '723d6be36c4b79d70aefaca28cb685ee74461ac8e42937a664b21a15fc2509cf', 'ptr', 'bpg_join'),
    (0x4006a8a0, '723d6be36c4b79d70aefaca28cb685ee74461ac8e42937a664b21a15fc2509cf', 'ptr', 'bpg_join'),
    # Frame loops (v0.7.4): a voice's copies, its sample count, 16-bit stereo, and the smoothing's two entries.
    (0x40007ba6, '1e7c83de34e861d77d0aea7b2f2c776b645fd60b3d4b1943fa87b6907c0f1c41', 'ptr', 'fl_copy'),
    (0x40007d5c, '1e7c83de34e861d77d0aea7b2f2c776b645fd60b3d4b1943fa87b6907c0f1c41', 'ptr', 'fl_copy'),
    (0x40007dd6, '1e7c83de34e861d77d0aea7b2f2c776b645fd60b3d4b1943fa87b6907c0f1c41', 'ptr', 'fl_copy'),
    (0x4000413a, 'bd954951527a53b2f88a8854778281baae35fed1dc16c42a94f70f23dc55d99d', 'jmp', 'fl_count'),
    (0x40008770, 'ae52777e0719946128772e5c70f4f34644ccb657aa9619f9730f3637fb06ee9b', 'jmp', 'fl_stereo'),
    (0x4000d654, '87931b9a20a2e5b579ba0dadc27619fdb105aafa94ea3750f0f0a7acb5c181f5', 'jmp', 'fl_slew'),
    (0x4000d6c6, '1bfa59083c6c1527a9dccd35efd70ff013120b79220a602af6783ac3e283b32f', 'jmp', 'fl_next'),
    (0x4009e50c, '9f7d7f8c149d063d6ca39ef52d5cc62d10f7466ef7eca146de106dfff4f09130', 'jmp', 'arc_insert'),
    # Part copy (v0.7.4): what a track's first trig in a new Part takes out of it. POLY8 hooks two places in there.
    (0x4000c0b4, '1e1b28b257a2186dd9fa6e769c6178bc799e9d7179b58e4a9cb67905dca75c17', 'jmp', 'sr_part'),
    (0x400a468c, 'a3bcffc194da27235a82ea3a8536cf9ddfd73b247018f5e426cfdbecce808b3b', 'jmp', 'psf_publish'),
    (0x40031972, 'e629125e0c97c43ce8b4a6dfc79ccf7e904ba9a278c58b630723db7e985187ef', 'jmp', 'tf_tick'),
    (0x400568be, '0e1e20bbcfdb1e2145fb022224a64acd403c8bdb603e4f3c5f74156afc7940b4', 'jsr', 'tf_tap'),
    (0x40056cb6, '45dc07a8cef6bcd2d75027253eff6bd2f7ab4a770f1570dc358df8ddd3e63bca', 'jsr', 'clk_tick'),  # ed57b9c5
    # A new file's name across two directory clusters (Modwerk): the free-row search of the create function.
    (0x4001a4d2, 'fd74a2990a4e377718d29af38c9be4420bb153deadd4a04acb5ff982c801d101', 'jmp', 'mw_dir_unused'),
    (0x4001a4ee, 'da4eb8107b239867005806f9f3ba79fd3e79ea9bdc189a0b08b2fda654cb8b93', 'jmp', 'mw_dir_free'),
    (0x4001a4fc, '32d553326c5dc5cd9a37c05848f9ba810ddc6692760f62da7c94b471e3b3c6d4', 'jmp', 'mw_dir_found'),
    (0x40009ec8, '56691818b30a945a361437a71310f1dda107df14d64c9a9bc4aaf3fac3980d9c', 'jmp', 'lr_reload'),
    (0x400a45aa, 'dc56c58d698ad01016b68028572560c25928891d354bd366a5c764881e8fbe98', 'bytes', '22444e714e71'),
    (0x400a45ba, '11268479b38427a941a9ff3ddc1804facff89e5ca78705dfcc1d049ab2752514', 'bytes', '20094e714e71'),
    (0x400a45c4, '672f34ead70c590eb5fcbbb726f28bebdd39d268ad57a3d98f1f203bbd4527cb', 'bytes', '22404e714e71'),
    (0x400a460e, '11268479b38427a941a9ff3ddc1804facff89e5ca78705dfcc1d049ab2752514', 'bytes', '20094e714e71'),
    (0x400a4618, '788e26fb77528e6e439eb81f4b403ac36738e0ef79c7f3b8d9c6ac16a14accdf', 'bytes', '22414e714e71'),
    (0x400a462e, 'cd98e29655fee3928bf17a09f2fb8996729ff45b859a30c87f38adf0706d2879', 'bytes', '22094e714e71'),
    (0x400a463a, '672f34ead70c590eb5fcbbb726f28bebdd39d268ad57a3d98f1f203bbd4527cb', 'bytes', '22404e714e71'),
)


def stability_sites(stock_at, sha):
    sites = []
    for address, guard, op, value in STABILITY:
        size = 4 if op == 'ptr' else 8 if value in ('sr_morph', 'sr_aonly') else 6     # whole instructions
        stock = stock_at(address, size)
        if len(stock) != size or sha(stock) != guard:
            raise ValueError('Stock bytes at %#x differ from OS 1.40C.' % address)
        sites.append(dict(addr=hex(address), stock=stock.hex(), op=op,
                          **({'new': value} if op == 'bytes' else {'target': value})))
    return sites


# OS 1.40C, ten bytes at each store entrance. Only bases with both registries.
# Never the undo stores (0x4002b962, 0x40029b54): part_paste.s says why.
PASTE = (
    (0x40027e98, 'dff673c3c1fbc3335a73a0b82f36b1c022998ac132231525c8c5e1c510769423', 'mw_src_paste'),
    (0x4002b99e, '135afcbe5b8a8ea6b91526d43024681a8fbbfa1f84b93443ba10fa29c9933e98', 'mw_track_paste'),
    (0x40029b8a, '2b791fa92efd34d8dc1b41b38dc81aa449a7c58e42e53643186e23de35452f7c', 'mw_part_paste'),
)
