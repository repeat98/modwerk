#!/bin/sh
# Builds and runs the receive binding's host test (usb-rx.c), then, with a ColdFire toolchain: builds usb-rx.c and the
# router shim, requires the shim to replay exactly the 8 bytes usb-link-bindings.json guards at 0x4011ffda (by
# SHA-256, no stock bytes), and requires both objects to reach nothing but the link entry and the resume address.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
bindings="$here/../../usb-link-bindings.json"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
CC=${CC:-cc}
CFLAGS=${CFLAGS:-}
"$CC" $CFLAGS -std=c11 -O2 -Wall -Wextra -Werror -Wconversion "$here/usb-rx.c" "$here/tests/usb-rx-test.c" -o "$out/usb-rx-test"
n=0
for s in stock-passes usb-taken other-sources-left malformed-left negative-length; do
  "$out/usb-rx-test" "$s"
  n=$((n + 1))
done
if command -v m68k-elf-gcc >/dev/null 2>&1; then
  m68k-elf-gcc -mcpu=54455 -Os -std=c11 -Wall -Wextra -Werror -ffreestanding -fno-builtin -c "$here/usb-rx.c" -o "$out/usb-rx.cf.o"
  m68k-elf-as -mcpu=54455 -o "$out/shim.o" "$here/usb-rx-os117.s"
  [ "$(m68k-elf-nm -u "$out/usb-rx.cf.o" | awk '{print $2}')" = "mw_link_rx" ] || { echo "usb-rx.o references more than mw_link_rx" >&2; exit 1; }
  [ "$(m68k-elf-nm -u "$out/shim.o" | awk '{print $2}' | sort | tr '\n' ' ')" = "dt2_rx_admit dt2_rx_router_resume " ] \
    || { echo "the router shim references more than dt2_rx_admit and its resume address" >&2; exit 1; }
  m68k-elf-objcopy -O binary -j .run "$out/shim.o" "$out/shim.bin"
  from=$(m68k-elf-nm "$out/shim.o" | awk '$3 == "dt2_rx_replay" {print $1}')
  to=$(m68k-elf-nm "$out/shim.o" | awk '$3 == "dt2_rx_replay_end" {print $1}')
  replay=$(python3 -I -c 'import hashlib,sys; b=open(sys.argv[1],"rb").read()[int(sys.argv[2],16):int(sys.argv[3],16)]; print(len(b), hashlib.sha256(b).hexdigest())' "$out/shim.bin" "$from" "$to")
  guard=$(python3 -I -c 'import json,sys; g=[g for g in json.load(open(sys.argv[1]))["guards"] if g["address"]=="0x4011ffda"]; assert len(g)==1; print(g[0]["length"], g[0]["sha256"])' "$bindings")
  [ "$replay" = "$guard" ] || { echo "the shim's replayed instructions ($replay) are not the guarded router bytes ($guard)" >&2; exit 1; }
  echo "usb-rx: ColdFire build $(m68k-elf-size "$out/usb-rx.cf.o" "$out/shim.o" | awk 'NR>1{t+=$1;b+=$3} END{print t" B text, "b" B bss"}'); replay matches the 0x4011ffda guard"
fi
echo "usb-rx: $n scenarios passed"
