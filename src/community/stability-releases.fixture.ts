// The base release days the Stability tests chart (sdk/machines/octatrack/base-releases.json as of 30 November 2026): the
// real file gains a day with every base build (octatrack-base.mjs --write), so a draft base built inside the tests' fixed
// November window must not change what they expect.
export const STABILITY_TEST_RELEASES = {
  schema: 1,
  releases: {
    '0.7.7': '2026-11-17', '0.7.8': '2026-11-17', '0.7.9': '2026-11-18', '0.7.10': '2026-11-18', '0.7.11': '2026-11-20',
    '0.7.12': '2026-11-20', '0.7.13': '2026-11-21', '0.8': '2026-11-22', '0.8.1': '2026-11-23', '0.8.2': '2026-11-23',
    '0.8.3': '2026-11-26', '0.8.4': '2026-11-27', '0.8.5': '2026-11-30',
  },
}
