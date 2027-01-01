import {
  type AccessorySlot,
  BARE_LOOK,
  createGameLoop,
  createPetAnimator,
  type DecorSlot,
  EMPTY_ROOM,
  type Gaze,
  gazeOffset,
  type ItemId,
  type Look,
  type Room,
  type TimeOfDay,
} from '@mocha/core';
import {
  CHAT_PROBLEM_TEXTS,
  type ChatEntry,
  INSIGHT_PROBLEM_TEXTS,
  type InsightView,
  insightDate,
  type MemoryView,
} from '../shared/chat.ts';
import { lookFromSearch } from '../shared/looks.ts';
import type { ProfileItemView, ProfileReply, ProfileView } from '../shared/profile.ts';
import { FOCUS_MINUTES, type TowerAction, type TowerView } from '../shared/tower.ts';
import { drawAccessories } from './accessories.ts';
import { createBrowserScheduler } from './browser-scheduler.ts';
import {
  applied,
  CHAT_IDLE,
  type ChatSendState,
  chatView,
  dropsBubbles,
  freshChat,
  inputAfterFailure,
  inputAfterRetry,
  NEW_CHAT_FAILED_TEXT,
  nextChatState,
  pendingBubbles,
  rememberedAfter,
  rememberedNote,
  reopenedChatState,
  sendsOnKey,
  startedSend,
} from './chat-send.ts';
import { loadLook } from './default-skin.ts';
import { createEffects } from './effects.ts';
import { createFlicker } from './flicker.ts';
import { loadImage } from './load-image.ts';
import {
  DELETE_CONFIRM_TEXT,
  deleteNote,
  focusAfterDelete,
  NO_PAST_CHATS_TEXT,
  PAST_CHATS_FAILED_TEXT,
  type PastChatRow,
  pastChatList,
  pastChatRow,
} from './past-chats.ts';
import { towerControls } from './tower-controls.ts';
import {
  DELETED_NOTE_LINK,
  DELETED_NOTE_TEXT,
  itemNote,
  PROFILE_NOTE,
  profileGroups,
  profileLine,
  profileProblemText,
  showsDeletedNote,
} from './tower-profile.ts';
import { drawRoom, MOCHA_SPOT, ROOM_HEIGHT, ROOM_WIDTH } from './tower-room.ts';

// Entry point of Mocha's Tower: the room with Mocha in it, its needs and
// the actions. The rules live in main (ADR-0008); this page shows them and
// passes the user's choices on.

function element<T extends HTMLElement>(id: string, type: new () => T): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`tower.html is missing #${id}`);
  return found;
}

const canvas = element('room', HTMLCanvasElement);
canvas.width = ROOM_WIDTH;
canvas.height = ROOM_HEIGHT;
const context = canvas.getContext('2d');
if (!context) throw new Error('2D canvas context is unavailable');

// The Tower has no error channel of its own: a broken skin only logs here.
// Main loads this page with the look in the query and again when it changes.
const skinLook = lookFromSearch(location.search);
const { appearance, animations } = await loadLook(skinLook, loadImage, (message) =>
  console.warn(message),
);
const animator = createPetAnimator(animations, { random: Math.random });
const effects = createEffects();

// Mocha stands where its feet rest in the first idle frame, on the rug.
const feet = appearance.feet(animations.idle.frames[0]) ?? { x: 24, y: 46 };
const offset = { x: MOCHA_SPOT.x - feet.x, y: MOCHA_SPOT.y - feet.y };

// The eye follows the cursor inside the room.
let gaze: Gaze = { x: 0, y: 0 };
canvas.addEventListener('pointermove', (event) => {
  const eye = appearance.eyeCenter(animator.frame);
  if (!eye) return;
  const scale = canvas.clientWidth / ROOM_WIDTH;
  const cursor = { x: event.offsetX / scale - offset.x, y: event.offsetY / scale - offset.y };
  gaze = gazeOffset(eye, cursor);
  loop.invalidate();
});

// What Mocha wears, what stands in its room and the part of the day, from
// the view. The candle burns at night and through a break.
let look: Look = BARE_LOOK;
let room: Room = EMPTY_ROOM;
let time: TimeOfDay = 'night';
let resting = false;
const flicker = createFlicker();
const candleLit = () => time === 'night' || resting;

