import type {
  AccessorySlot,
  BrowserCapability,
  BrowsingPose,
  DecorSlot,
  ItemId,
  Look,
  RitualId,
  RitualPose,
} from '@mocha/core';
import type { AiChange, AiTry, AiView } from './ai.ts';
import type { BrowserView } from './browser.ts';
import type {
  ChatReply,
  ChatView,
  DeleteChatResult,
  InsightReply,
  InsightView,
  MemoryView,
  PastChat,
} from './chat.ts';
import type { CommentShow } from './comment.ts';
import type { LoginItem } from './login-item.ts';
import type { AppearanceView, LookName } from './looks.ts';
import type { FlightChange } from './overlay.ts';
import type { Preferences } from './preferences.ts';
import type { ProfileReply, ProfileView } from './profile.ts';
import type { ReminderChoice, ReminderShow } from './reminder.ts';
import type { RitualShow } from './ritual.ts';
import type { SoundKind } from './sounds.ts';
import type { StareChange } from './stare-change.ts';
import type { FocusMinutes, TowerAction, TowerView } from './tower.ts';

/**
 * IPC channel names shared by the main process and the preload script.
 *
 * Kept free of dependencies so the preload bundle stays tiny. Payload
 * schemas live in the main process, which is the only side that validates.
 */
