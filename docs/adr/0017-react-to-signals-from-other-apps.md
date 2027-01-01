# ADR-0017: Let Mocha react to a few signals from other apps, read-only and on this Mac

- **Status:** Accepted
- **Date:** 2027-01-01
- **Amends:** [ADR-0013](0013-how-mocha-uses-ai.md): Mocha may read a few signals from other apps to change how it moves; the model still never sees them

## Context

Mocha reacts to the user's rest and, as far as the user allows, to the browser (ADR-0012). It notices nothing else: music playing in Spotify or Music, a full-screen window or a call leave it behaving as usual. Dancing to music and keeping still in a meeting would make it better company.

These signals come from other apps and from the system, which neither ADR-0012 nor ADR-0013 covers, so what Mocha may read has to be decided before any code. Mocha is ad-hoc signed, so macOS ties a permission grant to one build and asks again after every update.

## Decision

We will let Mocha read a small set of signals from outside, only to change how it moves.

**The signals:**
- **Music:** whether Spotify or Music is playing, and where they announce it, the genre, from the notifications the two apps broadcast to the system. Those notifications are expected to carry more, such as the track and the artist: Mocha reads only the playing state and the genre from what arrives, and drops the rest at once. Spotify announces no genre, so for it Mocha uses only the playing state; reading anything else, such as the track, its id or the artist, stays out.
- **Full screen:** whether a window fills the display, from window sizes only, never titles or contents.
- **Calls:** whether the camera or microphone is in use, never what they capture.
- **Power:** whether the Mac runs on battery.

A new signal, or a new use of one of these, needs a new decision.

**Read-only.** Mocha never controls, opens or asks another app to do anything.

**Opt-in.** Each signal has its own switch, off by default. Turning it off stops the reading at once.

**Nothing leaves the Mac.** The signals and anything derived from them go into no prompt, to a local model or to Claude, and are sent nowhere. Letting the chat mention the current track would be a separate decision.

**Nothing stored but counts.** Values are held in memory only while they are used. No track, artist, album, genre or app name is written to disk or to a log; at most, numbers such as how often Mocha danced are kept.

**No permission prompts.** Only signals that macOS gives without asking the user are read. If one turns out to need a permission, Mocha does without it until this is decided again.

**Quiet company.** Mocha never speaks or shows a bubble because of music. It does not dance or move for a signal during quiet hours, a focus session, a pause or with Reduce motion on, and it keeps still in a full-screen window or a call.

## Alternatives considered

- **AppleScript to ask the music apps:** works without notifications, but macOS asks the user to let Mocha control each app, again after every update, and it can control them, which is more than reading.
- **The system's Now Playing (MediaRemote):** covers every player, but Apple closed it to other apps in macOS 15.4 and the known workaround may stop working.
- **Listening to the system audio for the beat:** dances in time with anything, but asks for an audio recording permission and hears everything the Mac plays.
- **The Spotify Web API or a tempo service:** needs an account or a key and sends what the user listens to off the Mac.
- **Reading window titles or keystrokes:** far more than these reactions need, behind the Screen Recording and Input Monitoring permissions.
- **Not reacting at all:** the most private, but the user wants a companion that notices what is going on.

## Consequences

- Settings gets a switch per signal, and the README's privacy promise gains an account of each.
- Confirmed on a real Mac for Spotify, with a development listener that recorded only field names, types and the playing state: it broadcasts `com.spotify.client.PlaybackStateChanged` with a `Player State` field, seen as `Playing` and `Paused`, and no `Genre` field. The same state can arrive several times within seconds, so a repeat is normal.
- Not verified: anything from Apple Music; a stopped or quit player; receiving these notifications in the packaged app; and reading whether the camera or microphone is in use.
- A notification only comes on a change, so music already playing when Mocha starts is not known until the next change. This follows from the mechanism and was not tested.
- Reading full screen and calls is expected to need a small native helper, shipped and signed with the app.
- Other players are not noticed in the first version.
- Music apps can change or drop their notifications at any time; Mocha then simply does not dance.