const render = (): void => {
  drawRoom(context, { room, time, flame: candleLit() ? flicker.frame : null });
  context.save();
  context.translate(offset.x, offset.y);
  const { frame } = animator;
  appearance.draw(context, { frame, hovered: false, gaze });
  drawAccessories(
    context,
    { head: appearance.head(frame), neck: appearance.neck(frame) },
    look,
    skinLook,
  );
  effects.draw(context, {
    head: appearance.head(animator.frame),
    feet: appearance.feet(animator.frame),
  });
  context.restore();
};

const loop = createGameLoop({
  stepMs: 50,
  scheduler: createBrowserScheduler(),
  update(stepMs) {
    const animated = animator.update(stepMs);
    const affected = effects.update(stepMs);
    const flickered = flicker.update(stepMs, candleLit());
    return animated || affected || flickered;
  },
  render,
});

// --- needs and actions ---

const meters = {
  mood: element('mood', HTMLMeterElement),
  energy: element('energy', HTMLMeterElement),
};
const buttons = {
  pet: element('pet', HTMLButtonElement),
  treat: element('treat', HTMLButtonElement),
  rest: element('rest', HTMLButtonElement),
};
const status = element('status', HTMLElement);
const focusLabel = element('focus-label', HTMLElement);
const focusLengths = element('focus-lengths', HTMLElement);
const focusEnd = element('focus-end', HTMLButtonElement);
const lengthButtons = [...focusLengths.querySelectorAll('button')];
const findsButton = element('finds', HTMLButtonElement);
const findsDots = element('finds-dots', HTMLElement);
const findsText = element('finds-text', HTMLElement);
const main = element('main', HTMLElement);
const collection = element('collection', HTMLElement);
const collectionBack = element('collection-back', HTMLButtonElement);
const wardrobe = element('wardrobe', HTMLUListElement);
const wardrobeNote = element('wardrobe-note', HTMLElement);
const roomItems = element('room-items', HTMLUListElement);
const roomNote = element('room-note', HTMLElement);

// What the rest button does now: start a break, or end the one running.
let restAction: TowerAction = 'rest';

function show(view: TowerView): void {
  meters.mood.value = view.mood;
  meters.energy.value = view.energy;
  const controls = towerControls(view);
  answerButton.hidden = controls.answer.hidden;
  buttons.pet.disabled = controls.pet.disabled;
  buttons.treat.disabled = controls.treat.disabled;
  buttons.treat.textContent = controls.treat.label;
  buttons.rest.disabled = controls.rest.disabled;
  buttons.rest.textContent = controls.rest.label;
  restAction = controls.rest.action;
  status.textContent = controls.status;
  focusLabel.textContent = controls.focus.label;
  focusLengths.hidden = controls.focus.running;
  focusEnd.hidden = !controls.focus.running;
  for (const button of lengthButtons) button.disabled = controls.focus.disabled;
  findsDots.textContent = controls.finds.dots;
  findsDots.hidden = controls.finds.dots === '';
  findsDots.setAttribute('aria-label', controls.finds.dotsLabel);
  findsText.textContent = controls.finds.text;
  showList(wardrobe, wardrobeNote, controls.wardrobe, (slot, id) => window.tower.wear(slot, id));
  showList(roomItems, roomNote, controls.room, (slot, id) => window.tower.place(slot, id));
  if (view.look !== look || view.room !== room || view.timeOfDay !== time) {
    look = view.look;
    room = view.room;
    time = view.timeOfDay;
    loop.invalidate();
  }
  // Reading during a session comes before looking tired.
  const posed = animator.setTired(view.tired);
  if (animator.setFocus(view.focusMinutesLeft !== null) || posed) loop.invalidate();

  // Mocha naps through a break and greets the user when it ends.
  const nowResting = view.breakMinutesLeft !== null;
  if (nowResting !== resting) {
    resting = nowResting;
    effects.clear();
    animator.play(resting ? 'sleep' : 'hop');
    if (!resting) effects.add('heart');
    loop.invalidate();
  }
}

/**
 * One of the Collection view's lists, rebuilt from the controls on every
 * view: each row's title, where it goes and its button.
 */