export const IpcChannel = {
  /** Renderer → main (send): report a renderer error to the main-process log. */
  ReportRendererError: 'app:report-renderer-error',
  /** Overlay → main (send): whether the cursor is over Mocha's pixels. */
  SetOverlayInteractive: 'overlay:set-interactive',
  /** Overlay → main (send): "start" or "end" of dragging Mocha around. */
  DragOverlay: 'overlay:drag',
  /** Main → overlay: cursor position relative to the window, sent when it changes. */
  OverlayCursor: 'overlay:cursor',
  /** Main → overlay: Mocha was paused (true) or resumed (false) from the tray. */
  OverlayPaused: 'overlay:paused',
  /** Main → overlay: the user switched to another Space (macOS). */
  OverlaySpaceChanged: 'overlay:space-changed',
  /** Main → overlay: a break started (true) or ended (false); Mocha naps through it. */
  OverlayResting: 'overlay:resting',
  /** Main → overlay: a stage of a flight to a new perch (take-off, fly, land, end). */
  OverlayFlight: 'overlay:flight',
  /** Overlay → main (send): the page listens now; send it the current state. */
  OverlayReady: 'overlay:ready',
  /** Overlay → main (send): Mocha was double-clicked; open its Tower. */
  OpenTower: 'overlay:open-tower',
  /** Main → overlay: the pose of the ritual done together, or null when none runs. */
  OverlayRitual: 'overlay:ritual',
  /** Main → overlay: a focus session started (true) or ended (false): Mocha reads along. */
  OverlayFocusing: 'overlay:focusing',
  /** Main → overlay: Mocha's energy fell below (true) or rose above (false) the tired line. */
  OverlayTired: 'overlay:tired',
  /** Main → overlay: the pose for what the user does in the browser, or null for none. */
  OverlayBrowsing: 'overlay:browsing',
  /** Main → overlay (no data): Mocha found something during the break that just ended. */
  OverlayFound: 'overlay:found',
  /** Main → overlay: what Mocha wears, when the page loads and when it changes. */
  OverlayLook: 'overlay:look',
  /** Main → overlay: whether sounds are on, when the page loads and when it changes. */
  OverlaySounds: 'overlay:sounds',
  /** Main → overlay: a moment that has a sound; played only while sounds are on. */
  OverlaySound: 'overlay:sound',
  /** Overlay → main (send): the user petted Mocha on the desktop. */
  OverlayPetted: 'overlay:petted',
  /** Overlay → main (send): the pointer rested on Mocha; main decides whether it caws. */
  OverlayCaw: 'overlay:caw',
  /** Main → overlay: Mocha turns to look at the user, or the look ends ({ kind, instant? }). */
  OverlayStare: 'overlay:stare',
  /** Overlay → main (send): whether the skin shown has a stare or startle, sent at each load. */
  OverlayStareCapable: 'overlay:stare-capable',
  /** Main → tower: Mocha's needs, sent when the page loads and when they change. */
  TowerNeeds: 'tower:needs',
  /** Tower → main (send): the page listens now; send it the needs. */
  TowerReady: 'tower:ready',
  /** Tower → main (send): start a focus session of 25, 40 or 50 minutes, or end it (null). */
  TowerFocus: 'tower:focus',
  /** Tower → main (send): put a found accessory on in its slot, or take it off (null). */
  TowerWear: 'tower:wear',
  /** Tower → main (send): put a found decor item in its slot of the room, or clear it (null). */
  TowerPlace: 'tower:place',
  /** Tower → main (send): pet, treat or rest together. */
  TowerAct: 'tower:act',
  /** Main → reminder: what to show (work and break durations). */
  ReminderShow: 'reminder:show',
  /** Main → comment: what Mocha says about what the user does in the browser. */
  CommentShow: 'comment:show',
  /** Comment → main (send): the pointer came onto the bubble, or left it. */
  CommentPointer: 'comment:pointer',
  /** Comment → main (send): the user clicked the bubble. No payload. */
  CommentAnswer: 'comment:answer',
  /** Reminder → main (send): the user's answer: accept, snooze or dismiss. */
  ReminderChoose: 'reminder:choose',
  /** Ritual → main (send): the page listens now; send it where it sits. */
  RitualReady: 'ritual:ready',
  /** Main → ritual: which side of Mocha the bubble sits on. */
  RitualShow: 'ritual:show',
  /** Ritual → main (send): the user started a ritual. */
  RitualStart: 'ritual:start',
  /** Ritual → main (send): the ritual ran to its end. */
  RitualFinish: 'ritual:finish',
  /** Ritual → main (send): close the bubble ("Just rest", "Stop" or done). */
  RitualClose: 'ritual:close',
  /** Settings → main (invoke): the current preferences. */
  SettingsLoad: 'settings:load',
  /** Settings → main (invoke): save and apply preferences; resolves to whether they were saved. */
  SettingsSave: 'settings:save',
  /** Settings → main (invoke, no data): whether Mocha opens at login. */
  SettingsLoginItem: 'settings:login-item',
  /** Settings → main (invoke): open Mocha at login or not; resolves to the new state. */
  SettingsOpenAtLogin: 'settings:open-at-login',
  /** Settings → main (invoke, no data): whether sounds are on. */
  SettingsSounds: 'settings:sounds',
  /** Settings → main (invoke): turn sounds on or off; resolves to the new state. */
  SettingsSetSounds: 'settings:set-sounds',
  /** Settings → main (invoke, no data): whether Mocha changes its perch now and then. */
  SettingsPerch: 'settings:perch',
  /** Settings → main (invoke): turn perch flights on or off; resolves to the new state. */
  SettingsAppearance: 'settings:appearance',
  SettingsSetLook: 'settings:set-look',
  SettingsSetPerch: 'settings:set-perch',
  /** Settings → main (invoke, no data): the browser companion's state. */
  SettingsBrowser: 'settings:browser',
  /** Settings → main (invoke): let the extension connect or not; resolves to the new state. */
  SettingsAllowBrowser: 'settings:allow-browser',
  /** Settings → main (invoke, no data): a new pairing code; the old one stops working. */
  SettingsNewPairingCode: 'settings:new-pairing-code',
  /** Settings → main (invoke, no data): put the pairing code on the clipboard. */
  SettingsCopyPairingCode: 'settings:copy-pairing-code',
  /** Settings → main (invoke): turn one capability on or off; resolves to the new state. */
  SettingsSetCapability: 'settings:set-capability',
  /** Settings → main (invoke): the AI section; the Claude key is never sent back. */
  SettingsAi: 'settings:ai',
  SettingsChangeAi: 'settings:change-ai',
  /** Settings → main (invoke): one way only; main encrypts it with the keychain. */
  SettingsSaveClaudeKey: 'settings:save-claude-key',
  SettingsForgetClaudeKey: 'settings:forget-claude-key',
  SettingsTryAi: 'settings:try-ai',
  /** Settings → main (invoke, no data): deletes the chat, summaries, memories and insight. */
  SettingsForgetEverything: 'settings:forget-everything',
  /** Tower → main (invoke): the chat, sending a message, and what Mocha remembers. */
  TowerChat: 'tower:chat',
  TowerChatSend: 'tower:chat-send',
  /** Tower → main (invoke): stop the answer being written; true if one was. */
  TowerChatStop: 'tower:chat-stop',
  /** Tower → main (invoke, no data): ends the chat going on and gives the fresh view. */
  TowerChatNew: 'tower:chat-new',
  /** Tower → main (invoke, no data): the past chats, newest first, with their summaries. */
  TowerChatPast: 'tower:chat-past',
  /** Tower → main (invoke, a chat id): deletes one past chat; its memories stay. */
  TowerChatDelete: 'tower:chat-delete',
  /** Main → Tower: a piece of Mocha's answer as it arrives. */
  TowerChatText: 'tower:chat-text',
  /** Tower → main (invoke, no data): opens the chat on Mocha's last remark. */
  TowerAnswerRemark: 'tower:answer-remark',
  /** Main → Tower (no data): the remark waiting for an answer was forgotten. */
  TowerRemarkForgotten: 'tower:remark-forgotten',
  /** Main → Tower: show the chat, after a click on a comment. No payload. */
  TowerOpenChat: 'tower:open-chat',
  TowerMemories: 'tower:memories',
  TowerEditMemory: 'tower:edit-memory',
  TowerPinMemory: 'tower:pin-memory',
  TowerForgetMemory: 'tower:forget-memory',
  TowerForgetEverything: 'tower:forget-everything',
  /** Tower → main (invoke): what Mocha learned about the user, and the user's changes to it. */
  TowerProfile: 'tower:profile',
  TowerProfileEdit: 'tower:profile-edit',
  TowerProfilePin: 'tower:profile-pin',
  TowerProfileDelete: 'tower:profile-delete',
  TowerProfileClear: 'tower:profile-clear',
  /** Tower → main (invoke): the weekly insight, and asking for a new one. */
  TowerInsight: 'tower:insight',
  TowerWriteInsight: 'tower:write-insight',
} as const;

