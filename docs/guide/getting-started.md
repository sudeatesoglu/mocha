# Getting started

Mocha lives in the corner of your screen on macOS.

1. [Download the DMG](https://github.com/sudeatesoglu/mocha/releases/latest) for your Mac (`arm64` for Apple Silicon) and drag **Mocha** into **Applications**.
2. Open Mocha. This early version isn't notarized by Apple yet, so the first time you need to allow it: **System Settings → Privacy & Security → Open Anyway**.
3. Look for the top hat in your menu bar. That is where you see today's numbers, start a focus session, open the Tower and Settings, pause and quit.

## Around Mocha

- **Pet it** by moving your cursor onto it. Four quick clicks make it dizzy. With sounds on, rest the cursor on it for a moment and it caws, at most once in 20 seconds and never while it keeps quiet.
- **Drag it** anywhere; it remembers the spot. Clicks pass through everywhere except Mocha itself.
- **Double-click it**, or choose **Open Tower**, to visit its room. If you have turned on the chat, **Talk** has **New chat**, **Past chats** and **What Mocha remembers** (see [Mocha with AI](./ai)).
- **Focus with Mocha** from the menu bar for a 25, 40 or 50-minute session: Mocha reads next to you, and a break starts when the time is up.
- **Breaks** can include a short ritual: Breathe, Rest eyes or Stretch. Move gently and only as far as feels comfortable. Skip any step that hurts or doesn't suit your body.
- **Settings** hold the lengths of work and breaks, quiet hours, opening at login, sounds, how Mocha looks, the browser extension and AI.

## Appearance

Mocha has two looks: **Baby Mocha** and **Adult Mocha**. Choose between them in **Settings → Appearance**; the change applies at once, and Mocha stays where its feet were. If Mocha is flying to a new perch, the change waits: try again when it has landed.

- **Existing installs keep Baby Mocha.** A fresh install starts as Adult Mocha. Both looks are in the Appearance section.
- **Each look keeps its own hat and scarf.** What Mocha wears is set in the Tower, for the look that is shown. Your earlier choices belong to Baby Mocha.

Want Mocha to keep you company in the browser too? See [the browser extension](./browser-extension).

Want to chat with Mocha or let it write its own comments? See [Mocha with AI](./ai).

## Sounds and credits

Mocha's sounds are off until you turn them on in Settings. Most are tiny chiptune phrases made on the fly. The one recording is the raven's call.

- **Raven call:** NPS/David Restivo, public domain (a work of the US Government, 17 USC 105).
- **Source:** [Yellowstone sound library, Common Raven, 001](https://commons.wikimedia.org/wiki/File:Yellowstone_sound_library_-_Common_Raven_-_001.mp3) on Wikimedia Commons.
- **How the clip was cut,** so you can make it again:
  1. Decode the mp3 to 48 kHz mono, 16-bit WAV: `afconvert -f WAVE -d LEI16 -c 1 source.mp3 source.wav`.
  2. Keep 6.55 s to 6.95 s of the source (0.4 s, one call with the geyser bubbling around it).
  3. Fade in over 5 ms and out over 40 ms, then scale the peak to -3 dBFS.
  4. The result is `apps/desktop/src/renderer/sounds/caw.wav`. The player plays it at a gain of 0.087 (`SAMPLES.caw.gain`), which puts its loudness where the earlier synthesized caw was.
