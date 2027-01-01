# Playback signals (#352)

A development-only listener that records what Spotify and Music announce when playback
changes, so a reaction to it can be designed (ADR-0017). It is not part of Mocha and is
never packaged.

From `apps/desktop`, on Node 24:

```sh
pnpm exec electron scripts/playback-signals/listen.ts
```

Then play and pause a track in each app yourself. The listener never opens or controls them.
It stops after ten minutes, or on Ctrl-C. Each event is printed and written to
`events.log` in a new `/tmp/mocha-playback-*` folder, whose path it prints at the start.

For each notification it records the time, the notification's name (which says which app),
the field names and each value's type. The only value it records is the playback state, as
`Playing`, `Paused`, `Stopped` or `other`. For the genre it records only whether it is there
and its type. No track, artist, album or id is written.

`--self-test` listens only to a made-up notification that it posts itself.

## Not yet confirmed

The listener has not been run against Spotify or Music. The self-test passed: it started, no
window of it was seen, and it logged the made-up notification as expected. A brief Dock icon
at launch is possible, since macOS listed it as a foreground app for a moment before the
policy that hides it applied. Still to be seen on a real Mac:

- whether a Dock icon or a permission prompt actually shows on screen;
- that the two apps still send these notifications, and what they carry;
- that the playback state is in a field called `Player State` and the genre in `Genre`.