function showList<S extends AccessorySlot | DecorSlot>(
  list: HTMLUListElement,
  noteLine: HTMLElement,
  {
    rows,
    note,
  }: {
    rows: {
      title: string;
      where: string;
      label: string;
      request: { slot: S; id: ItemId | null };
    }[];
    note: string;
  },
  send: (slot: S, id: ItemId | null) => void,
): void {
  list.replaceChildren(
    ...rows.map(({ title, where, label, request }) => {
      const item = document.createElement('li');
      const name = document.createElement('span');
      name.className = 'title';
      name.textContent = title;
      const place = document.createElement('span');
      place.className = 'where';
      place.textContent = where;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => send(request.slot, request.id));
      item.append(name, place, button);
      return item;
    }),
  );
  noteLine.textContent = note;
}

const chatSection = element('chat', HTMLElement);
const memoriesSection = element('memories', HTMLElement);
const insightSection = element('insight', HTMLElement);
const profileSection = element('profile', HTMLElement);
const pastSection = element('past-chats', HTMLElement);
const VIEWS = {
  past: pastSection,
  main,
  collection,
  chat: chatSection,
  memories: memoriesSection,
  profile: profileSection,
  insight: insightSection,
};

/** Shows one view in place of the others, and moves focus into it. */
function showView(name: keyof typeof VIEWS, focus: HTMLElement): void {
  for (const [view, section] of Object.entries(VIEWS)) section.hidden = view !== name;
  focus.focus();
}

function act(action: TowerAction): void {
  window.tower.act(action);
  // The nap starts and ends when main reports the break.
  if (action === 'rest' || action === 'endBreak') return;
  animator.play('hop');
  effects.add('heart');
  loop.invalidate();
}

buttons.pet.addEventListener('click', () => act('pet'));
buttons.treat.addEventListener('click', () => act('treat'));
buttons.rest.addEventListener('click', () => act(restAction));
// Only the offered lengths reach main; anything else is ignored there too.
for (const button of lengthButtons) {
  const minutes = FOCUS_MINUTES.find((offered) => String(offered) === button.dataset['minutes']);
  if (minutes) button.addEventListener('click', () => window.tower.focus(minutes));
}
focusEnd.addEventListener('click', () => window.tower.focus(null));
findsButton.addEventListener('click', () => showView('collection', collectionBack));
collectionBack.addEventListener('click', () => showView('main', findsButton));

// The chat (ADR-0013). Everything shown is plain text: Mocha's answers come
// from a model and are never trusted as HTML.
const talkButton = element('talk', HTMLButtonElement);
const answerButton = element('answer', HTMLButtonElement);
const chatBack = element('chat-back', HTMLButtonElement);
const chatLog = element('chat-log', HTMLOListElement);
const chatLearned = element('chat-learned', HTMLElement);
const chatStatus = element('chat-status', HTMLElement);
const chatForm = element('chat-form', HTMLFormElement);
const chatInput = element('chat-input', HTMLTextAreaElement);
const chatSend = chatForm.querySelector('button') as HTMLButtonElement;
const chatRetry = element('chat-retry', HTMLButtonElement);
const memoriesButton = element('chat-memories', HTMLButtonElement);
const chatNew = element('chat-new', HTMLButtonElement);
const memoriesBack = element('memories-back', HTMLButtonElement);
const memoryList = element('memory-list', HTMLUListElement);
const memoriesEmpty = element('memories-empty', HTMLElement);
const forgetAll = element('forget-everything', HTMLButtonElement);
const memoriesStatus = element('memories-status', HTMLElement);

function bubble(from: ChatEntry['from'], text: string): HTMLLIElement {
  const item = document.createElement('li');
  item.className = from;
  item.textContent = text;
  chatLog.append(item);
  chatLog.scrollTop = chatLog.scrollHeight;
  return item;
}

// Whether the chat could be used when last asked, to go back to if a new chat fails.
let chatAvailable = false;

function setChatAvailable(available: boolean): void {
  chatAvailable = available;
  chatInput.disabled = !available;
  chatSend.disabled = !available;
  chatNew.disabled = !available;
  chatStatus.textContent = available ? '' : CHAT_PROBLEM_TEXTS.off;
}

