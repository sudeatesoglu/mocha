# ADR-0016: Let Mocha build a small profile of the user, under the user's control

- **Status:** Accepted
- **Date:** 2026-12-29
- **Amends:** [ADR-0013](0013-how-mocha-uses-ai.md): the chat's summary step also proposes profile updates, and the chat prompt gets a profile section

## Context

Mocha's chat knows the user only through loose memories: short phrases, up to 300 of them (ADR-0013). It has no small, structured picture of who the user is: how they like to be addressed, what they are interested in, what they work on, how they work and what they dislike. Asking the user to type that into a form is a chore that most people skip. A profile Mocha builds on its own is more useful, but it is personal data written by a model from what people say, so it needs limits, and the user must be able to see and change all of it.

## Decision

We will let Mocha keep a small profile built from chats, in a fixed shape, handed to the model as data and never as instructions, with a Profile view in the Tower where the user controls every item.

**A model-built profile.** When a conversation ends, at the step where its summary is written, the model also proposes profile updates as JSON. The main process parses the proposal strictly, item by item, and drops what is invalid. Nothing is built while the chat is off. The user never has to fill anything in. One part, how the user works, is worked out from Mocha's own local work and break numbers, with no model.

**A fixed schema.** `addressAs` and `workRhythm` hold one item; `interests`, `currentProjects` and `dislikes` hold up to 12. An item is a value of at most 120 characters with its source (`chat` or `activity`), a time, an id and an optional pin. The whole profile is at most 2 KB as JSON. A fixed shape can be validated with zod, capped and shown field by field. Free-form notes could not be checked, and they grow, drift and invite sensitive text.

**Data, not instructions.** The profile enters the chat prompt in its own data section, ahead of the memories, each value quoted like other untrusted text. A profile item holding an instruction does not change Mocha's rules; a test shows it. The user's own edits are quoted the same way, because the model cannot tell them from the model's earlier words.

**What is never stored.** Health, religion, politics, sexuality, relationships, money and an exact location, in English and Turkish, besides what a memory must not hold (secrets, passing moments, sites). Browsing is not a source. A proposal or an edit that fails the filter is dropped, not shortened. A failed profile proposal never costs the conversation's summary or memories.

**The user's control.** In the Tower, the chat's **Profile** view shows each item and lets the user edit, pin or delete it and clear the whole profile (with a second click). The view says where the profile goes: with Claude as the model it is sent with chat messages; with a local model it stays on this Mac. **Forget everything** clears it in the same transaction as the memories. Merge rules protect the user's choices:
- an edit goes through the same filter as a model proposal, then pins the item, and a pinned item is never overwritten or dropped;
- pinned items must fit on their own, so a pin or an edit that would give a list more than 12 pinned items, or more than 2 KB of them in all, is refused with a short line in the view;
- at a list's cap the oldest unpinned item goes.

**Ipc.** The profile's channels accept only the open Tower on its own page and validate every input with zod: ids by shape and length, text by length. Text is checked again in `@mocha/core` before it is saved. Items are named by a stable id, never by position, so a change cannot land on the wrong item after Mocha updated the list.

## Alternatives considered

- **An "About you" box the user types into:** simple and fully the user's words, but a chore. Most people would leave it empty, and Mocha would stay as blind as before.
- **A free-form notes blob written by the model:** flexible, but it cannot be capped by field, filtered item by item, or shown as a list the user can edit. It also mixes facts with instructions more easily.
- **More memories instead of a profile:** the memories list is loose phrases by recency, with no place for "how to address me" and no stable shape for the prompt.
- **Browsing as a source:** the most private input Mocha has, with its own rules (ADR-0012, ADR-0014). Out of scope here.
- **Semantic recall over all chats:** a bigger system (embeddings, ranking); out of scope.

## Consequences

- Easier: Mocha can address the user and talk about their interests without being told twice; the user sees and corrects exactly what Mocha believes.
- Harder: a model can still get a person wrong, so every item has to stay visible and editable, and any new place that reads the profile must go through the data section. With Claude, the profile leaves the Mac with each chat message; the view and the Your data guide say so.
- A pinned item cannot be pushed out by Mocha. The cost is that a user who pins a lot has to unpin something before pinning more.
- Follow-up: a profile from local browsing categories (a separate issue) would need its own consent and its own amendment.