export type IpcChannel = (typeof IpcChannel)[keyof typeof IpcChannel];

export interface RendererErrorReport {
  message: string;
  source?: string;
}

/** The API the preload script exposes to renderers as `window.mocha`. */
export interface MochaBridge {
  reportError(report: RendererErrorReport): void;
  /** Overlay only: let clicks reach Mocha (true) or fall through (false). */
  setOverlayInteractive(interactive: boolean): void;
  /** Overlay only: the user started or stopped dragging Mocha. */
  dragOverlay(phase: 'start' | 'end'): void;
  /** Overlay only: cursor position relative to the window. Returns an unsubscribe function. */
  onCursorMove(callback: (point: { x: number; y: number }) => void): () => void;
  /** Overlay only: pause state changes. Returns an unsubscribe function. */
  onPausedChange(callback: (paused: boolean) => void): () => void;
  /** Overlay only: the user switched Spaces. Returns an unsubscribe function. */
  onSpaceChanged(callback: () => void): () => void;
  /** Overlay only: a break started or ended. Returns an unsubscribe function. */
  onRestingChange(callback: (resting: boolean) => void): () => void;
  /** Overlay only: Mocha takes off, flies, lands or is done flying. Returns an unsubscribe function. */
  onFlightChange(callback: (flight: FlightChange) => void): () => void;
  /** Overlay only: the page listens now and wants the current state. */
  ready(): void;
  /** Overlay only: a ritual started (its pose) or ended (null). Returns an unsubscribe function. */
  onRitualChange(callback: (pose: RitualPose | null) => void): () => void;
  /** Overlay only: a focus session started or ended. Returns an unsubscribe function. */
  onFocusingChange(callback: (focusing: boolean) => void): () => void;
  /** Overlay only: Mocha became tired or rested. Returns an unsubscribe function. */
  onTiredChange(callback: (tired: boolean) => void): () => void;
  /** Overlay only: the user does something else in the browser. Returns an unsubscribe function. */
  onBrowsingChange(callback: (pose: BrowsingPose | null) => void): () => void;
  /** Overlay only: Mocha found something. Returns an unsubscribe function. */
  onFound(callback: () => void): () => void;
  /** Overlay only: what Mocha wears. Returns an unsubscribe function. */
  onLookChange(callback: (look: Look) => void): () => void;
  /** Overlay only: sounds were turned on or off. Returns an unsubscribe function. */
  onSoundsChange(callback: (enabled: boolean) => void): () => void;
  /** Overlay only: a moment with a sound. Returns an unsubscribe function. */
  onSound(callback: (kind: SoundKind) => void): () => void;
  /** Overlay only: open Mocha's Tower. */
  openTower(): void;
  /** Overlay only: the user petted Mocha, which lifts its mood. */
  petted(): void;
  /** Overlay only: the pointer rested on Mocha. Main decides whether it caws. */
  requestCaw(): void;
  /** Overlay only: Mocha turns to look at the user, or stops. Returns an unsubscribe function. */
  onStareChange(callback: (change: StareChange) => void): () => void;
  /** Overlay only: whether the skin shown can stare or startle (main asks nothing of one that cannot). */
  stareCapable(capable: boolean): void;
}

