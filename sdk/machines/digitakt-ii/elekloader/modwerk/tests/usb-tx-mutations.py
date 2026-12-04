"""Run from any directory. Each mutation must compile and fail its named assertion."""
import pathlib
import subprocess
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
MUTATIONS = [
    ('no cache push', 'for (uint32_t at = 0; at < out; at += DT2_CACHE_LINE) dt2_cache_push_line(tx_buf + at);', '', 'cache-push'),
    ('no configured', 'ep->configured == 1u &&', '', 'endpoint-not-configured'),
    ('no TXE', '(ep->ctrl & DT2_USB_CTRL_TXE) &&', '', 'endpoint-txe-clear'),
    ('no TXS', '!(ep->ctrl & DT2_USB_CTRL_TXS) &&', '', 'endpoint-stalled'),
    ('no flushing', '!ep->flushing\n', '1\n', 'endpoint-flushing'),
    ('no lost-loan callback check', 'ep.sw_head != loaned || reused', 'ep.sw_head != loaned', 'reset-aba'),
    ('no lost-loan detection', 'ep.sw_head != loaned || reused', '0', 'reset-lost-loan'),
    ('callback trusted unreleased', '&& buf == tx_buf && dt2_stock_pool_free_head() == loaned;', '&& buf == tx_buf;', 'callback-before-release'),
    ('no reserve', 'i <= DT2_TX_STOCK_RESERVE', 'i < 1u', 'pool-last'),
    ('mutex released in mask', 'restore:\n    dt2_stock_irq_restore(level);', 'restore:\n    dt2_stock_midi_mutex_release();\n    dt2_stock_irq_restore(level);', 'accepted'),
    ('no tx sysex check', 'if (dt2_stock_midi_tx_mid_sysex()) goto unlock;', '', 'tx-sysex'),
    ('unchecked descriptor used', 'if (d != head) {', 'if (0) {', 'alloc-other'),
    ('submit result ignored', 'if (dt2_stock_ep_submit(d)) {', 'dt2_stock_ep_submit(d); if (0) {', 'submit-fails'),
    ('short quarantines', 'if (transferred != tx_len) counters.short_transfers++;', 'if (transferred != tx_len) { quarantine(); return; }', 'short-transfer'),
    ('drain quarantines', '        counters.errors++;\n        retire();', '        quarantine();', 'host-stops-reading'),
    ('packetize before lock', '    if (!dt2_stock_midi_mutex_try()) return busy(DT2_TX_BUSY_MUTEX);', '    (void)packetize(sysex, len);\n    if (!dt2_stock_midi_mutex_try()) return busy(DT2_TX_BUSY_MUTEX);', 'mutex'),
    ('no active check', 'if (!in_pool(d) || dt2_stock_desc_active(d)) return 0;', 'if (!in_pool(d)) return 0;', 'pool-head-active'),
    ('unconditional descriptor read', 'if (state != IN_FLIGHT && state != RELEASING) {', 'if (0) {', 'irq-before-mask'),
]

def main():
    source = (ROOT / 'usb-tx.c').read_text()
    with tempfile.TemporaryDirectory() as work:
        mutant = pathlib.Path(work) / 'usb-tx.c'
        binary = pathlib.Path(work) / 'scenario'
        for name, old, new, case in MUTATIONS:
            if source.count(old) != 1:
                raise ValueError(f'{name}: mutation site changed')
            mutant.write_text(source.replace(old, new))
            args = ['cc', '-std=c11', '-O2', '-I', str(ROOT)]
            if case != 'irq-before-mask':
                args.append('-DDT2_TX_MODEL_RECOVERY')
            subprocess.run([*args, mutant, ROOT / 'tests/usb-tx-test.c', '-o', binary], check=True)
            result = subprocess.run([binary, case], capture_output=True, text=True)
            if result.returncode != 1 or 'usb-tx-test.c:' not in result.stderr:
                raise RuntimeError(f'{name}: no assertion failure in {case}')
            print(f'caught {name} ({case})')

if __name__ == '__main__':
    main()
