# Retimer testing

Record what you ran, on which build and which unit, and what you saw. "Not tested" is a valid answer; never write a result you did not observe, and keep emulator runs apart from hardware ones.

## Host

8 December 2026, Windows, Python 3: `python3 -B test_retimer.py`, 17 tests of the cycle scheduler model (`retimer_model.py`), all passed. This tests the model only: no build of the module exists yet.

## On the unit

Not tested: there is no build that plays yet.

## Stock flows

Not tested. List the stock flows you compared with and without the module (docs/module-guides/README.md, Leave stock flows alone).

## Performance

Not measured. Listing it needs evidence/performance.json: npm run perf:audit -- template coldfire (docs/MODULE_PERFORMANCE.md).
