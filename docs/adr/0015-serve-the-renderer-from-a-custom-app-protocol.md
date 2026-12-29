# ADR-0015: Serve the renderer from a custom app protocol

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

Every Mocha window (the overlay and the five small pages: comment, reminder, ritual, settings, tower) used to load its page from a `file://` address. That has two costs.

- Electron gives `file://` pages extra powers through the `GrantFileProtocolExtraPrivileges` fuse, and the fuse could not be turned off while the pages needed them (ADR-0006).
- `file://` has no usable origin. The main process checks who sent each IPC message (ADR-0003), and an origin check on `file:` accepts every local file, so the check had to compare whole paths.

We wanted the fuse off, a sender check that names exact pages, and the same page addresses in the packaged app and in development.

## Decision

We will serve the built renderer from a custom `app://mocha/<page>.html` protocol, and turn the file-protocol fuse off.

**The scheme.** The scheme is `app` and the only host is `mocha`. It is registered with three privileges, and no others:
- `standard`: it parses like a web address, so relative URLs (`./assets/x.js`) resolve against the page.
- `secure`: pages count as a secure context, as they would on https.
- `supportFetchAPI`: `fetch` works on the scheme.

We do not set `bypassCSP`, `corsEnabled`, `stream` or `allowServiceWorkers`. The page's Content Security Policy always applies.

**When it is set up.**
- `registerSchemesAsPrivileged` runs at the top level of the main process, before `ready`, because Electron refuses it afterwards. It runs before the single-instance lock, which only decides whether the app continues.
- `protocol.handle('app', ...)` is the first thing in `whenReady`, before the permission handlers, the database and any window, so no window can load before it is served.
- Packaged, every page is `app://mocha/<page>.html`. In development (`ELECTRON_RENDERER_URL` set, never when packaged) pages come from the dev server and the handler is not installed. The page URL is built in one place, so the rest of the code does not care which it is.

**What the handler serves.** It serves files from one folder, the built renderer, and nothing else. It does not serve the user's data folder.
- Only GET and HEAD are answered; other methods get 405.
- The path is read from the text of the URL. It is refused (404) if the scheme or host differs, the path is empty or the bare root, a segment is empty, `.` or `..` (also when encoded), the path holds an encoded slash, backslash or NUL (`%2f`, `%5c`, `%00`), a backslash, colon or NUL after decoding, or a malformed `%` sequence. Query and fragment are ignored.
- The resulting file must lie strictly below the root (the check includes the separator, so a sibling folder with the same start does not pass), and after `realpath` it must still be inside the real root, so a link cannot lead out.
- Only known types are sent: `.html`, `.js`, `.css`, `.png`, `.json`, `.svg`, `.woff2`, each with its content type. Any other extension is 404, so a stray file in the folder is never sent. A file that cannot be read is 404 as well.
- Every answer carries `X-Content-Type-Options: nosniff`.
- The logic has no Electron import, so every rule is tested without an app. A small file hands it to Electron.

**Who may talk to the main process.** `isTrustedSenderUrl` compares the sender frame's URL with the page URLs the app loads. For `app:` the host and the exact path must match, so another page of the app cannot call the main process. For http(s), the dev server, the origin must match. `file:` is never trusted, and neither is any other scheme: `URL.origin` of a custom scheme is the string `"null"`, so an origin check would accept every URL of it. Query strings and fragments are ignored.

**The fuse.** `grantFileProtocolExtraPrivileges: false` in `electron-builder.yml`, pinned by a test of the whole fuse block. The packaged build no longer needs `file://` for anything.

## Alternatives considered

- **Stay on `file://` with the fuse on:** the fuse stays enabled, so every `file://` page keeps its extra powers, and an origin check on `file:` cannot tell pages apart. A relative path or link in a page can reach any file the user can read. Rejected.
- **A local HTTP server on localhost:** it gives a real origin, but it opens a port that any process on the machine, and any web page in the user's browser, can connect to. It needs a port choice, a token or host check, and a startup race with the windows. A custom protocol never leaves the process. Rejected. The browser extension's API (ADR-0011) is a separate, deliberate exception and has its own pairing.
- **Serve the user's data folder or skins through the same handler:** not now. It would need its own rules, because those files are not built by us. The handler's root is the renderer build only.

## Consequences

- Easier: the packaged app and the dev server both use ordinary web addresses, the sender check names exact pages, and the fuse is off, so `file://` gets no extra powers.
- Proof on a real build, not only in unit tests: the CI job "Packaged smoke on macOS" builds the app, runs it and checks that each window loads from `app://mocha/...` with no errors, and `scripts/check-fuses` reads the fuses back out of the built binary and fails unless each matches `electron-builder.yml` and the file-protocol fuse is Disabled.
- Harder: a new file type in the renderer build (a new font or image format) needs a line in the MIME list, or it is refused with 404. A new page needs an entry in the page list. Code that needs a file outside the renderer folder cannot get it through `app://`; it must go through the main process.
- Follow-up: skins from the data folder, if they come, need their own handler and their own ADR.
