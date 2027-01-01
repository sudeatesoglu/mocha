# Architecture Decision Records

An Architecture Decision Record (ADR) captures one significant technical decision: the context that forced it, what was decided, which alternatives were rejected and what follows from it. ADRs explain *why* the code is shaped the way it is.

## When to write one

Write an ADR when a decision is expensive to reverse or shapes many parts of the codebase, for example a framework, a process model, a storage engine or a cross-cutting pattern. Routine implementation choices do not need one.

## How to add one

1. Copy [`template.md`](template.md) to `NNNN-short-title.md`, using the next free number.
2. Fill in every section. Keep it short: one decision per record.
3. Open a pull request with the status `Proposed`. Once the decision is agreed in review, set it to `Accepted` before merging; the merge makes it final.
4. Add it to the index below.

Accepted records are immutable. When a decision changes, write a new ADR that supersedes the old one, and set the old record's status to `Superseded by ADR-NNNN`.

## Index

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-electron-shell-with-overlay-window.md) | Electron shell with a transparent overlay window | Accepted |
| [0003](0003-single-state-in-main-process.md) | One state in the main process, rendered by two windows | Accepted |
| [0004](0004-canvas-2d-renderer-with-fixed-timestep-loop.md) | Hand-written Canvas 2D renderer with a fixed-timestep loop | Accepted |
| [0005](0005-pnpm-workspace-layout.md) | pnpm workspace with a platform-free core package | Accepted |
| [0006](0006-package-with-electron-builder.md) | Package with electron-builder as a fully bundled, fused app | Accepted |
| [0007](0007-store-data-with-node-sqlite.md) | Store data with the built-in node:sqlite | Accepted |
| [0008](0008-punishment-free-needs.md) | Give Mocha punishment-free needs that follow the user's rest | Accepted |
| [0009](0009-focus-sessions-in-the-break-rules.md) | Make focus sessions part of the break rules | Accepted |
| [0010](0010-finds-earned-by-breaks.md) | Let Mocha find things through a predictable meter fed by breaks | Accepted |
| [0011](0011-local-api-for-the-browser-extension.md) | Let the paired browser extension reach Mocha through a local API | Accepted |
| [0012](0012-what-mocha-may-know-about-browsing.md) | Let the user decide what Mocha may know about their browsing | Accepted |
| [0013](0013-how-mocha-uses-ai.md) | Let Mocha use a language model only as the user allows, local first | Accepted |
| [0014](0014-read-what-pages-are-about.md) | Read what pages are about, through a reader layer | Accepted |
| [0015](0015-serve-the-renderer-from-a-custom-app-protocol.md) | Serve the renderer from a custom app protocol | Accepted |
| [0016](0016-let-mocha-build-a-profile-of-the-user.md) | Let Mocha build a small profile of the user, under the user's control | Accepted |
| [0017](0017-react-to-signals-from-other-apps.md) | Let Mocha react to a few signals from other apps, read-only and on this Mac | Proposed |
