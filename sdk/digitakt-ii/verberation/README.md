# Verberation engine

The [module](../modules/verberation/README.md) registers VRBN on Digitakt II. The stereo C engine uses 32-frame blocks at 48 kHz. One track or send needs 75,956 bytes of state. Each has its own moving ring and predelay. A read checks the age of the state so changing tracks need not clear a whole ring in one audio block.

Run from the repository root with Node 24, a C compiler and the Selache tools on PATH.

~~~sh
npm run selache:build
python3 -B sdk/digitakt-ii/verberation/tests/simulator.py
cd sdk/digitakt-ii/verberation
cc -std=c11 -O2 -ffp-contract=off -Wall -Wextra -Werror -fsanitize=undefined,bounds -fno-sanitize-recover=all tests/render.c src/fx_verberation.c -lm -o /tmp/verberation-test
/tmp/verberation-test
~~~

The simulator check compares the same engine compiled for the host and SHARC. The host test checks impulse timing, decay, dry output, gate behaviour and state isolation. Neither establishes a listening match with the Octatrack. See [the USB measurements](../modules/verberation/TESTING.md) and [licence notices](LICENSE).