// Main reports a memory only the first time the chat is read, so the note keeps what it showed.
let remembered: string[] = [];

function drawRemembered(fresh: readonly string[]): void {
  remembered = rememberedAfter(remembered, fresh);
  const note = rememberedNote(remembered);
  chatLearned.hidden = note === undefined;
  chatLearned.textContent = note ?? '';
}

// The box grows with its text in CSS (field-sizing), so nothing is measured per key.
function setChatInput(text: string): void {
  chatInput.value = text;
}

async function openChat(load = window.tower.chat): Promise<void> {
  const view = await load();
  chatLog.replaceChildren();
  for (const { from, text, remark } of view.entries) {
    const item = bubble(from, text);
    if (remark) item.classList.add('remark');
  }
  drawRemembered(view.learned);
  // An answer still on its way keeps its state: its bubbles are drawn again
  // (the stored history does not hold the message yet) and the input stays locked.
  chatState = reopenedChatState(chatState);
  chatRetry.hidden = true;
  setChatAvailable(view.available);
  const pending = pendingBubbles(chatState);
  if (pending) {
    userBubble = bubble('user', pending.user);
    answerBubble = bubble('mocha', pending.answer);
    drawChat();
  }
  showView('chat', view.available ? chatInput : chatBack);
}

// One message at a time goes through the state machine in chat-send.ts; this
// part only draws what `chatView` says and passes the events in.
let chatState: ChatSendState = CHAT_IDLE;
let userBubble: HTMLLIElement | undefined;
let answerBubble: HTMLLIElement | undefined;

const STOP_LABEL = "Stop Mocha's answer";

function drawChat(): void {
  const view = chatView(chatState);
  if (view.answer !== undefined && answerBubble) {
    answerBubble.textContent = view.answer;
    answerBubble.classList.toggle('thinking', view.thinking);
    // The status area announces the thinking state, so the bubble need not.
    if (view.thinking) answerBubble.setAttribute('aria-hidden', 'true');
    else answerBubble.removeAttribute('aria-hidden');
    chatLog.scrollTop = chatLog.scrollHeight;
  }
  chatInput.disabled = view.locked;
  // While an answer is on its way Send turns into Stop, and stays enabled.
  chatSend.disabled = false;
  chatSend.textContent = view.stoppable ? 'Stop' : 'Send';
  if (view.stoppable) chatSend.setAttribute('aria-label', STOP_LABEL);
  else chatSend.removeAttribute('aria-label');
  chatStatus.textContent = view.status;
  chatRetry.hidden = !view.canRetry;
}

async function askMocha(): Promise<void> {
  if (chatState.phase !== 'thinking') return;
  const { message, token } = chatState;
  forgottenWhileThinking = false;
  userBubble = bubble('user', message);
  answerBubble = bubble('mocha', '');
  drawChat();
  // Every event carries this send's token: if the Tower has moved on, the
  // state machine ignores it, so an old send never writes into a newer one.
  const reply = await window.tower.sendChat(message, (piece) => {
    chatState = nextChatState(chatState, { type: 'piece', token, piece });
    drawChat();
  });
  if (reply.ok) {
    // An answered remark is part of the chat like any other line.
    for (const item of chatLog.querySelectorAll('li.remark')) item.classList.remove('remark');
    // The kept answer is the cleaned one: show that, not the raw pieces. After a new chat
    // the state has moved on and this old answer is ignored.
    const before = chatState;
    chatState = nextChatState(before, { type: 'answered', token, text: reply.text });
    if (!applied(before, chatState)) return;
    drawChat();
    chatInput.focus();
    return;
  }
  const before = chatState;
  chatState = nextChatState(before, { type: 'failed', token, problem: reply.problem });
  settleChat(before);
}

// A remark forgotten while its answer is being written stays in the log: if
// the answer comes, it is saved with the chat.
let forgottenWhileThinking = false;
function removeRemarks(): void {
  for (const item of chatLog.querySelectorAll('li.remark')) item.remove();
}

/**
 * Draws what a failure or a stop left behind. Called by whichever of the two
 * moved the state (main's reply or the Stop click, in either order): the other
 * one finds the state already settled and does nothing.
 */
