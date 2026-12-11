# Micro Timing edge cases — MOP-530 / #2193 (29 Nov 2026)

Twin `dce64a781f8581b4…`, catalogue package
`8958a66f2942e4e0c5692c0cf075bab3c07e4f3347d716ac57405b1792cb6c47`.
Europe/London.

| Case | Result |
| --- | --- |
| LEVEL while playing | **PASS** — PLAY then LEVEL; LCD moved; transport stayed playing |
| USB remove TRIG EDIT open | **FAIL** — Accept-remove succeeded; no `RUNTIME_UI_OPEN` |
| Keep + power cycle | **PASS** — Keep persisted; post-PC footer `MT1:ON GRID` |

Shots: `media/hw-edge-*-mop530.png`. Project store also has
`media/mt-2193-edge-cases/` (full sequence).
