# Digitakt II development FX layout 5

On 18 December 2026 the developer build QV01 linked with USB machines enabled and
the QVerb descriptor from [#3029](https://github.com/repeat98/modwerk/pull/3029).
The controller and dispatcher support a track insert or a send. **Hardware playback is untested.**
The owner’s unit reported 0.3.1, controller set `6bcc570c`, five modules live. That receiver
cannot take slot 16. The USB check read identity only.

## Test procedure

The working changes on `6931717d7648` became `09af748a0`. The development base had
SHA-256 `3aae00a3ab94e455738635ba681ddf2110cc9dbbcf6de09f2b0a2b1bcdc72fad`.
OS 1.17 linked to image `8ceb3ef3c4e002a4e6b1ed60785b442cd64b8908625b92c4ce1d8fd313a973e1`,
controller set `da33c5d6`, 158,368 bytes. The local factory-bank package was 88,672 bytes,
SHA-256 `dc6f95d153bbd986693a7e62ec56af15695ffd83fee6a6e8e0841c747c7613fb`.

```sh
npm run test:procedure -- --base digitakt-ii --stock "$STOCK" --elemod "$BASE" --label QV01 --no-unit --no-emulator
```

The procedure took 529 seconds. Step 1 ran the SDK checks (1,194 cases executed, 93 skips).
Step 3 linked and identified the build. Both passed. The Digitakt II has no automated
combination, DSP model or emulator steps in this procedure. Steps 6–12 require a unit.
The checks below ran separately.

| Case | Risk | Method | Result |
|---|---|---|---|
| Slot 16 on tracks 1–16 | A fifth bit could change a neighbour’s choice | Staged controller frame with slots 13, 15 and 16 and echo | Passed |
| Three send numbers | Track code 12 could select Air Chorus on sends | Staged frame plus SHARC dispatcher tests with USB machines on and off | Passed |
| Independent delay lines | One channel could overwrite a tail | SHARC instruction harness checked all 19 init and render addresses. Host compared 16 interleaved voices over 2,200 blocks each with isolated renders | Passed offline |
| Guard and kit | An expensive second pick could displace a playing effect | Controller tests selected an insert, tried a second and a send, removed and recalled it, then tested the send alone | First admitted, additions refused, send fully wet, two overloaded windows braked the send |
| Partial and oversized package | Stale code might run before confirmation | Controller and dispatcher tests exercised out-of-range packets, gaps, resets, readiness and missing replies | Passed |
| Whole package and Undo | An interrupted set change could affect another engine | Separate host loader rehearsal verified all 2,770 payload blocks and Undo. A second run with the optional VRBN record loaded all 16 packages (262,080 bytes) | All 15 other slots stayed ready after Undo. No audio ran in this test |
| Native timing | External memory cost may exceed the simulated price | SHARC simulator with L2 data, 76 programs, 32 active blocks each | All matched host. Peak 131,216 cycles. DDR cost unmeasured |
| Release binding | An opt-in path could change a public build | Rebuilt 1.17 on the module branch, the unmodified cumulative base and this base | Module branch matched the release pin `7747115e`. Both cumulative builds gave the same `bc94bc31`, different from the release pin. No pin change |
| Disconnect, expiry, full pool, project recall, cold starts and prolonged playback | The host cannot show unit behaviour or persistent recovery | [Full release plan](../../sdk/machines/digitakt-ii/RELEASE_TESTS.md) | Not run |

## Remaining unit work

The base maintainer needs a matched controller and sound chip. RAM boot alone leaves the
installed receiver. Check the DDR range under load, listen to each placement separately,
capture peak cost, try changes while playing, verify recovery and the original inventory,
and complete the full release plan before promotion.