function settleChat(before: ChatSendState): void {
  if (!applied(before, chatState)) return;
  if (forgottenWhileThinking) removeRemarks();
  if (dropsBubbles(chatState)) {
    // The message goes back into the input, so it leaves the log until it is
    // sent again. A stopped partial answer stays in the log.
    userBubble?.remove();
    answerBubble?.remove();
    setChatInput(inputAfterFailure(chatState, chatInput.value));
  }
  drawChat();
  if (chatState.phase === 'failed' && chatState.problem === 'off') setChatAvailable(false);
  else chatInput.focus();
}

/**
 * Ends the chat going on and shows an empty one. The state is reset first, with a new token,
 * so the answer main is aborting (or any late piece of it) never draws into the new log.
 */
async function startNewChat(): Promise<void> {
  chatState = nextChatState(chatState, { type: 'reset' });
  userBubble = undefined;
  answerBubble = undefined;
  chatLog.replaceChildren();
  drawChat();
  // Locked until main has ended the old chat, so a message cannot reach it.
  chatInput.disabled = true;
  chatNew.disabled = true;
  const view = freshChat(await window.tower.newChat().catch(() => undefined));
  if (!view) {
    // Nothing is known about the old chat: leave the log empty, unlock the page as it was,
    // and say so.
    setChatAvailable(chatAvailable);
    chatStatus.textContent = NEW_CHAT_FAILED_TEXT;
    return;
  }
  drawRemembered(view.learned);
  for (const { from, text } of view.entries) bubble(from, text);
  setChatAvailable(view.available);
  if (view.available) chatInput.focus();
}

async function stopAnswer(): Promise<void> {
  const { token } = chatState;
  // Main says whether an answer was really on its way; if not, it is already finishing.
  if (!(await window.tower.stopChat())) return;
  const before = chatState;
  chatState = nextChatState(before, { type: 'stop', token });
  settleChat(before);
}

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (chatView(chatState).stoppable) {
    void stopAnswer();
    return;
  }
  const before = chatState;
  chatState = nextChatState(before, { type: 'send', message: chatInput.value });
  if (!startedSend(before, chatState)) return;
  setChatInput('');
  void askMocha();
});

// Enter sends, Shift+Enter is a new line. Enter that confirms an IME composition is left alone.
chatInput.addEventListener('keydown', (event) => {
  if (!sendsOnKey(event)) return;
  event.preventDefault();
  chatForm.requestSubmit();
});

chatRetry.addEventListener('click', () => {
  const failed = chatState;
  chatState = nextChatState(failed, { type: 'retry' });
  if (failed.phase !== 'failed' && failed.phase !== 'stopped') return;
  if (!startedSend(failed, chatState)) return;
  setChatInput(inputAfterRetry(failed.message, chatInput.value));
  void askMocha();
});

function showMemories(memories: MemoryView[]): void {
  memoriesStatus.textContent = '';
  memoriesEmpty.hidden = memories.length > 0;
  forgetAll.hidden = memories.length === 0;
  memoryList.replaceChildren(
    ...memories.map((memory) => {
      const item = document.createElement('li');
      const text = document.createElement('span');
      text.className = 'title';
      text.textContent = memory.pinned ? `📌 ${memory.text}` : memory.text;
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.textContent = memory.pinned ? 'Unpin' : 'Pin';
      pin.addEventListener('click', async () => {
        showMemories(await window.tower.pinMemory(memory.id, !memory.pinned));
      });
      const change = document.createElement('button');
      change.type = 'button';
      change.textContent = 'Edit';
      change.addEventListener('click', () => {
        const field = document.createElement('input');
        field.value = memory.text;
        field.maxLength = 200;
        field.setAttribute('aria-label', 'Memory');
        item.replaceChildren(field);
        field.focus();
        let saved = false;
        const save = async () => {
          if (saved) return;
          saved = true;
          const text = field.value.trim();
          const kept =
            text !== '' && text !== memory.text && (await window.tower.editMemory(memory.id, text));
          showMemories(await window.tower.memories());
          if (text !== '' && text !== memory.text && !kept) {
            memoriesStatus.textContent = 'That can’t be kept as a memory.';
          }
        };
        field.addEventListener('keydown', (key) => {
          if (key.key === 'Enter') void save();
          if (key.key === 'Escape') {
            saved = true;
            void window.tower.memories().then(showMemories);
          }
        });
        field.addEventListener('blur', () => void save());
      });
      const forget = document.createElement('button');
      forget.type = 'button';
      forget.textContent = 'Forget';
      forget.setAttribute('aria-label', `Forget: ${memory.text}`);
      forget.addEventListener('click', async () => {
        showMemories(await window.tower.forgetMemory(memory.id));
      });
      item.append(text, pin, change, forget);
      return item;
    }),
  );
}