/** The API the reminder's own preload exposes as `window.reminder`. Nothing else. */
export interface ReminderBridge {
  /** What to show; sent again when the bubble moves. Returns an unsubscribe function. */
  onShow(callback: (show: ReminderShow) => void): () => void;
  /** The user's answer. */
  choose(choice: ReminderChoice): void;
}

/** The API the comment bubble's own preload exposes as `window.comment`. Nothing else. */
export interface CommentBridge {
  /** What Mocha says, and where; sent again when the bubble moves. Returns an unsubscribe function. */
  onShow(callback: (show: CommentShow) => void): () => void;
  /** The pointer came onto the bubble, or left it. */
  pointer(over: boolean): void;
  /** The user clicked the bubble; main knows which line it shows. */
  answer(): void;
}

/** The API the settings window's own preload exposes as `window.settings`. Nothing else. */
export interface SettingsBridge {
  load(): Promise<Preferences>;
  /** Resolves to false if the main process rejected the values. */
  save(preferences: Preferences): Promise<boolean>;
  /** Whether Mocha opens at login, read from the system. */
  loginItem(): Promise<LoginItem>;
  /** Asks the system to open Mocha at login or not; resolves to the new state. */
  setOpenAtLogin(open: boolean): Promise<LoginItem>;
  /** Whether Mocha makes sounds. */
  sounds(): Promise<boolean>;
  /** Turns sounds on or off; resolves to the new state. */
  setSounds(enabled: boolean): Promise<boolean>;
  /** Whether Mocha changes its perch now and then. */
  perch(): Promise<boolean>;
  /** Turns perch flights on or off; resolves to the new state. */
  setPerch(enabled: boolean): Promise<boolean>;
  /** Which look Mocha shows and which are offered (Appearance). */
  appearance(): Promise<AppearanceView>;
  /** Asks for another look; resolves to what is shown after (busy when Mocha was flying). */
  setLook(look: LookName): Promise<AppearanceView>;
  /** The browser companion: allowed, pairing code and capabilities. */
  browser(): Promise<BrowserView>;
  allowBrowser(allowed: boolean): Promise<BrowserView>;
  newPairingCode(): Promise<BrowserView>;
  /** Resolves to false when there is no code to copy. */
  copyPairingCode(): Promise<boolean>;
  setCapability(name: BrowserCapability, enabled: boolean): Promise<BrowserView>;
  /** The AI section (ADR-0013). */
  ai(): Promise<AiView>;
  changeAi(change: AiChange): Promise<AiView>;
  /** Hands the key to main, which keeps it encrypted; it never comes back. */
  saveClaudeKey(key: string): Promise<AiView>;
  forgetClaudeKey(): Promise<AiView>;
  /** Asks the chosen model for a hello. */
  tryAi(): Promise<AiTry>;
  /** Deletes the chat, summaries, memories and insight (ADR-0013). */
  forgetEverything(): Promise<void>;
}

