# Checking the development app without a person

`pnpm dev-check` runs the development app on a throwaway data folder and drives it from outside: a fake cursor and idle source go in through the Node inspector, and screenshots of the page come out through the Chromium debugger. A person is not needed to move the mouse, and the real mouse is never moved. It is for development only: the scripts are not part of the packaged app, and nothing in them reads or writes the installed app's data or the data of a normal `pnpm dev` run.

Run it on Node 24, from `apps/desktop` (the app is started from there).

## What a run touches

- **A folder of its own.** `start` makes `mocha-check-<random>` in the system temporary folder, writes a small `settings.json` into it and starts the app there through `MOCHA_DEV_USER_DATA`. Everything the app writes (settings, database, Chromium storage, the single-instance lock) goes into that folder.
- **A proof, not a promise.** After the app starts, the harness asks it over the inspector where its data folder is. If that is not the run folder, it stops what it started and reports an error. Before `start` finishes, and before every `inject` and `capture`, it also reads who listens on 9223 and 9229 and refuses unless every listener is a process the run recorded, so another browser with remote debugging on one of those ports is never connected to or captured.
- **The loopback only.** The inspector listens on `127.0.0.1:9229` and the screenshot debugger on `127.0.0.1:9223`. The harness has no option for another host, refuses a debugger address that is not on 127.0.0.1, and stops the run if either port listens on more than the loopback. If either port is already in use, `start` starts nothing.
- **Its own processes.** `start` writes down every process it started, with each one's start time. `stop` stops only a recorded process whose start time still matches, one at a time, children first. A process number the system reused later has another start time and is left alone, and the same goes for anything else on the machine, such as Ollama. If the main process dies and leaves its children running, `stop` still stops them, and `clean` refuses to delete the folder while any of them is alive.
- **No keychain, no accounts.** The settings the harness writes have no AI key and no cloud provider, so nothing asks for the keychain. The browser companion is off unless the run is started with `--browser`. Reduce motion is a system setting that a run cannot change.
- **The installed Mocha.** If it is running, `start` prints a line saying two Mochas will be on screen, then goes on. The lock is per data folder, so the two do not collide.

## Commands

```sh
pnpm dev-check start [--look baby|adult] [--perch] [--sounds] [--browser]
pnpm dev-check comment <folder>
pnpm dev-check inject <folder> <script.json>
pnpm dev-check capture <folder> [--seconds N] [--every MS] [--page comment]
pnpm dev-check stop <folder>
pnpm dev-check clean <folder>
```

`start` prints the folder and the recorded processes as JSON. Every other command takes that folder, and refuses anything that is not a `mocha-check-` folder inside the system temporary folder. Development variables such as `MOCHA_DEV_STARE_MS=20000` are passed on if they are set in the shell that runs `start`.

`stop` stops the run and keeps the folder. It looks at the list again before each stop, so a process that left on its own because another one did is not an error, and it waits up to ten seconds for the rest to go. It prints `{"stopped": [...], "stillAlive": [...]}` and exits with an error only when something of the run is still alive. `clean` deletes the folder, the record and the screenshot folder (`<folder>.shots`), and refuses while the run, or any recorded part of it, is alive.

## A packaged smoke build