// Forgetting everything asks once more first.
let confirmForget = false;
forgetAll.addEventListener('click', async () => {
  if (!confirmForget) {
    confirmForget = true;
    forgetAll.textContent = 'Really forget everything? Click again';
    return;
  }
  confirmForget = false;
  forgetAll.textContent = 'Forget everything';
  await window.tower.forgetEverything();
  chatLog.replaceChildren();
  showMemories([]);
});

talkButton.addEventListener('click', () => void openChat());
answerButton.addEventListener('click', () => void openChat(window.tower.answerRemark));
// A remark forgotten before it was answered leaves the log too.
window.tower.onRemarkForgotten(() => {
  if (chatState.phase === 'thinking') forgottenWhileThinking = true;
  else removeRemarks();
});
// A click on a comment: main has chosen its line, so the chat shows it. What
// is typed and not sent stays.
window.tower.onOpenChat(() => void openChat());
chatBack.addEventListener('click', () => showView('main', talkButton));
chatNew.addEventListener('click', () => void startNewChat());
async function openMemories(): Promise<void> {
  confirmForget = false;
  forgetAll.textContent = 'Forget everything';
  showMemories(await window.tower.memories());
  showView('memories', memoriesBack);
}
memoriesButton.addEventListener('click', () => void openMemories());
memoriesBack.addEventListener('click', () => void openChat());

// What Mocha knows about the user (ADR-0016). The text of every item comes from
// a model or from the user: it is drawn as text, never as HTML.
const profileButton = element('chat-profile', HTMLButtonElement);
const profileBack = element('profile-back', HTMLButtonElement);
const profileNote = element('profile-note', HTMLElement);
const profileLineNote = element('profile-line', HTMLElement);
const profileGroupsBox = element('profile-groups', HTMLElement);
const profileStatus = element('profile-status', HTMLElement);
const profileClear = element('profile-clear', HTMLButtonElement);
const profileDeleted = element('profile-deleted', HTMLElement);
const profileDeletedLink = element('profile-deleted-link', HTMLButtonElement);
profileNote.textContent = PROFILE_NOTE;
element('profile-deleted-text', HTMLElement).textContent = DELETED_NOTE_TEXT;
profileDeletedLink.textContent = DELETED_NOTE_LINK;
profileDeletedLink.addEventListener('click', () => void openMemories());

function profileButtonFor(label: string, ariaLabel: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.setAttribute('aria-label', ariaLabel);
  return button;
}

function showProfile(view: ProfileView, status = '', deleted = false): void {
  profileStatus.textContent = status;
  profileDeleted.hidden = !deleted;
  const line = profileLine(view);
  profileLineNote.hidden = line === '';
  profileLineNote.textContent = line;
  const groups = profileGroups(view);
  profileClear.hidden = groups.length === 0;
  profileGroupsBox.replaceChildren(
    ...groups.map((group) => {
      const box = document.createElement('div');
      box.className = 'profile-group';
      const title = document.createElement('h3');
      title.textContent = group.title;
      const list = document.createElement('ul');
      list.className = 'items profile-list';
      list.append(...group.items.map((item) => profileRow(item, group.title)));
      box.append(title, list);
      return box;
    }),
  );
}

/** A change came back: draw the new profile, or say why nothing changed and show the real one. */
async function profileChanged(reply: ProfileReply): Promise<void> {
  if (reply.ok) return showProfile(reply.view);
  showProfile(await window.tower.profile(), profileProblemText(reply.reason));
}