/** The API the Tower window's own preload exposes as `window.tower`. Nothing else. */
export interface TowerBridge {
  /** Mocha's needs, now and whenever they change. Returns an unsubscribe function. */
  onNeeds(callback: (view: TowerView) => void): () => void;
  /** The page listens now and wants the needs. */
  ready(): void;
  /** Care for Mocha. */
  act(action: TowerAction): void;
  /** Starts a focus session of `minutes`, or ends the running one (null). */
  focus(minutes: FocusMinutes | null): void;
  /** Puts a found accessory on in `slot`, or takes the slot's off (null). */
  wear(slot: AccessorySlot, id: ItemId | null): void;
  /** Puts a found decor item in `slot` of the room, or clears the slot (null). */
  place(slot: DecorSlot, id: ItemId | null): void;
  /** The chat (ADR-0013). */
  chat(): Promise<ChatView>;
  /** The chat with Mocha's last remark waiting for an answer, if it still may be. */
  answerRemark(): Promise<ChatView>;
  /** The waiting remark was forgotten. Returns an unsubscribe function. */
  onRemarkForgotten(callback: () => void): () => void;
  /** A click on a comment asks for the chat. Returns an unsubscribe function. */
  onOpenChat(callback: () => void): () => void;
  /** Sends a message; `onText` gets Mocha's answer piece by piece. */
  sendChat(message: string, onText: (piece: string) => void): Promise<ChatReply>;
  /** Stops the answer being written; nothing of it is kept. True if one was coming. */
  stopChat(): Promise<boolean>;
  /** Ends the chat going on (it is kept, and summed up later) and gives the fresh, empty chat. */
  newChat(): Promise<ChatView>;
  /** The past chats, newest first, with their summaries. */
  pastChats(): Promise<PastChat[]>;
  /** Deletes one past chat (never the one going on); the memories Mocha kept from it stay. */
  deleteChat(id: number): Promise<DeleteChatResult>;
  memories(): Promise<MemoryView[]>;
  /** False when the new text may not be kept; the list is unchanged then. */
  editMemory(id: number, text: string): Promise<boolean>;
  pinMemory(id: number, pinned: boolean): Promise<MemoryView[]>;
  forgetMemory(id: number): Promise<MemoryView[]>;
  forgetEverything(): Promise<void>;
  /** What Mocha learned about the user (ADR-0016). */
  profile(): Promise<ProfileView>;
  /** Sets the text of an item; it is checked in main and the item is pinned. */
  editProfileItem(id: string, value: string): Promise<ProfileReply>;
  pinProfileItem(id: string, pinned: boolean): Promise<ProfileReply>;
  deleteProfileItem(id: string): Promise<ProfileReply>;
  /** Forgets the whole profile. */
  clearProfile(): Promise<ProfileView>;
  /** The weekly insight (ADR-0013). */
  insight(): Promise<InsightView>;
  /** Asks Mocha to write one now, about the past seven days. */
  writeInsight(): Promise<InsightReply>;
}

/** The API the ritual bubble's own preload exposes as `window.ritual`. Nothing else. */
export interface RitualBridge {
  /** The page listens now and wants to know where it sits. */
  ready(): void;
  /** Where the bubble sits; sent again when it moves. Returns an unsubscribe function. */
  onShow(callback: (show: RitualShow) => void): () => void;
  start(ritual: RitualId): void;
  finish(): void;
  close(): void;
}
