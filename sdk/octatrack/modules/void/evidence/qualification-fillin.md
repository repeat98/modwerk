# Qualification fill-in (after unit stages 1–3)

Paste into `octamod.module.json` → `tests.qualification` only with numbers and reports you actually took. Prefills below are software-only.

## Known before hardware

| Field | Value |
|---|---|
| `moduleVersion` | `0.1.0-experimental` |
| `sourceSha256` | `0e489bf772ed79b0623d8c23b5e2c7430392ce0322f37eecf8bdbd052fb82550` |
| Package SHA-256 (USB) | `333dd706bd70bfbf4248e469c1de641cda8d53060e434379e611e2a73512336c` |
| Perf stamp | `c534edb6bf361b3eeac8b87e2ff42e193af97db754c6ae629a215845ed81ec5b` |
| DSP static worst | 375 cycles/sample · `cycle_count.py` |
| DSP measured | 289.1 instructions/sample · `perf.py bench` |
| Instances / core claim | 4 → 1500 / 3120 usable |
| Program words | 1266 (dsp package) |
| State words | 132 (declared) |
| Buffer | 0 |

## Must come from the unit

| Field | Source |
|---|---|
| `imageSha256` | USB package or base identity you tested |
| `hardware` | functional report: model, date, tester, summary, limitations |
| `resources.cpuPrice` | `device:price --write` |
| `evidence/frame-cost.json` | `device:price --curve … --write-costs` |
| `access.screenshots` + `media/*` | capture-plan.json run |
| Persistence / multi-instance lines | runbook H4–H6, P4, I1 |

## Hardware stub shape

```json
"hardware": {
  "kind": "functional",
  "status": "reported",
  "model": "MKII",
  "date": "YYYY-MM-DD",
  "tester": "ilia-murzinov",
  "imageSha256": "<package or base sha>",
  "summary": "<what you ran and heard>",
  "limitations": [
    "…",
    "Known issue: Mute Modes OTFX may leave scrape audible."
  ]
}
```

## Memory regions (software; confirm wording after price)

- DSP P: 1266 words × 24-bit, shared per core placement  
- Instance state: 132 words in r7  
- No FX Y buffer  

Bind reports to TESTING.md + `evidence/unit-runbook.md` results.