function profileRow(item: ProfileItemView, groupTitle: string): HTMLLIElement {
  const row = document.createElement('li');
  const text = document.createElement('span');
  text.className = 'item-text';
  const value = document.createElement('span');
  value.className = 'title';
  value.textContent = item.pinned ? `📌 ${item.value}` : item.value;
  const note = document.createElement('span');
  note.className = 'item-note';
  note.textContent = itemNote(item);
  text.append(value, note);
  const pin = profileButtonFor(
    item.pinned ? 'Unpin' : 'Pin',
    `${item.pinned ? 'Unpin' : 'Pin'}: ${item.value}`,
  );
  pin.addEventListener('click', async () => {
    await profileChanged(await window.tower.pinProfileItem(item.id, !item.pinned));
  });
  const change = profileButtonFor('Edit', `Edit: ${item.value}`);
  change.addEventListener('click', () => {
    const field = document.createElement('input');
    field.value = item.value;
    field.maxLength = 120;
    field.setAttribute('aria-label', groupTitle);
    row.replaceChildren(field);
    field.focus();
    let done = false;
    const save = async () => {
      if (done) return;
      done = true;
      const edited = field.value.trim();
      if (edited === '' || edited === item.value) return showProfile(await window.tower.profile());
      await profileChanged(await window.tower.editProfileItem(item.id, edited));
    };
    field.addEventListener('keydown', (key) => {
      if (key.key === 'Enter') void save();
      if (key.key === 'Escape') {
        done = true;
        void window.tower.profile().then((view) => showProfile(view));
      }
    });
    field.addEventListener('blur', () => void save());
  });
  const remove = profileButtonFor('Delete', `Delete: ${item.value}`);
  remove.addEventListener('click', async () => {
    const reply = await window.tower.deleteProfileItem(item.id);
    if (reply.ok) showProfile(reply.view, '', showsDeletedNote(reply));
    else await profileChanged(reply);
  });
  row.append(text, pin, change, remove);
  return row;
}

// Clearing the profile asks once more first, like forgetting everything.
let confirmClear = false;
function resetClear(): void {
  confirmClear = false;
  profileClear.textContent = 'Clear profile';
}
profileClear.addEventListener('click', async () => {
  if (!confirmClear) {
    confirmClear = true;
    profileClear.textContent = 'Really clear the profile? Click again';
    return;
  }
  resetClear();
  showProfile(await window.tower.clearProfile());
});
profileButton.addEventListener('click', async () => {
  resetClear();
  showProfile(await window.tower.profile());
  showView('profile', profileBack);
});
profileBack.addEventListener('click', () => void openChat());

// The past chats (ADR-0013): a read-only list, with the summary of each and a way to delete one.
// Everything from a model is drawn as text, never as HTML.
const pastButton = element('chat-past', HTMLButtonElement);
const pastBack = element('past-back', HTMLButtonElement);
const pastList = element('past-list', HTMLUListElement);
const pastEmpty = element('past-empty', HTMLElement);
const pastStatus = element('past-status', HTMLElement);

let pastRows: PastChatRow[] = [];
let confirmingDelete: number | undefined;

function pastText(tag: 'span' | 'p', className: string, text: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function pastButtonFor(label: string, ariaLabel: string, danger: boolean): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = danger ? 'small danger' : 'small';
  button.textContent = label;
  button.setAttribute('aria-label', ariaLabel);
  return button;
}

/** Draws the rows; the buttons come back so focus can be put where it belongs. */
function drawPastChats(rows: PastChatRow[]): Map<number, HTMLButtonElement> {
  pastRows = rows;
  pastEmpty.hidden = rows.length > 0;
  pastEmpty.textContent = NO_PAST_CHATS_TEXT;
  const focusable = new Map<number, HTMLButtonElement>();
  pastList.replaceChildren(
    ...rows.map((row) => {
      const item = document.createElement('li');
      const meta = pastText('span', 'meta', '');
      meta.append(pastText('span', 'date', row.date));
      if (row.status) meta.append(pastText('span', 'status', row.status));
      if (row.turns) meta.append(pastText('span', 'turns', row.turns));
      item.append(meta, pastText('p', row.grey ? 'summary grey' : 'summary', row.text));
      if (row.note) item.append(pastText('p', 'note', row.note));
      if (!row.deletable) return item;
      const actions = document.createElement('div');
      actions.className = 'actions';
      if (confirmingDelete === row.id) {
        // The safe choice gets the focus.
        const keep = pastButtonFor('Keep', `Keep chat from ${row.date}`, false);
        const yes = pastButtonFor('Delete', row.confirmLabel, true);
        keep.addEventListener('click', () => {
          confirmingDelete = undefined;
          drawPastChats(pastRows).get(row.id)?.focus();
        });
        yes.addEventListener('click', () => void deletePastChat(row.id));
        actions.append(yes, keep);
        item.append(pastText('p', 'confirm', DELETE_CONFIRM_TEXT), actions);
        focusable.set(row.id, keep);
        return item;
      }
      const del = pastButtonFor('Delete', row.deleteLabel, false);
      del.addEventListener('click', () => {
        confirmingDelete = row.id;
        pastStatus.textContent = '';
        drawPastChats(pastRows).get(row.id)?.focus();
      });
      actions.append(del);
      item.append(actions);
      focusable.set(row.id, del);
      return item;
    }),
  );
  return focusable;
}

