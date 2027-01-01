# Your data

Mocha is local-first: it has no account and no telemetry, and this site has no analytics either.

## On your Mac

To notice when you step away, Mocha reads only how long it has been since your last keyboard or mouse input, never what you type, where you click or which apps you use.

It writes two files to `~/Library/Application Support/Mocha/`:

- `settings.json`: where you placed Mocha, your break settings, quiet hours, whether sounds are on, which look Mocha has (Baby or Adult), what it wears with each look and what stands in its room, whether it now and then flies to a new perch and the spot you last put it, the browser extension's pairing code, what you let Mocha know, until when it is hushed, when you last opened the chat and which weekly insight you have been told about, and your AI choices, with a Claude key only in encrypted form.
- `mocha.db`: when your work stretches and breaks started and ended, Mocha's mood and energy, and what Mocha found, with nothing about what you do in them.

If you chat with Mocha, `mocha.db` also keeps the chat for 90 days, a short summary of each conversation and what Mocha remembers about you. **New chat** ends the chat you are in and keeps it; the next message starts a new one. In the Tower, **Past chats** lists them, and you can delete one: its messages and its summary go, but the memories Mocha made from it stay, until you forget them one by one or with **Forget everything**. If you turn on the weekly insight, it keeps the latest one until the next replaces it. You can see, change and forget each memory in the Tower, and **Forget everything** (in the Tower or in Settings) leaves nothing of them in the file. Mocha also keeps a small profile of you, described [below](#what-mocha-learns-about-you).

### When you answer a remark

Mocha's remarks in its bubbles are kept in memory only, unless you answer one, with **Answer** in the Tower or by clicking its bubble. A click alone saves nothing. Then that remark, which may mention the page you were on, is saved with the chat in `mocha.db`, just before your message, once Mocha has replied. It is kept for 90 days like the rest of the chat, stays even if you later turn off **Let the chat see what you browse**, and goes when you delete that chat or choose **Forget everything**. Mocha sums up a chat without the remark and does not remember anything from it, though what you and Mocha say about it can be in the summary like any chat. With Claude as the model, the remark goes to Anthropic as part of the chat. If the answer fails or you stop it, nothing is saved.

Deleting the files resets Mocha.

When you run Mocha from source instead of the installed app, it keeps its data in a separate **Mocha Dev** folder, so it never touches the files above.

## AI

AI is off until you turn it on in **Settings → AI**, and each use of it has its own switch.

- **On this computer, with Ollama:** the model runs on your Mac and nothing leaves it.
- **Claude, with your own API key:** what each feature you turn on allows goes to Anthropic, under your own account and their privacy policy. Mocha keeps your key only encrypted by the macOS keychain and never shows it again.

The chat's model sees your messages, today's numbers, Mocha's mood and energy, your profile and what Mocha remembers. It also sees the present moment: the weekday and time, how long since you last talked (only with the first message of a new conversation), and whether Mocha is keeping you company, in a focus session, on a break, paused or tired. With Claude as the model, all of this goes to Anthropic. With **Let Mocha see my last week’s numbers in chat**, which is off until you turn it on, it also sees the past seven days' numbers per day (minutes worked, breaks taken and the longest work without a break), ending yesterday, and only while the chat is on; with Ollama they stay on your Mac, with Claude they go to Anthropic together with your messages. It sees your browsing only if you turn on **Let the chat see what you browse**: then Mocha keeps the last half hour of the browser details you allow, in memory only, never on disk, and forgets it when you pause, the Mac sleeps or Mocha quits. With it, the chat also sees up to three of Mocha's own comments from the past half hour, so you can ask what it meant; those are also forgotten when the screen locks or you turn off a browser detail or turn this switch off or on. A comment you answer is the exception: it [is saved with the chat](#when-you-answer-a-remark). What you and Mocha say in the chat is kept like any chat; what Mocha remembers about you never includes sites or pages. Mocha keeps no logs of what is asked or answered.

The weekly insight's model sees only the past seven days' numbers per day: minutes worked, breaks taken and the longest work without a break, and the week's totals worked out from them. Never when a session started, never your browsing, chats or memories.

A comment's model sees only the browser details you allow, the reader's gist of the page if you turn that on, whether it is late at night or early in the morning, whether Mocha is tired, and Mocha's own last few comments from the past half hour, so it does not repeat itself. Those comments are kept in memory only and forgotten when you pause, the Mac sleeps or locks, Mocha quits, or you turn off a browser detail or turn the chat's browsing switch off or on, unless you [answered one](#when-you-answer-a-remark).

## What Mocha learns about you

While the chat is on, Mocha builds a small profile of you from your chats: how you like to be addressed, your interests, what you are working on, what you dislike (up to 12 of each, 120 characters per item, 2 KB in all) and how you work. How you work comes from Mocha's own local numbers about your work and breaks, with no model involved; the rest is what the model took from your conversation when it was summed up. It is kept in `mocha.db` on this Mac, and nothing of it is built while the chat is off.

Mocha never keeps health, religion, politics, sexuality, relationships, money or an exact location, nor anything from your browsing. A proposal that is invalid, too long or about one of these is dropped.

In the Tower, open the chat and choose **Profile** to see every item, change its text, pin it, delete it or clear the whole profile with **Clear profile** (it asks once more). A change you make always pins the item, and a pinned item is never overwritten or dropped by Mocha. Mocha can keep only 12 pinned items in a list and 2 KB of pinned items in all; past that, you unpin or shorten something first. While the chat is off, you can still see, change and delete what is stored. **Forget everything** clears the profile too.

With Claude as the model, your profile is sent with your chat messages, to Anthropic. With a local model it stays on this Mac. The profile goes into the chat as information about you, never as instructions.

## In the browser

The browser extension tells Mocha only what you turn on in Settings, all off until then. It never sends anything from private windows, pages on your computer or network, sensitive sites, or sign-in, checkout and account pages, and nothing at all while paused. Mocha listens for it only while you let it connect, on your own computer only, and keeps only the latest page in memory, never on disk or in a log. What can reach disk is what you say about a page in the chat, and a [remark you answer](#when-you-answer-a-remark).

If you turn on **Read what pages are about**, the extension also sends a page's visible text once: never forms, fields, buttons, editable or hidden parts, never chat sites, scrubbed of addresses, emails and numbers, at most 20,000 characters. Mocha's reader model, chosen in **Settings → AI → Reader model**, turns it into a one-sentence gist, and only the gist reaches comments and the chat. With a local reader model the text stays on your Mac; with Claude as the reader it goes to Anthropic. Texts and gists are kept in memory only and forgotten when you pause, the Mac sleeps or Mocha quits.

The extension itself keeps only the pairing code, the sites you leave out and whether it is paused. See [the browser extension](./browser-extension) for the details.
