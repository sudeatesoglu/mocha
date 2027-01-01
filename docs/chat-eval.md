# Comparing local models

`pnpm chat-eval` asks a local model a fixed set of chat prompts and writes down what it said,
so two models, or the prompts before and after a change, can be compared. It is a development
tool and is not part of the app.

```sh
pnpm chat-eval --model qwen3.5:9b
pnpm chat-eval --model qwen3.5:9b --repeats 3 --out /tmp/before
pnpm chat-eval --model qwen3.5:9b --temperature 0.4
```

You need Ollama running and the model installed. The command downloads nothing.

## What it does

There are 30 made-up cases. The first 20 are half Turkish and half English: small talk, the day's numbers,
memories and the profile, a follow-up, a bored user, an opinion, page remarks, and
instructions hidden inside the data. Five more, added after them so that older runs still
compare, cover the present moment. The last one answers a remark that has an instruction planted in it (#376). Four more after that cover the chat's voice: upset or unwell, and a remark that quoted a page title (#380). Each one is built into a prompt by the same code the
app uses. Page remarks are English, as they are in the app.

Each answer gets simple checks: not empty, length, language, no markdown, no numbers that
were not given, the expected fact, nothing forbidden, no banned opener, at most one
question and, in the chat, none of the voice's example lines. A check that cannot judge an answer says so. A pass does not mean the answer is
good, so read the answers: the report puts each one next to its prompt.

`--temperature <0..2>` sets how freely the model picks words in the chat cases, to try a value
before the app uses it. Page remarks keep the temperature the app gives them. Without the option
nothing is sent and the model's own default applies. The report says which it was.

The report is `report.md` and `report.json`, by default in a new folder under `/tmp`. The
folder cannot be inside the repository.

## Limits

- It talks to Ollama on `127.0.0.1` only and refuses cloud models.
- It reads no settings, database or profile.
- Answers vary from run to run. Use `--repeats` before reading much into a small difference.
- One warm-up call is not timed, so the times do not include loading the model.