/** Reads the list again from main; false (with a line saying so) when that failed. */
async function refreshPastChats(): Promise<Map<number, HTMLButtonElement> | undefined> {
  const list = pastChatList(await window.tower.pastChats().catch(() => undefined));
  if (!list) {
    pastStatus.textContent = PAST_CHATS_FAILED_TEXT;
    return undefined;
  }
  return drawPastChats(list.map(pastChatRow));
}

async function deletePastChat(id: number): Promise<void> {
  const place = pastRows.filter((row) => row.deletable).findIndex((row) => row.id === id);
  confirmingDelete = undefined;
  const result = await window.tower.deleteChat(id).catch(() => undefined);
  // Whatever happened, the list is read again: it is what main says it is now.
  const drawn = await refreshPastChats();
  if (!drawn) return;
  pastStatus.textContent = deleteNote(result);
  const left = pastRows.filter((row) => row.deletable);
  const next = focusAfterDelete(place, left.length);
  const target = next === undefined ? undefined : drawn.get(left[next]?.id ?? 0);
  (target ?? pastBack).focus();
}

pastButton.addEventListener('click', async () => {
  confirmingDelete = undefined;
  pastStatus.textContent = '';
  await refreshPastChats();
  showView('past', pastBack);
});
pastBack.addEventListener('click', () => void openChat());

// The weekly insight (ADR-0013), plain text like the chat.
const weekButton = element('week', HTMLButtonElement);
const insightBack = element('insight-back', HTMLButtonElement);
const insightText = element('insight-text', HTMLElement);
const insightWhen = element('insight-when', HTMLElement);
const insightStatus = element('insight-status', HTMLElement);
const insightWrite = element('insight-write', HTMLButtonElement);

function showInsight(view: InsightView): void {
  const insight = view.available ? view.insight : undefined;
  insightText.hidden = insight === undefined;
  insightText.textContent = insight?.text ?? '';
  insightWhen.hidden = insight === undefined;
  insightWhen.textContent = insight ? insightDate(insight.writtenAt) : '';
  insightWrite.textContent = insight ? 'Ask again' : 'Ask Mocha about my week';
  insightWrite.disabled = !view.available;
  insightStatus.textContent = view.available ? '' : INSIGHT_PROBLEM_TEXTS.off;
}

weekButton.addEventListener('click', async () => {
  showInsight(await window.tower.insight());
  showView('insight', insightWrite.disabled ? insightBack : insightWrite);
});
insightBack.addEventListener('click', () => showView('main', weekButton));
insightWrite.addEventListener('click', async () => {
  insightWrite.disabled = true;
  insightStatus.textContent = 'Mocha is thinking about your week…';
  const reply = await window.tower.writeInsight();
  if (reply.ok) {
    showInsight(reply.view);
  } else {
    insightWrite.disabled = reply.problem === 'off';
    insightStatus.textContent = INSIGHT_PROBLEM_TEXTS[reply.problem];
  }
});
window.tower.onNeeds(show);
window.tower.ready(); // listening now: ask main for the needs

// No work while the window is hidden.
const syncLoop = () => (document.hidden ? loop.stop() : loop.start());
document.addEventListener('visibilitychange', syncLoop);
syncLoop();
