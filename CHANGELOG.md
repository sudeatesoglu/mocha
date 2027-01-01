# Changelog

All notable changes to Mocha are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- The chat knows the present moment: the day and time, how long since you last talked and what Mocha is doing. With **Let the chat see what you browse** on, it also knows what Mocha just said in its bubbles, so you can ask what it meant; those lines stay in memory only, unless you answer one. With Claude as the model, all of this goes to Anthropic ([#369](https://github.com/sudeatesoglu/mocha/issues/369))
- With that switch on, **Answer** in the Tower opens the chat on what Mocha just said, so you can reply to it. A line you answer, which may mention the page you were on, is saved with that chat; one you do not answer is never saved ([#376](https://github.com/sudeatesoglu/mocha/issues/376))

### Changed

- Mocha has a voice of its own in the chat: a few tastes that stay the same, it picks when you ask it to, asks fewer questions, and puts kindness first when you are upset ([#380](https://github.com/sudeatesoglu/mocha/issues/380))
- Mocha now suggests `gemma4:12b` as the local model, an 8 GB download: in our test its Turkish was much clearer than `qwen3.5:9b`'s, though it answers more slowly. On a Mac with less memory it now suggests `gemma3:4b`. A model you already picked stays as it is ([#365](https://github.com/sudeatesoglu/mocha/issues/365), [#371](https://github.com/sudeatesoglu/mocha/issues/371))
- With your own Claude key, **Claude Sonnet** is now Sonnet 5.6, and a saved choice of Sonnet moves to it. Mocha asks Claude for low effort, turns thinking off on Haiku, and leaves room for 1,500 tokens an answer, since thinking counts toward that limit; its log notes why each answer ended, with token counts and never the text ([#349](https://github.com/sudeatesoglu/mocha/issues/349))

### Fixed

- A long chat with a local model is no longer cut off without a word: Mocha asks Ollama for a context large enough for its prompts, sums up only the newest part of a very long chat, and notes in its log how each local answer ended, with token counts and never the text ([#347](https://github.com/sudeatesoglu/mocha/issues/347))

## [0.8.0] - 2026-12-31

"Grown up": Mocha gets a second, larger look that breathes, hops, stares and caws, can fly to a new perch now and then, and can build a small profile of you from your chats that you see and change in the Tower, each only if you turn it on.

### Added

- A second look, **Adult Mocha**, a larger pixel-art raven with raised head feathers, a readable eye that follows your cursor, its own hat, scarf, bow tie, pendant, feather and flower, and many more poses: it breathes, hops, ruffles its feathers and turns its head, and the Stretch ritual has its own shrugs, reach and leans. In the Breathe ritual a small pale cloud leaves its beak on every out-breath. Choose between **Baby Mocha** and **Adult Mocha** in **Settings → Appearance**; the change applies at once and each look keeps its own hat and scarf. A fresh install starts as Adult; an existing install keeps Baby ([#283](https://github.com/sudeatesoglu/mocha/pull/283), [#284](https://github.com/sudeatesoglu/mocha/pull/284), [#285](https://github.com/sudeatesoglu/mocha/pull/285), [#288](https://github.com/sudeatesoglu/mocha/pull/288), [#291](https://github.com/sudeatesoglu/mocha/pull/291), [#294](https://github.com/sudeatesoglu/mocha/pull/294), [#296](https://github.com/sudeatesoglu/mocha/pull/296))
- Mocha can fly to a new perch now and then, if you turn on **Let Mocha change its perch now and then** (off by default): every 20 to 40 minutes it takes off, glides along the edge of the screen with wingbeats, a gentle bob and a sway, and lands on a new spot, turned to face the way it flew. It never flies while you are away, paused or on a break, and never if your Mac is set to reduce motion ([#252](https://github.com/sudeatesoglu/mocha/pull/252), [#253](https://github.com/sudeatesoglu/mocha/pull/253), [#260](https://github.com/sudeatesoglu/mocha/pull/260), [#262](https://github.com/sudeatesoglu/mocha/pull/262), [#272](https://github.com/sudeatesoglu/mocha/pull/272), [#276](https://github.com/sudeatesoglu/mocha/pull/276))
- Chat has more room and more ways out: a bigger box that grows as you type and keeps line breaks (Enter sends, Shift+Enter adds a line); **Stop** while an answer is on its way; your message back in the box with **Retry** when an answer fails; **New chat** to end the conversation without deleting it; and **Past chats** in the Tower, each with its summary, where you can delete one (the memories Mocha kept from it stay, under **What Mocha remembers**) ([#249](https://github.com/sudeatesoglu/mocha/pull/249), [#250](https://github.com/sudeatesoglu/mocha/pull/250), [#255](https://github.com/sudeatesoglu/mocha/pull/255), [#257](https://github.com/sudeatesoglu/mocha/pull/257), [#259](https://github.com/sudeatesoglu/mocha/pull/259), [#261](https://github.com/sudeatesoglu/mocha/pull/261), [#267](https://github.com/sudeatesoglu/mocha/pull/267))
- Ask Mocha about your week, if you turn on **Let Mocha see my last week’s numbers in chat** (off by default): the chat then sees the past seven days' minutes worked, breaks and longest stretch, so "how was my week?" gets an answer from real numbers. With Claude as the model, these numbers go to Anthropic with your messages, and the switch says so ([#264](https://github.com/sudeatesoglu/mocha/pull/264), [#273](https://github.com/sudeatesoglu/mocha/pull/273))
- Mocha turns to look at you, on Adult Mocha: after it has been still for a while, after it lands, and with a startle when your cursor rests close by without touching it. It never stares within ten seconds of a key press, while you are away, paused or on a break, or more than four times an hour, and never startles with reduce motion on. Baby Mocha has no staring art and does not do it ([#277](https://github.com/sudeatesoglu/mocha/pull/277), [#281](https://github.com/sudeatesoglu/mocha/pull/281), [#286](https://github.com/sudeatesoglu/mocha/pull/286), [#299](https://github.com/sudeatesoglu/mocha/pull/299))
- Mocha caws when you rest the pointer on it, if **Play sounds** is on: a short recorded raven call, at most once in 20 seconds and never while Mocha keeps quiet, in place of the old chirp on hover. Adult Mocha opens its beak, after the hop has finished ([#279](https://github.com/sudeatesoglu/mocha/pull/279), [#289](https://github.com/sudeatesoglu/mocha/pull/289), [#290](https://github.com/sudeatesoglu/mocha/pull/290))
- Mocha can build a small profile of you from your chats: how you like to be addressed, your interests, what you are working on, what you dislike and how you work. In the Tower, choose **Profile** in the chat to see each item, edit it, pin it, delete it or clear the profile; an edit pins the item, and **Forget everything** clears it too. With Claude as the model your profile is sent with your chat messages; with a local model it stays on this Mac. Nothing is built while the chat is off, and health, religion, politics, sexuality, relationships, money and exact locations are never kept. An item you delete is not learned again; the Profile view then says Mocha's memories may still mention it and links to **What Mocha remembers**. Placeholders like "None", repeats and one-word filler are left out ([ADR-0016](docs/adr/0016-let-mocha-build-a-profile-of-the-user.md), [#318](https://github.com/sudeatesoglu/mocha/issues/318), [#331](https://github.com/sudeatesoglu/mocha/pull/331), [#332](https://github.com/sudeatesoglu/mocha/pull/332), [#336](https://github.com/sudeatesoglu/mocha/pull/336), [#337](https://github.com/sudeatesoglu/mocha/pull/337), [#340](https://github.com/sudeatesoglu/mocha/pull/340), [#341](https://github.com/sudeatesoglu/mocha/pull/341), [#343](https://github.com/sudeatesoglu/mocha/pull/343))

### Changed

- The Stretch ritual says, before it starts and during it, "Move gently and only as far as feels comfortable. Skip any step that hurts or doesn't suit your body." ([#295](https://github.com/sudeatesoglu/mocha/pull/295))
- For contributors: `pnpm dev-check` can now also start, check and screenshot a packaged build on a throwaway folder, and a CI job runs that on macOS for every look ([docs](docs/dev-check.md), [#306](https://github.com/sudeatesoglu/mocha/pull/306), [#309](https://github.com/sudeatesoglu/mocha/pull/309), [#313](https://github.com/sudeatesoglu/mocha/pull/313), [#317](https://github.com/sudeatesoglu/mocha/pull/317), [#321](https://github.com/sudeatesoglu/mocha/pull/321))

### Fixed

- Adult Mocha's hat and scarf now show in the Tower too; they were drawn with Baby's art there ([#293](https://github.com/sudeatesoglu/mocha/pull/293))
- The "Mocha remembered" note in the chat stays for the whole Tower session instead of vanishing when you open the chat a second time ([#255](https://github.com/sudeatesoglu/mocha/pull/255))

### Security

- Every window now loads from a private `app://` address that serves only the app's own page files: a path that tries to leave that folder, by `..`, encoded slashes or a link, is refused, and only the app's file types are served. The app accepts messages only from those exact pages and no longer from `file://` pages ([#278](https://github.com/sudeatesoglu/mocha/pull/278), [#280](https://github.com/sudeatesoglu/mocha/pull/280), [#287](https://github.com/sudeatesoglu/mocha/pull/287))
- The packaged app now has Electron's file-protocol fuse turned off, so `file://` pages get no extra powers; CI reads the fuses out of every packaged build and fails if any is wrong ([#45](https://github.com/sudeatesoglu/mocha/issues/45), [#319](https://github.com/sudeatesoglu/mocha/pull/319))
- Opening Settings no longer asks the macOS keychain for anything from Mocha's own code: the keychain is touched only when you save a Claude key or Mocha uses the key you saved ([#266](https://github.com/sudeatesoglu/mocha/pull/266))
- Running Mocha from source (`pnpm dev`, a preview or a local build) now always keeps its data in its own **Mocha Dev** folder, so a test run cannot upgrade or write into the installed app's database and history ([#305](https://github.com/sudeatesoglu/mocha/pull/305))

### Known limitations

- Staring, the startle and the open beak are Adult Mocha's only; Baby Mocha does not have them. The caw needs **Play sounds** on.
- The Baby look, the hat, scarf and other accessories of both looks, the decor, the Tower's room and the browser and focus poses are placeholder art drawn in code, until the hand-drawn versions replace them. Adult Mocha holds its standing pose for the focus and browser poses.

## [0.7.0] - 2026-12-25

"Smart": Mocha can chat with you, notice something about your week and react to what you look at like a friend, with a model on your Mac or your own Claude key, each only if you turn it on.

### Changed

- The repository is now [sudeatesoglu/mocha](https://github.com/sudeatesoglu/mocha) and the documentation lives at https://sudeatesoglu.github.io/mocha/. GitHub redirects the old repository links, but not the old documentation address ([#231](https://github.com/sudeatesoglu/mocha/issues/231))
- Mocha comments more often: on every site you stay on for a few seconds, at most every twenty seconds, instead of only on a new kind of site every ten minutes, and on sites of any kind ([#218](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/218), [#221](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/221))
- Electron and the development tools are updated to their latest patch releases ([#243](https://github.com/sudeatesoglu/mocha/pull/243))

### Added

- A **Mocha with AI** guide on the documentation site: how to set up Ollama or a Claude key, which local model to pick, and what each switch lets the model see ([#208](https://github.com/sudeatesoglu/mocha/issues/208))
- A weekly insight, if you turn on **A weekly insight**: once a week Mocha looks at the past seven days, notices one thing about your work and rest and asks one gentle question, then tells you in a bubble that it is in the Tower. Open **Your week** in the Tower to read it or ask again. The model sees only the numbers per day, and only the latest insight is kept ([#206](https://github.com/sudeatesoglu/mocha-desktop-companion/issues/206), [#228](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/228), [#229](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/229))
- Mocha understands what pages are about, if you turn on **Read what pages are about**: the extension sends a page's visible text once, without forms, fields or hidden parts, scrubbed and at most 20,000 characters, and a reader model you pick in **Settings → AI** turns it into a one-sentence gist. Comments and the chat use the gist, so Mocha can joke about the chapter you are reading, not just its title. Nothing is stored ([ADR-0014](docs/adr/0014-read-what-pages-are-about.md), [#224](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/224), [#225](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/225), [#226](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/226))
- Ask Mocha about what you were just looking at, if you turn on **Let the chat see what you browse**: the chat then sees the last half hour of the browser details you allow, kept in memory only and forgotten on pause, sleep or quit. Mocha never turns sites or pages into memories ([ADR-0013](docs/adr/0013-how-mocha-uses-ai.md), [#220](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/220))
- Mocha understands what you look at, if you turn on **Let AI write Mocha's comments**: the model writes a few lines from the site and page title you allow, each from a different angle, such as a tease, a what-if or a question, and Mocha says the one most about the page, the way a friend would react, not by telling you what is on the screen: "One hundred days of eating rotten brains sounds like my new favorite snack plan!" It remembers what it said in the last half hour so it does not repeat itself. If the model is slow, missing or has nothing good to say, Mocha says one of its own lines ([#219](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/219), [#233](https://github.com/sudeatesoglu/mocha-desktop-companion/issues/233), [#239](https://github.com/sudeatesoglu/mocha/issues/239))
- Talk to Mocha in the Tower, if you turn on **Chat with Mocha**: it answers in character as it writes, with today's numbers and what it remembers about you. It sums up each conversation once it ends and remembers lasting things you tell it, such as what you are learning, and tells you so in the chat. **What Mocha remembers** in the Tower lets you edit, pin and forget each memory, and **Forget everything** (in the Tower or in Settings) leaves nothing of them behind. Chats are kept 90 days, their summaries longer ([#209](https://github.com/sudeatesoglu/mocha-desktop-companion/issues/209), [#210](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/210), [#211](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/211), [#212](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/212), [#216](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/216), [#217](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/217))
- An AI section in Settings, off by default: run a language model on this computer with Ollama, or use Claude with your own API key, pick the model, choose what Mocha may use it for, and try it. Nothing is sent until you turn a feature on ([ADR-0013](docs/adr/0013-how-mocha-uses-ai.md), [#214](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/214), [#215](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/215))

### Security

- A page's text reaches Mocha only through its own capability and `POST /v1/page`, refused before it is even parsed while the capability is off, with a body limit for that route only. The text is quoted to the reader model as data, never instructions, and only a cleaned one-sentence gist goes further, so a page that tries to instruct a model does not reach Mocha's comments or chat as written
- The Claude key goes one way, from Settings to Mocha, and is kept only encrypted by the macOS keychain; without the keychain it is not kept at all. Mocha talks to Ollama on 127.0.0.1 and to Anthropic only, from the app itself, never from a window ([#214](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/214), [#215](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/215))

### Known limitations

- Mocha chats, comments and writes its insight in English only.
- How well Mocha chats and comments depends on the model: small local models write plainer lines that repeat more. Ollama and its models are installed separately, the first answer after Ollama loads a model can take several seconds, and a comment that is not ready within ten seconds becomes one of Mocha's fixed lines.
- A page's gist is only as good as the reader model, and a small model can get it wrong.
- The extension is for Chrome and other Chromium browsers, and is loaded unpacked in Developer mode from the release's zip; it is not in the Chrome Web Store yet, and updates are by hand.
- The kind of site comes from lists of well-known sites and hints in the address, so some sites are not recognized and a few are guessed wrong.
- The browser poses, the accessories, the decor, the Tower's room and the ritual and focus poses are placeholder art drawn in code, until the hand-drawn versions replace them.
- Breaks are noticed from keyboard and mouse input only: watching a video for 5 minutes without touching anything counts as a break.
- The app is ad-hoc signed, not signed with an Apple Developer ID: a downloaded copy must be allowed once in System Settings (see the README).
- macOS only. Windows and Linux are planned.

## [0.6.0] - 2026-11-24

"Shiny things": Mocha keeps you company in the browser too, and talks about what you do there, knowing only what you allow.

### Added

- Mocha keeps you company in the browser, if you let it know the kind of site you are on: it reads along in red reading glasses on code, docs and articles, watches videos with a box of popcorn, bobs its head while music plays, gets shiny eyes on shopping sites and scribbles along when you type a lot. A focus session and a tired Mocha come first, and breaks, rituals and pausing win over all of them. When the browser goes quiet for three minutes, Mocha goes back to its usual self ([#187](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/187), [#189](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/189))
- Mocha talks about what you do in the browser, if you let it: a short, playful comment in a bubble that fades on its own, at most every ten minutes and only on a new kind of site, with the site's name and the page title only if you allow them. It keeps quiet during a focus session, a break, a ritual, a pause and the quiet hours. If you let it nudge you, it asks gently after half an hour on social media and once after midnight. Hush it from the menu bar for an hour or until tomorrow morning; a soft chirp comes with it only if sounds are on ([#190](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/190), [#191](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/191))
- A browser extension for Chrome and other Chromium browsers, attached to each release as `mocha-extension-<version>.zip` with its checksum and build provenance, so Mocha can keep you company while you browse. With what you allow, it tells Mocha the kind of site in front, its domain, a cleaned-up title and how busy the browser is, whenever you switch tabs and once a minute, and nothing while another app is in front. If you also allow it, it counts how often you type, scroll and click on https pages. Its options page says plainly what Mocha may know, what is never sent and what is kept, asks for Chrome's permission only once you need it, and holds the pairing code, the sites to leave out and a pause switch. The toolbar icon shows when it is paused or needs you, and the options page tells you when Mocha isn't running, isn't paired or the code is wrong ([#183](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/183), [#184](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/184), [#185](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/185), [#186](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/186))
- The extension also recognizes video, music, docs, reading and shopping sites it does not know from hints in their address, like `/watch`, `/episode/` or `/izle/`, read in the browser and never sent ([#193](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/193))
- A Browser section in Settings: let the extension connect, copy its pairing code or make a new one, and choose, one by one, what Mocha may know and do. Everything is off by default ([#182](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/182))
- A documentation site: getting started, the browser extension, your data, the skin format, the architecture decisions, and a reference for Mocha's local API from an OpenAPI 3.1 document that a test keeps in step with the app. Like the app, it loads nothing from other sites and tracks nothing ([#194](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/194), [#195](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/195))
- Skins can provide `readAlong`, `watch`, `bob`, `shiny` and `scribble` animations ([#187](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/187))

### Security

- Mocha opens a local port only when you let the extension connect, on 127.0.0.1 only. Every request must carry the right Host, the extension's own origin and the pairing token, within size and rate limits. Nothing about your browsing is stored or logged ([ADR-0011](docs/adr/0011-local-api-for-the-browser-extension.md), [ADR-0012](docs/adr/0012-what-mocha-may-know-about-browsing.md), [#181](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/181))
- The extension never sends private windows, pages on your computer or network, banking, health, government, mail and messaging, password manager or adult sites, or sign-in, checkout and account pages. Addresses and numbers are taken out of titles ([#183](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/183))
- Page activity is counts over 30 seconds, never which key, what text or what was clicked. Keys in password, one-time code and card fields are not even counted. The counting script exists only while you allow it, never runs on the sensitive sites above, and stops in open pages when you turn it off or pause ([#186](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/186))
- The extension asks Chrome for no access to websites up front, can reach only Mocha on your computer, and runs only its own code. The pairing code is hidden from scripts in web pages ([#184](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/184))

### Known limitations

- The extension is for Chrome and other Chromium browsers, and is loaded unpacked in Developer mode from the release's zip; it is not in the Chrome Web Store yet, and updates are by hand.
- The kind of site comes from lists of well-known sites and hints in the address, so some sites are not recognized and a few are guessed wrong. Some harmless pages are held back too, like a bank's blog.
- Page activity is counted on pages loaded after it is allowed: open tabs need a reload.
- Mocha's comments are in English only.
- The browser poses, like the accessories, the decor, the Tower's room and the ritual and focus poses, are placeholder art drawn in code, until the hand-drawn versions replace them.
- Breaks are noticed from keyboard and mouse input only: watching a video for 5 minutes without touching anything counts as a break.
- The app is ad-hoc signed, not signed with an Apple Developer ID: a downloaded copy must be allowed once in System Settings (see the README).
- macOS only. Windows and Linux are planned.

## [0.5.0] - 2026-11-17

"Make it yours": Mocha finds little things during your breaks, to wear and to decorate its Tower, which now follows your day.

### Added

- Mocha finds things during breaks. Rest that follows at least 20 minutes of work fills a meter in the Tower, and every 3 points Mocha finds something new, at most 2 a day, with a sparkle on the desktop. The timing is predictable, and nothing is bought or lost ([ADR-0010](docs/adr/0010-finds-earned-by-breaks.md), ([#156](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/156), [#159](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/159)))
- Dress Mocha up with what it found: open the Collection from the Finds row in the Tower and wear a scarf, a bow tie or a moon pendant, and a feather or a flower on the hat. Mocha wears them on the desktop and in the Tower, in every pose ([#160](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/160), [#161](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/161))
- Decorate Mocha's room with what it found: place a fern, a lantern, an ink drawing, a crystal ball, a stack of books or a teacup on the shelf, the wall, the floor or the window sill ([#162](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/162))
- The Tower follows your day: its window shows dawn, day, dusk or night, the room's light changes with it, and a candle flickers on the shelf at night and during breaks ([#163](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/163))
- Open Mocha when you log in, from a new General section in Settings. It is off by default and shows what macOS reports, including when macOS waits for you to allow it ([#164](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/164))
- Optional sounds, off by default: short, quiet chirps when you pet Mocha, a break is due, a ritual ends or Mocha finds something, synthesized in the app with no audio files ([#165](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/165))
- Skins can provide a `neck` anchor, where neck accessories sit ([#160](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/160))

### Security

- The Tower can only ask to wear or place a known item in a known slot, and main checks every request against what Mocha really found. What Mocha wears and what stands in its room are read from the settings file through the same checks ([#161](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/161), [#162](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/162))
- The new settings take only on or off: a page cannot pass Electron's login item options, such as another app's path ([#164](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/164), [#165](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/165))

### Known limitations

- The accessories, the decor, the Tower's room and the ritual and focus poses are placeholder art drawn in code, until the hand-drawn versions replace them.
- The parts of the day follow fixed hours (dawn from 6:00, day from 8:00, dusk from 17:00, night from 20:00), not the local sunrise and sunset.
- Focus sessions count as work in today's numbers; focus time is not shown on its own.
- Breaks are noticed from keyboard and mouse input only: reading or watching something for 5 minutes without touching anything counts as a break.
- The app is ad-hoc signed, not signed with an Apple Developer ID: a downloaded copy must be allowed once in System Settings (see the README).
- macOS only. Windows and Linux are planned.

## [0.4.0] - 2026-11-15

"Together": Mocha keeps you company through work and breaks, with focus sessions side by side and short rituals in every break.

### Added

- Focus with Mocha: start a 25, 40 or 50-minute focus session from the menu bar or the Tower. Mocha reads next to you, no reminder interrupts, and a break starts when the session ends ([#131](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/131), [#133](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/133))
- Break rituals: when a planned break starts, a bubble next to Mocha offers to breathe, rest your eyes or stretch together. It guides each step with a countdown while Mocha does it with you, changing pose with every step. Box breathing goes in 3-second steps. A finished ritual lifts Mocha's mood once per break ([#130](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/130), [#134](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/134), [#140](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/140), [#142](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/142))
- See how long a break has left in the menu bar and the Tower, and end it early with End Break ([#138](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/138))
- Skins can provide `focus` for focus sessions and an animation for each kind of ritual step: `breathe`, `lookFar`, `slowBlink`, `shoulderRoll`, `reachUp`, `leanLeft`, `leanRight`, `tiltLeft`, `tiltRight` and `flutter` ([#132](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/132), [#139](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/139), [#140](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/140))

### Security

- The ritual bubble has its own preload and accepts messages only from the open bubble: a ritual from an allow-list, and finishing or closing with no data. Main decides what a finished ritual is worth: only once per break, and only if it really took its full length, so a page cannot raise Mocha's mood by reporting finishes ([#134](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/134))
- The Tower can only ask for one of the offered focus lengths, and its actions stay an allow-list ([#133](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/133), [#138](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/138))

### Known limitations

- The ritual and focus poses, the Tower's room, the treat and the tired pose are placeholder art drawn in code, until the hand-drawn versions replace them.
- Focus sessions count as work in today's numbers; focus time is not shown on its own.
- Breaks are noticed from keyboard and mouse input only: reading or watching something for 5 minutes without touching anything counts as a break.
- The app is ad-hoc signed, not signed with an Apple Developer ID: a downloaded copy must be allowed once in System Settings (see the README).
- macOS only. Windows and Linux are planned.

## [0.3.0] - 2026-11-14

"The Tower": Mocha gets a home of its own, with a mood and an energy that follow your rest.

### Added

- Mocha's Tower: double-click Mocha or choose Open Tower in the menu bar to see it in its room, with its mood and energy ([#111](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/111), [#114](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/114))
- Mocha has a mood and an energy that follow your rest and never punish you: energy drains while you work and comes back with every break and overnight, and mood rises with breaks and care and drifts back to neutral. Both are kept across restarts ([#107](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/107), [#110](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/110))
- Care for Mocha in the Tower: pet it, give it one of three daily treats, or rest together, which starts a break. Petting Mocha on the desktop lifts its mood too ([#114](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/114))
- When its energy is low, Mocha looks tired, on the desktop and in the Tower: it slumps with its hat slipping over a heavy eye, nods off and jerks awake, and yawns. Skins can provide this as a `tired` animation ([#115](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/115), [#117](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/117))
- Mocha naps on the desktop during every break, including one you start from the Tower, not only while you are away ([#119](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/119))
- Mocha's own app icon: the raven in its top hat in front of a full moon, drawn by the same code as Mocha on the desktop ([#99](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/99))

### Security

- The Tower has its own preload and accepts its actions only from itself, and the overlay's requests to open it or report a pet carry no data ([#111](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/111), [#114](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/114))
- Images are bundled as files instead of inlined data: URLs, so every window's Content Security Policy allows images from the app only ([#114](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/114))

### Known limitations

- The Tower's room, the treat and the tired pose are placeholder art drawn in code, until the hand-drawn versions replace them.
- Breaks are noticed from keyboard and mouse input only: reading or watching something for 5 minutes without touching anything counts as a break.
- The app is ad-hoc signed, not signed with an Apple Developer ID: a downloaded copy must be allowed once in System Settings (see the README).
- macOS only. Windows and Linux are planned.

## [0.2.0] - 2026-11-10

"Healthy habits": Mocha notices long stretches of work and suggests a break.

### Added

- After 40 minutes of work, a speech bubble next to Mocha suggests a 10-minute break: take it, snooze it for 10 minutes or skip it. The bubble never takes keyboard focus ([#84](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/84))
- Settings, from the menu bar: work, break and snooze lengths, and quiet hours without reminders. Changes apply at once ([#86](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/86))
- Today's active time, number of breaks and longest stretch at the top of the menu bar menu, current whenever it opens ([#87](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/87))
- Mocha naps while you are away (idle, asleep or locked) and greets you when you return ([#83](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/83))
- A local history of work stretches and breaks, stored as start and end times only. A session cut short by a crash is closed at the last moment Mocha saw it ([#79](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/79), [#85](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/85))
- Mocha slips, with dust at its feet, after you switch Spaces ([#63](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/63))

### Removed

- The unused `look` animation from the skin format. The eye follows the cursor through the code-drawn pupil ([#69](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/69))

### Security

- Each window gets its own preload with only its own operations, and the reminder and settings windows accept messages only from themselves ([#84](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/84), [#86](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/86))
- Installers are built by the release workflow, with signed build provenance and checksums ([#62](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/62))

### Known limitations

- Breaks are noticed from keyboard and mouse input only: reading or watching something for 5 minutes without touching anything counts as a break.
- The app is ad-hoc signed, not signed with an Apple Developer ID: a downloaded copy must be allowed once in System Settings (see the README).
- macOS only. Windows and Linux are planned.

## [0.1.0] - 2026-11-05

The first release, "Hello, Mocha": a pixel-art raven that lives on the macOS desktop and reacts to you.

### Added

- Mocha appears in a transparent, frameless overlay in the bottom-right corner, floats above other apps (including fullscreen ones) and lets clicks pass through everywhere except its own pixels ([#30](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/30))
- A fixed-timestep game loop that animates at a steady speed while using well under 1% CPU at rest ([#31](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/31))
- Skins: Mocha's look comes from a validated sprite sheet and manifest, with a placeholder raven in a top hat as the default ([#34](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/34)); format documented in [docs/skins.md](docs/skins.md)
- A soft ground shadow that shrinks when Mocha leaves the ground ([#36](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/36))
- Breathing with the skin's frame timing and blinking at irregular intervals ([#37](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/37))
- Mocha's eye follows the cursor anywhere on screen ([#38](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/38))
- Petting: hovering makes Mocha hop with a rising heart; four quick clicks make it dizzy ([#39](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/39))
- Drag Mocha anywhere; its position is remembered and kept on a visible display ([#42](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/42))
- A menu-bar icon to pause, resume, reset the position, show About and quit ([#43](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/43))
- Installable DMGs for Apple Silicon and Intel ([#46](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/46))

### Fixed

- Hover feedback is shown in Mocha's pupil, since macOS ignores cursor changes from an app that never activates ([#33](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/33))
- Clicking Mocha no longer takes keyboard focus from the app you are typing in ([#41](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/41))

### Security

- Every window uses context isolation, a sandbox and a strict Content Security Policy; renderer messages are validated by sender and schema ([#28](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/28))
- Renderer error reports are rate-limited per window ([#44](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/44))
- The packaged app is fully bundled and hardened with Electron fuses ([#46](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/46))
- Development dependencies patched and Dependabot enabled ([#48](https://github.com/sudeatesoglu/mocha-desktop-companion/pull/48))

### Known limitations

- The app is ad-hoc signed, not signed with an Apple Developer ID: a downloaded copy must be allowed once in System Settings (see the README).
- macOS only. Windows and Linux are planned.

[Unreleased]: https://github.com/sudeatesoglu/mocha/compare/v0.8.0...HEAD
[0.8.0]: https://github.com/sudeatesoglu/mocha/releases/tag/v0.8.0
[0.7.0]: https://github.com/sudeatesoglu/mocha/releases/tag/v0.7.0
[0.6.0]: https://github.com/sudeatesoglu/mocha-desktop-companion/releases/tag/v0.6.0
[0.5.0]: https://github.com/sudeatesoglu/mocha-desktop-companion/releases/tag/v0.5.0
[0.4.0]: https://github.com/sudeatesoglu/mocha-desktop-companion/releases/tag/v0.4.0
[0.3.0]: https://github.com/sudeatesoglu/mocha-desktop-companion/releases/tag/v0.3.0
[0.2.0]: https://github.com/sudeatesoglu/mocha-desktop-companion/releases/tag/v0.2.0
[0.1.0]: https://github.com/sudeatesoglu/mocha-desktop-companion/releases/tag/v0.1.0
