# Mocha with AI

Mocha can use a language model to chat with you, to sum up your week and to write its comments. AI is off until you turn it on in **Settings → AI**, and each use of it has its own switch. Nothing is sent anywhere before you turn one on.

## Choose where the model runs

### On this computer, with Ollama

The model runs on your Mac and nothing leaves it.

1. Install [Ollama](https://ollama.com) and open it.
2. Download a model in Terminal, for example `ollama pull gemma4:12b`.
3. In **Settings → AI**, choose **On this computer, with Ollama** and pick the model.

Bigger models usually write more natural replies but need more memory. We suggest `gemma4:12b`, an 8 GB download. We gave it and `qwen3.5:9b` the same 20 made-up chat prompts, half of them Turkish, three times each, on a Mac with 24 GB of memory. `gemma4:12b` wrote much clearer Turkish. It was also slower, about 5 seconds an answer against 3, and plainer. If speed matters more to you than Turkish, `qwen3.5:9b` still works. With less memory, such as 8 GB, use `gemma3:4b`, a 3.3 GB download. It is quick, about a second an answer against two for `qwen3.5:4b` in the same test, and its Turkish was better than that model's. It is still often wrong, and sometimes answers Turkish in English. We have not tried it on an 8 GB Mac. Changing this suggestion does not change the model you already picked. Mocha asks Ollama for a context of 8,192 tokens, so a long chat is not cut off; a loaded model takes a little more memory for it (about 0.25 GB with `qwen3.5:9b`). For a very long chat, only the newest part is summed up. The first answer after Ollama loads a model can take several seconds. If a comment is not ready within ten seconds, Mocha says one of its own lines instead.

### Claude, with your own API key

What each feature you turn on allows goes to Anthropic, under your own account and their privacy policy.

1. Create an API key in your [Anthropic account](https://console.anthropic.com).
2. In **Settings → AI**, choose **Claude, with your own API key**, paste the key and choose **Save key**. Mocha keeps it only encrypted by the macOS keychain and never shows it again; without the keychain it is not kept at all. Mocha asks the keychain for access only when you save a Claude key or when a saved key is used.
3. Pick **Claude Haiku** (5.5) for quick answers or **Claude Sonnet** (5.6) for better ones. Mocha asks for low effort, with thinking off on Haiku, and caps each answer at 1,500 tokens.

Choose **Try it** to check that the model answers.

## What Mocha may use it for

| Switch | What it does | What the model sees |
| --- | --- | --- |
| Chat with Mocha | Talk to Mocha in the Tower. It answers in character and remembers lasting things you tell it | Your messages, today's numbers, what Mocha remembers, the day and time, how long since you last talked and what Mocha is doing |
| Let the chat see what you browse | Ask Mocha about what you were just looking at | The last half hour of the browser details you allow, and Mocha's latest comments about them, kept in memory only unless you answer one |
| Let Mocha see my last week's numbers in chat | Ask Mocha how your week went. Off by default | Minutes worked, breaks and focus sessions per day for the past seven days, numbers only. With Claude these go to Anthropic with your messages; with a local model they stay on your Mac |
| A weekly insight | Once a week, a few words about your work and rest in the Tower's **Your week** | The past week's numbers per day |
| Let AI write Mocha's comments | Comments that react to what you look at, the way a friend would, instead of Mocha's fixed lines | The browser details you allow, whether it is late or early, and Mocha's own last few comments |

The browser details come from [the browser extension](./browser-extension), and only those you turn on in **Settings → Browser**.

With **Let the chat see what you browse** on, the Tower also has an **Answer** button (Answer Mocha's last remark) for half an hour after Mocha says something in a bubble. It opens the chat with that line, and your answer goes to the model together with it. You can also click the bubble itself while it shows: the pointer turns into a hand, and the Tower opens on that line, keeping anything you had typed. A bubble takes a click only while the chat may see your browsing and no answer is being written; otherwise, and around the bubble, clicks go to the window below. Once Mocha replies, the line, which may mention the page you were on, is saved with the chat like your own message; [your data](./your-data#when-you-answer-a-remark) says what that means. A line you do not answer is never saved.

## The reader model

If you turn on **Read what pages are about** under **Settings → Browser**, a reader model turns a page's visible text into a one-sentence gist, so comments and the chat know what the page is about, not just its title. Pick it under **Reader model**. **Same as Mocha's model** uses the model above; with Claude, page text then goes to Anthropic. Pick an Ollama model instead to keep page text on your Mac.

## Forget everything

Mocha keeps your chats for 90 days, a short summary of each conversation and what it remembers about you, on your Mac only. See, change, pin and forget each memory in the Tower's **What Mocha remembers**. **New chat**, in the Tower's chat, starts a fresh conversation. The old one is kept (for the same 90 days), summed up soon after; an answer still being written is stopped. **Past chats**, next to **What Mocha remembers** in the Tower's chat, lists your earlier chats with their summaries (read-only, newest first). You can delete one there; the memories Mocha kept from it stay, and you remove those under **What Mocha remembers**. The chat going on can't be deleted from the list. **Forget everything**, in the Tower or in **Settings → AI**, leaves nothing of them behind, ended chats included.

See [your data](./your-data) for exactly what is kept and what each model sees.
