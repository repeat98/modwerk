#!/bin/sh
# Builds and runs the bounded USB reply harness (#2524), then proves the adapter object reaches only the stock
# resources declared in usb-tx-stock.h: no serializer, waiting allocator or chunk sender can be called.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
CC=${CC:-cc}
CFLAGS=${CFLAGS:-}
"$CC" $CFLAGS -std=c11 -O2 -Wall -Wextra -Werror -Wconversion -c "$here/usb-tx.c" -o "$out/usb-tx.o"
allowed=$(grep -o 'dt2_stock_[a-z_]*(' "$here/usb-tx-stock.h" | tr -d '(' | sort -u)
nm -u "$out/usb-tx.o" | sed 's/^ *U *//; s/^_//' | sort -u | while read -r sym; do
  case "$sym" in ''|memset|memcpy|__stack_chk_fail|__stack_chk_guard|__ubsan_*) continue ;; esac
  printf '%s\n' "$allowed" | grep -qx "$sym" || { echo "usb-tx.o references $sym, outside usb-tx-stock.h" >&2; exit 1; }
done
"$CC" $CFLAGS -std=c11 -O2 -Wall -Wextra -Werror -Wconversion "$out/usb-tx.o" "$here/tests/usb-tx-test.c" -o "$out/usb-tx-test"
n=0
for s in mutex parser-sysex tx-sysex endpoint-head endpoint-tail endpoint-prime endpoint-stat endpoint-overlay \
  endpoint-disabled endpoint-flushing pool-empty pool-misaligned pool-outside pool-head-active pool-next-malformed \
  pool-reserve-active pool-reserve-short pool-reserve-tail-malformed pool-last lengths accepted fifo immutable-in-flight submit-fails alloc-other \
  alloc-null reset-without-completion reset-when-idle double-completion wrong-count cancellation mode-change-drain \
  stale-foreign-buffer fuzz; do
  "$out/usb-tx-test" "$s"
  n=$((n + 1))
done
echo "usb-tx: $n scenarios passed; the adapter references only usb-tx-stock.h"
