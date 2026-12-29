# Checking the development app without a person

`pnpm dev-check` runs the development app on a throwaway data folder and drives it from outside: a fake cursor and idle source go in through the Node inspector, and screenshots of the page come out through the Chromium debugger. A person is not needed to move the mouse, and the real mouse is never moved. It is for development only: the scripts are not part of the packaged app, and nothing in them reads or writes the installed app's data or the data of a normal `pnpm dev` run.

Run it on Node 24, from `apps/desktop` (the app is started from there).

## What a run touches

- **A folder of its own.** `start` makes `mocha-check-<random>` in the system temporary folder, writes a small `settings.json` into it and starts the app there through `MOCHA_DEV_USER_DATA`. Everything the app writes (settings, database, Chromium storage, the single-instance lock) goes into that folder.
- **A proof, not a promise.** After the app starts, the harness asks it over the inspector where its data folder is. If that is not the run folder, it stops what it started and reports an error. Before `start` finishes, and before every `inject` and `capture`, it also reads who listens on 9223 and 9229 and refuses unless every listener is a process the run recorded, so another browser with remote debugging on one of those ports is never connected to or captured.
- **The loopback only.** The inspector listens on `127.0.0.1:9229` and the screenshot debugger on `127.0.0.1:9223`. The harness has no option for another host, refuses a debugger address that is not on 127.0.0.1, and stops the run if either port listens on more than the loopback. If either port is already in use, `start` starts nothing.
- **Its own processes.** `start` writes down every process it started, with each one's start time. `stop` stops only a recorded process whose start time still matches, one at a time, children first. A process number the system reused later has another start time and is left alone, and the same goes for anything else on the machine, such as Ollama. If the main process dies and leaves its children running, `stop` still stops them, and `clean` refuses to delete the folder while any of them is alive.
- **No keychain, no accounts.** The settings the harness writes have no AI key, no browser companion and no cloud provider, so nothing asks for the keychain. Reduce motion is a system setting that a run cannot change.
- **The installed Mocha.** If it is running, `start` prints a line saying two Mochas will be on screen, then goes on. The lock is per data folder, so the two do not collide.

## Commands

```sh
pnpm dev-check start [--look baby|adult] [--perch] [--sounds]
pnpm dev-check inject <folder> <script.json>
pnpm dev-check capture <folder> [--seconds N] [--every MS]
pnpm dev-check stop <folder>
pnpm dev-check clean <folder>
```

`start` prints the folder and the recorded processes as JSON. Every other command takes that folder, and refuses anything that is not a `mocha-check-` folder inside the system temporary folder. Development variables such as `MOCHA_DEV_STARE_MS=20000` are passed on if they are set in the shell that runs `start`.

`stop` stops the run and keeps the folder. It looks at the list again before each stop, so a process that left on its own because another one did is not an error, and it waits up to ten seconds for the rest to go. It prints `{"stopped": [...], "stillAlive": [...]}` and exits with an error only when something of the run is still alive. `clean` deletes the folder, the record and the screenshot folder (`<folder>.shots`), and refuses while the run, or any recorded part of it, is alive.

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
