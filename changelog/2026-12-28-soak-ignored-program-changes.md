The Octatrack soak (`scripts/octatrack-soak.mjs`, step 8 of `npm run test:procedure`) now fails when it sent program changes and the pattern never changed, and says what to switch on in PROJECT > MIDI > SYNC. It used to print "passed" for a project that ignores them.
The preflight finds PROG CH RECV off in seconds, before anything is built or installed.