`pnpm dev-check start-packaged <Mocha Smoke.app> [--look baby|adult] [--perch] [--sounds] [--origin app|file]` runs a packaged build the same way, for checks that only a packaged app can answer, such as whether every window loads from `app://mocha/` (#287). It exists so that such a run never touches the installed Mocha. The build is made by hand and renamed (productName "Mocha Smoke", identifier `io.github.sudeatesoglu.mocha-smoke`); the command does not build or package anything.

- **Only a smoke build.** It refuses, and starts nothing and makes no folder, unless the bundle is a `.app` strictly inside the system temporary folder (links are resolved first), its `Info.plist` name and identifier are the smoke ones, and the `productName` in its `app.asar` `package.json` is "Mocha Smoke". The asar name is what the app reports as its own, so a bundle that still says "Mocha" is refused whatever else it says.
- **Its own data and keychain.** The program inside the bundle is started directly (never through `open`) with `--user-data-dir=<run folder>`, `--use-mock-keychain` and `--remote-debugging-port=9333`. The run folder and its `settings.json` are the same as for `start`. The mock keychain keeps Chromium from creating or reading any keychain item. Nothing reads the installed app's data folder or its keychain item.
- **The same proofs.** Port 9333 must be free before the start, must come up on 127.0.0.1 only, and must be held by a process the run recorded; `mocha.db` must appear in the run folder. If any of these fails the run stops what it started and reports why. Afterwards every window the app shows must have loaded from where `--origin` says, or the run is stopped. The default, `app`, is `app://mocha/` and nothing else. `file` is only for a build from before the app protocol (#287): every window must be a `file://` address inside the app's own `app.asar`, with at least one window and none still blank (the check waits a bounded time for a window that is still loading). The origin is written into the marker, so `capture` and `check-packaged` judge the windows the same way.
- **`capture` works, `inject` does not.** The inspector is switched off in a packaged build, so there is no fake cursor: `inject` on a packaged run is refused ("a packaged run has no inspector; inject works on start runs only"). `start-packaged` writes a small marker next to the run folder (`<folder>.run.json`, saying `packaged` and port 9333), and `capture` reads it to take screenshots on port 9333 instead of 9223. Before the first shot it checks that something listens on 9333, on 127.0.0.1 only, that every listener is a process the run recorded, and that every window loaded from the origin in the marker; a marker that is not exactly that is refused, and `capture` never falls back to the development port. A run with no marker is a development run, as before. `clean` removes the marker, and Chromium's log, with the other records.
- **Stop and clean** are the same commands as for a development run: `pnpm dev-check stop <folder>` and `pnpm dev-check clean <folder>`. `stop` stops everything first. For a packaged run it then reads Chromium's log once more, after every recorded process has exited, and exits with an error when something is still alive, when the log is missing, or when any line matches a deny pattern (below). It prints the pattern names and how many lines matched, and how many other error lines (noise) there were, never the text of a line, because a CI job log is public. A development run is stopped and reported as before.

### Checking a packaged run

`pnpm dev-check check-packaged <folder> [--seconds N]` (default 10, at most 600) reads a running packaged run and fails, with a JSON summary on stdout, unless all of this holds. It first runs the same ownership proofs as `capture`, then:

- **No page reports an error.** It opens every window's debugger (127.0.0.1:9333 only), turns on `Runtime` and `Log`, and watches for N seconds. An uncaught exception, a `console.error` or a log entry of level error fails the check.
- **Chromium's own log has no error of the app.** The run is started with `--enable-logging=file --log-file=<folder>.chrome.log`. A line that matches `:ERROR:CONSOLE`, `Uncaught`, `Refused to` (a content security policy block) or `net::ERR_` fails the check. Every other line at error level (the GPU process, for instance) is noise: it is counted and shown in the summary, never failed. A missing log fails too, because it means the switch was not honoured.
- **The pet is drawn.** A read-only evaluation on the overlay page finds the `#mocha` canvas, counts its fully opaque pixels and reads the look from the page's address (`?look=`). The check passes only when there are opaque pixels and the look is the one in the run's `settings.json`. It waits up to 20 seconds for the first drawing.

### The CI job

`.github/workflows/smoke.yml` runs this on a macOS runner so that no packaged app ever runs on a developer's machine. It runs for every pull request into `main`, and into `dev` when the change touches `apps/desktop/`, `packages/`, `pnpm-lock.yaml`, `package.json`, `.node-version` or the workflow itself. A cheap Linux job (`changes`) decides that from the list of changed files.

The job has no secrets and no signing variable, a read-only token, pinned actions, no stored credentials, a 30-minute limit and a concurrency group. It:

1. builds the app like `release.yml` does (`electron-vite build`, then `electron-builder --mac dir --arm64`, with the same `electron-builder.yml` and fuses), renamed to Mocha Smoke, into a new folder in the system temporary folder, and signs it ad hoc and verifies it (`codesign --verify --deep --strict`) when electron-builder skipped the signing;
2. for each look (Adult, then Baby): `start-packaged --look <look>`, `check-packaged`, `capture --seconds 3`, `collect`, then `stop` and `clean`, which run even when an earlier step failed;
3. scans what will be uploaded with `pnpm dev-check scan <folder>` and uploads it as the `packaged-smoke` artifact (kept 7 days) only when the scan passes.

`collect <folder> <outDir> --label baby|adult --check <file> --bundle <app>` adds one look to the artifact: the check's JSON to `summary.log`, and the screenshots as `adult-000.png`, `baby-000.png` and so on. It replaces only the exact run folder, the exact bundle path and the home folder with `<run>`, `<bundle>` and `~`. `scan` then fails the job on anything that is left in a file name or in the text of a file: an email address, a `/Users/` path or a private IP address (10/8, 172.16/12, 192.168/16, 169.254/16; 127.0.0.1 is allowed). It names the file and the kind, never the value.

The workflow uses the default origin, `app`, so the job fails unless every window loads from `app://mocha/` (#287).

## A comment on a page

Mocha comments when the extension tells it about a page. A run has no extension, so `start --browser` turns the browser companion on in the run's own settings, with a port and a token made for that run, and `comment <folder>` reports a made-up video page to the app's local API, the way the extension does. Mocha shows one of its own lines about five seconds later (AI is off in a run), or twenty seconds after its last comment; capture for long enough to see it. Each report is a new site, so each call can bring a new comment.

- The request goes to `127.0.0.1` only, and only when the app on the debug ports uses the run folder and every process listening on the API's port is one the run started. Anything else, and nothing is sent, so the installed Mocha is never told anything.
- The token is in the run folder's `settings.json` and in the request. No command prints it, and `clean` deletes it with the folder.
- The port is a random one above 49151, never Mocha's usual one, so a real extension stays paired with the real app.
- It works on a development run only.
- The bubble is a window of its own, so a plain `capture` does not show it. `capture <folder> --page comment` waits up to `--seconds` for that window to show words, takes screenshots of it until it closes, and fails when no comment shows. Start it right after `comment`.

### The CI job

The second job of `.github/workflows/smoke.yml`, **Dev-check with a comment on macOS**, does all of this on a macOS runner, so that the development app need not be started on a developer's machine. It runs for the same pull requests as the packaged smoke job and is not a required check. It starts the app with `--browser`, runs `comment`, captures the bubble, plays a short cursor script while capturing Mocha, then stops and cleans the run, also when a step failed, and fails when a process is left.

The screenshots (`comment-000.png`, `pet-000.png` and so on) and the commands' output are uploaded as the `dev-check-comment` artifact (kept 7 days), only when `scan <folder> --run <run folder>` passes: on top of the checks above, no file may hold the run's pairing token, which the scan reads from the run's settings and never prints. The job has no secrets, and AI is off in a run, so it calls no model.

## A cursor script

`inject` plays a script: a JSON list with one command per entry.

| Command | What it does |
| --- | --- |
| `{"move": {"x": 300, "y": 300}}` | puts the fake cursor there, on the screen; idle falls back to 0 |
| `{"move": {"x": -60, "y": 100, "of": "window"}}` | the same, counted from the top left of Mocha's window |
| `{"wait": 3000}` | lets 3000 ms pass |
| `{"rest": 8000}` | lets 8000 ms pass with the cursor still; idle counts up one second at a time |
| `{"jitter": {"px": 4, "ms": 8000}}` | wobbles the cursor by at most 4 px around where it is for 8000 ms, then puts it back |
| `{"idle": 40}` | sets idle to 40 s by hand |

`inject` swaps the app's cursor and idle readings for a fake, in the running development process only. The fake starts from the real readings, so nothing jumps, and stays in place when the script ends. Nothing is sent to the real mouse, and a restart of the app brings the real readings back. A script is checked before anything is changed, and a script that would run for more than an hour is refused.

`capture` takes screenshots of Mocha's page, one every `--every` ms (at least 50) for `--seconds` (up to 600), into `<folder>.shots` next to the run folder, and prints the file names. It begins at once, so start it in a second terminal just before `inject` when a script should be recorded.

## A worked example: the stare look

The idle stare (#274) should come when the cursor rests near Mocha, should not come again for jitter of 4 px or less, and should come again after a move of more than 4 px once the pause is over. A script for the first two:

```json
[
  { "move": { "x": 300, "y": 300 } },
  { "wait": 3000 },
  { "move": { "x": -60, "y": 100, "of": "window" } },
  { "rest": 6000 },
  { "jitter": { "px": 4, "ms": 8000 } }
]
```

1. `MOCHA_DEV_STARE_MS=20000 pnpm dev-check start --look adult --perch` and note the folder it prints.
2. In a second terminal, `pnpm dev-check capture <folder> --seconds 20 --every 150`.
3. In the first, `pnpm dev-check inject <folder> script.json`. The cursor appears 60 px to the left of the window and rests there, so Mocha looks at it; the jitter then must not start a new look.
4. Read the PNG files, then `pnpm dev-check stop <folder>` and `pnpm dev-check clean <folder>`.

The screenshots show what Mocha does with a cursor that is where the script put it. They do not say how the sprite looks to a person: that is still a call for a person to make, from a clip.
