# Taking turns on the unit

Every agent session and terminal of one user on one computer shares each unit on its USB. Since 20 November 2026 the
device commands take turns on it by themselves (`scripts/unit-queue.mjs`), so nobody asks whether it is free:

- **One line per instrument.** Commands for the same instrument take turns; a command for another instrument goes beside
  them (an Octatrack boot no longer waits behind a Rytm rig run). The Octatrack's device commands below always take the
  Octatrack's line. For anything else, `--unit <machine>` (an id from `sdk/machines`, such as `analog-rytm-mkii`) on
  `status`, `hold`, `release` and `run` names the line; without it, the machine a `run` command's own path names
  (`npm run unit -- run -- python sdk/machines/analog-rytm-mkii/tools/…` is the Rytm's line; `sdk/octatrack/` and
  `sdk/octabam/` the Octatrack's), else `MODWERK_UNIT_LANE`, else the Octatrack's. `status` shows the Octatrack's line,
  then each other line with someone in it; `release` without `--unit` gives back this checkout's hold in whichever line
  it is. A checkout on a `main` from before 3 December 2026 queues every `run` on the Octatrack's line: merge `main` into
  each checkout before driving another instrument from it, or its runs and the new ones can meet on that instrument.

- **These wait in line,** in the order they came, and go ahead by themselves when their turn comes: `npm run device:test`,
  `device:qualify` and `device:price` (the whole run is one turn), `scripts/octatrack-bootsoak.mjs` (the whole batch),
  the `npm run device` commands that drive (`install`, `install-set`, `test`, `test-set`, `uninstall`, `recover`, `lifecycle`, `boot`, `flash`, `status`,
  `key`, `enc`, `fader`, `probe`, `meter`, and `do` with any step but the reads below), `scripts/device-send.py` lines
  that drive, and the frontend MCP's `device_install` and `device_verify` through readback. A waiting command prints who has the unit and
  its place in line; run it in the background. The commands a turn starts (the hardware check that `device:test` runs) are inside it.
- **Reads go beside another session's turn:** `screen`, `ui`, `state`, `mem`, `stats`, `loader`, `report`, `missing`, and
  `do` or `device-send.py` lines made only of `ui`, `screen`, `png:`, `mem:`, `state`, `stats`, `report`, `loader`,
  `missing`, `inventory`, `crash`, `stall`, `diaglog`, `saved`, `memory`, `dspmap` and at most a second of `w`. `status`
  is not a read: its HELLO moves on the upload session another process may be in ([one uploader owner](OCTATRACK_DRIVING.md)). Nor are
  `guard`, `cpu` and `gap`, which restart another run's measurement window. The MCP takes the turn for the moment it
  opens its link, since an opening link rolls back a transaction it finds left open; reads through an open link need none.
- **`serve` takes no turn:** it is the shared link. Its sender gates a line (`device-send.py`); a client that writes to
  its socket by other means is not queued.
- **By hand:** `npm run unit -- status` shows who has the unit, doing what, since when and until when, and who waits.
  `npm run unit -- hold --note "…" [--for 30m]` keeps it across several commands, or while the owner plays it: commands
  from the same checkout go ahead inside the hold, everyone else's wait. `release` gives it back, `hold` again extends
  it, and `npm run unit -- run --note "…" [--expect 15m] -- COMMAND` puts any other command in a turn.
- **Driving inside your own `test`: hold first.** A running `test` has the turn, and a driving `device-send.py` line from
  the same checkout waits behind it like anyone's: its keys arrive after the test restored the previous set, on a unit without the
  module, and its screenshots show stock (17 December 2026). Run `npm run unit -- hold`, then the `test`, then the
  lines, and `release` at the end. "Waiting for the unit" in a sender's output means its steps missed the test.
- **Several runs in one session** (a release's `test:procedure`, its rerun, the screenshots, the put-back): keep the turn
  between them, or another session takes the unit in the seconds between two commands (25 November 2026, twice in one
  release). `run --keep 10m` keeps the turn this checkout's for that long after its command ends, and
  `MODWERK_UNIT_KEEP=10m` does the same for every command that takes the turn (`device:test`, `device:price`, the
  `npm run device` commands, and `test:procedure`'s unit steps:
  `MODWERK_UNIT_KEEP=10m npm run test:procedure -- …`). The checkout's next command goes ahead inside the kept turn and
  keeps it again; `release` gives it back sooner. A kept turn has no grace: past its time, with nothing of its own
  running, the next in line takes over. For a session you know will be long, `hold --for 1h` up front does the same.
- **Priority, the owner's call:** `run --priority "why"` (or `hold --priority "why"`) puts that command first in line,
  ahead of everyone who waited before it, behind earlier priority waiters; each one it overtakes is told who and why.
  Whoever has the unit is asked, never forced: `status` shows "ASKED TO GIVE IT BACK", `status --json` gives
  `priority`, and a `run` or device command holding the turn prints it once. A long script gives the unit back at its
  next safe point (between steps, after a rollback); nothing ends a live turn. A kept turn with nothing of its own
  running gives way at once, and a run does not keep its turn while a priority waiter is first. Use it when the owner
  says a release goes first ("release this before the long pricing run"), not to skip a line you find slow.
- **A holder that is gone or late:** a turn whose processes are gone (a crash, a kill) ends, and the next in line is
  told to check the unit first: a test the dead holder started may still run (`do inventory`, then `recover`). A live
  turn five minutes past its expected end is reported to `status` and to the waiters, never taken over, since that
  would end its test; `release --force` is the owner's call for one that is stuck. A hold ten minutes past its time,
  with nothing of its own running, ends once someone waits.
- **Emulators need no turn:** `--emulator`, or `MODWERK_UNIT=emulator` for the scripts. The queue lives per user
  (Linux `~/.local/state/modwerk/unit-queue`, macOS `~/Library/Application Support/modwerk/unit-queue`, Windows
  `%LOCALAPPDATA%\modwerk\unit-queue`; `MODWERK_UNIT_DIR` moves it), shared by every clone and worktree: the Octatrack's
  line is that folder, as before lines per instrument, and another machine's is `lanes/<machine>` in it. Sessions in WSL
  and on its Windows host keep separate queues.
- The queue replaces only asking whether the unit is free. What runs on the developer's unit still needs their OK (on
  the owner's computer it stands, [OWNER_OPERATIONS.md](OWNER_OPERATIONS.md)), and power cycles, flashing and installs stay
  as [driving the Octatrack](OCTATRACK_DRIVING.md) says. A go that reaches a session only through another session is
  not that OK, and its permission check refuses the unit commands: before leaving the unit unattended, give each
  session that will drive it the go yourself.
