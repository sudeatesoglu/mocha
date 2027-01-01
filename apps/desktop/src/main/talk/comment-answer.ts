import type { SaidLine } from './said-lately.ts';

/** The open comment bubble, as far as answering it goes. */
export interface AnswerableBubble {
  /** As Electron's: `forward` still tells the page where the pointer moves. */
  setIgnoreMouseEvents(ignore: boolean, options?: { forward: boolean }): void;
  /** Sends the page what it shows, and whether a click on it does anything. */
  show(clickable: boolean): void;
}

/**
 * A click on Mocha's comment (#376). A bubble takes the mouse only while its
 * own line may be answered, and then only with the pointer on the bubble
 * itself; every other bubble, and the empty space around one, lets clicks
 * through to the window below.
 */
export function createCommentAnswer(deps: {
  /** Whether this line may be answered now. */
  eligible(line: SaidLine): boolean;
  /** Makes it the line the chat opens with. */
  choose(line: SaidLine): void;
  close(): void;
  openChat(): void;
}) {
  let open: { bubble: AnswerableBubble; line: SaidLine | undefined } | undefined;
  let clickable = false;
  const eligible = () => open?.line !== undefined && deps.eligible(open.line);
  /** Click-through until the pointer is found on the bubble. */
  const apply = () => {
    if (!open) return;
    if (clickable) open.bubble.setIgnoreMouseEvents(true, { forward: true });
    else open.bubble.setIgnoreMouseEvents(true);
  };

  return {
    /** A bubble opened; `line` is what it says, if that may ever be answered. */
    opened(bubble: AnswerableBubble, line: SaidLine | undefined): void {
      open = { bubble, line };
      clickable = eligible();
      apply();
    },
    /** The page loaded, or the bubble moved: send it what it shows. */
    show(): void {
      clickable = eligible();
      // The page forgets where the pointer was, so the window does too.
      apply();
      open?.bubble.show(clickable);
    },
    /** Something that decides whether the line may be answered changed. */
    refresh(): void {
      if (eligible() !== clickable) this.show();
    },
    /** The pointer came onto the bubble or left it. */
    pointer(over: boolean): void {
      this.refresh();
      if (clickable) open?.bubble.setIgnoreMouseEvents(!over, { forward: true });
    },
    click(): void {
      this.refresh();
      const line = open?.line;
      if (!clickable || line === undefined) return;
      open = undefined; // a second click finds nothing
      deps.choose(line);
      deps.close();
      deps.openChat();
    },
    closed(bubble: AnswerableBubble): void {
      if (open?.bubble === bubble) open = undefined;
    },
  };
}

/**
 * Asks the Tower to show the chat: at once when its page listens, else as
 * soon as it says it does.
 */
export function createChatOpener<T>(current: () => T | undefined, send: (tower: T) => void) {
  const listening = new WeakSet<T & object>();
  let wanted: T | undefined;
  return {
    open(): void {
      const tower = current();
      if (tower === undefined) return;
      if (listening.has(tower as T & object)) send(tower);
      else wanted = tower;
    },
    /** The Tower's page listens now. */
    ready(): void {
      const tower = current();
      if (tower === undefined) return;
      listening.add(tower as T & object);
      if (wanted === tower) send(tower);
      wanted = undefined;
    },
  };
}
