#!/bin/sh
set -eu
cd "$(dirname "$0")"
: "${DSP56300:?set DSP56300 to a dsp56300 emulator checkout with its build/ folder}"
: "${DSP_ASM:=${ELEKLOADER_DSP_ASM:?set DSP_ASM or ELEKLOADER_DSP_ASM (npm run upstream:tools)}}"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
"$DSP_ASM" -in gain.asm -org 100 -out "$out/gain.bin"
"$DSP_ASM" -in filter.asm -org 200 -out "$out/filter.bin"
"$DSP_ASM" -in mix.asm -org 300 -out "$out/mix.bin"
"$DSP_ASM" -in linear.asm -org 500 -out "$out/linear.bin"
cc -O2 -c control.c -o "$out/control.o"
cc -O2 -c perl.c -o "$out/perl.o"
src="$DSP56300/source"
lib="$DSP56300/build/source"
c++ -O2 -std=c++17 -DNDEBUG -DDSP56300_DEBUGGER=0 -DASMJIT_STATIC -I"$src" -I"$src/asmjit/src" dsp_test.cpp "$out/perl.o" "$out/control.o" "$lib/dsp56kEmu/libdsp56kEmu.a" "$lib/dsp56kBase/libdsp56kBase.a" "$lib/asmjit/libasmjit.a" -lpthread -o "$out/probe"
if [ "$#" -eq 0 ]; then set -- "$out/linear.bin"; fi
"$out/probe" "$out/gain.bin" "$out/filter.bin" "$out/mix.bin" "$@"
