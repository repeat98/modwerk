#!/bin/sh
# Builds and runs the bounded USB reply harness (#2524), then proves the adapter object reaches only the stock
# resources declared in usb-tx-stock.h: no serializer, waiting allocator or chunk sender can be called.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
CC=${CC:-cc}
CFLAGS=${CFLAGS:-}
"$CC" $CFLAGS -DDT2_TX_MODEL_RECOVERY -std=c11 -O2 -Wall -Wextra -Werror -Wconversion -c "$here/usb-tx.c" -o "$out/usb-tx.o"
allowed=$(grep -oE 'dt2_(stock|cache)_[a-z_]*\(' "$here/usb-tx-stock.h" | tr -d '(' | sort -u)
symbol_filter='s/^ *U *//'
case "$(uname -s)" in
  Darwin) symbol_filter="$symbol_filter; s/^_//" ;;
esac
nm -u "$out/usb-tx.o" | sed "$symbol_filter" | sort -u | while read -r sym; do
  case "$sym" in ''|memset|memcpy|__stack_chk_fail|__stack_chk_guard|__ubsan_*|__asan_*) continue ;; esac
  printf '%s\n' "$allowed" | grep -qx "$sym" || { echo "usb-tx.o references $sym, outside usb-tx-stock.h" >&2; exit 1; }
done
"$CC" $CFLAGS -std=c11 -O2 -Wall -Wextra -Werror -Wconversion "$out/usb-tx.o" "$here/tests/usb-tx-test.c" -o "$out/usb-tx-test"
# The native default is conservative. Run its IRQ boundary and terminal cases independently.
"$CC" $CFLAGS -std=c11 -O2 -Wall -Wextra -Werror -Wconversion "$here/usb-tx.c" "$here/tests/usb-tx-test.c" -o "$out/native-policy"
for s in accepted immutable-in-flight completion-before-loan-check irq-before-mask reset-quarantine cancel-quarantine reset-late-quarantine drain-quarantine; do
  "$out/native-policy" "$s"
done
n=0
for s in mutex tx-sysex endpoint-head endpoint-tail endpoint-prime endpoint-stat endpoint-overlay \
  endpoint-not-configured endpoint-configured-other endpoint-txe-clear endpoint-stalled endpoint-flushing \
  pool-empty pool-misaligned pool-outside pool-head-active pool-next-malformed pool-reserve-active pool-reserve-short \
  pool-reserve-tail-malformed pool-last lengths accepted cache-push fifo immutable-in-flight submit-fails alloc-other \
  alloc-null short-transfer host-stops-reading cancellation callback-before-release releasing-waits-for-controller \
  reset-lost-loan reset-aba \
  late-callback-after-reset completion-before-loan-check double-completion mode-change-drain stale-foreign fuzz; do
  "$out/usb-tx-test" "$s"
  n=$((n + 1))
done
k=0
while [ "$k" -lt 120 ]; do
  "$out/usb-tx-test" "mode-switch-$k" >/dev/null || { echo "mode-switch-$k failed" >&2; exit 1; }
  k=$((k + 1)); n=$((n + 1))
done
# Native conservative policy: pending-loan reset/drain/cancel must remain quarantined across reconnect.
"$CC" $CFLAGS -std=c11 -O2 -Wall -Wextra -Werror -Wconversion "$here/tests/usb-tx-native-policy.c" -o "$out/native-orders"
"$out/native-orders"
# ColdFire: the adapter and the unlinked OS 1.17 bindings build, and the bindings call nothing but fixed addresses.
if command -v m68k-elf-gcc >/dev/null 2>&1; then
  for f in usb-tx usb-tx-os117; do
    m68k-elf-gcc -mcpu=54455 -Os -std=c11 -Wall -Wextra -Werror -ffreestanding -fno-builtin -c "$here/$f.c" -o "$out/$f.cf.o"
  done
  [ -z "$(m68k-elf-nm -u "$out/usb-tx-os117.cf.o")" ] || { echo "usb-tx-os117.o references a symbol" >&2; exit 1; }
  echo "usb-tx: ColdFire build $(m68k-elf-size "$out/usb-tx.cf.o" "$out/usb-tx-os117.cf.o" | awk 'NR>1{t+=$1;b+=$3} END{print t" B text, "b" B bss"}')"
fi
echo "usb-tx: $n scenarios passed; the adapter references only usb-tx-stock.h"
