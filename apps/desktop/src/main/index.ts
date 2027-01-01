import { existsSync, realpathSync, statSync } from 'node:fs';
import { readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  BARE_LOOK,
  type BrowserCapability,
  type BrowsingContext,
  type BrowsingPose,
  browsingPose,
  cleanMemory,
  createCawGate,
  dayNumbers,
  EMPTY_ROOM,
  EXTENSION_ORIGIN,
  FRESH_TALK,
  findsEventForBreakChange,
  hushEnd,
  isQuietTime,
  isTired,
  localDay,
  minuteOfDay,
  NO_BROWSER_CAPABILITIES,
  needsActivity,
  needsEventsForBreakChange,
  nextTalk,
  type PageGist,
  place,
  type RitualPose,
  type Saying,
  validLook,
  validRoom,
  wear,
} from '@mocha/core';
import {
  app,
  type BrowserWindow,
  clipboard,
  Menu,
  nativeImage,
  net,
  powerMonitor,
  protocol,
  safeStorage,
  screen,
  session,
  systemPreferences,
  Tray,
} from 'electron';
import { INSIGHT_NEWS } from '../shared/chat.ts';
import {
  COMMENT_HEIGHT,
  COMMENT_SHOW_MS,
  COMMENT_WIDTH,
  type CommentShow,
} from '../shared/comment.ts';
import { IpcChannel } from '../shared/ipc-channels.ts';
import {
  AVAILABLE_LOOKS,
  initialLook,
  LOOK_SPRITE_SIZES,
  type LookName,
  shownLook,
} from '../shared/looks.ts';
import { overlaySize } from '../shared/overlay.ts';
import { DEFAULT_PREFERENCES, type Preferences, toBreakConfig } from '../shared/preferences.ts';
import { REMINDER_HEIGHT, REMINDER_WIDTH, type ReminderShow } from '../shared/reminder.ts';
import { RITUAL_HEIGHT, RITUAL_WIDTH, type RitualShow } from '../shared/ritual.ts';
import type { SoundKind } from '../shared/sounds.ts';
import type { FocusMinutes } from '../shared/tower.ts';
import { createActivityTracker } from './activity/activity-tracker.ts';
import { createBreakController } from './activity/break-controller.ts';
import { createChangeReporter } from './activity/change-reporter.ts';
import { createSessionRecorder, SESSION_HEARTBEAT_MS } from './activity/session-recorder.ts';
import { createTodayStats } from './activity/today-stats.ts';
import { createAiAccess } from './ai/ai-access.ts';
import { type AiSettings, DEFAULT_AI, providerFor, readerFor, tryAi } from './ai/ai-settings.ts';
import { createChatService, recentPages, toChatEntry, toPastChat } from './ai/chat-service.ts';
import { createChatWeek } from './ai/chat-week.ts';
import { writeComment } from './ai/comment-writer.ts';
import { createInsightService } from './ai/insight-service.ts';
import { createKeyStore } from './ai/key-store.ts';
import { ollamaModels } from './ai/ollama-provider.ts';
import { createPageReader } from './ai/page-reader.ts';
import { createProfileAccess } from './ai/profile-access.ts';
import { handleApiRequest } from './api/api-handler.ts';
import { type ApiServer, startApiServer } from './api/api-server.ts';
import { browserView } from './api/browser-view.ts';
import { createBrowsingAwareness, samePage } from './api/browsing-awareness.ts';
import { newPairingToken } from './api/pairing-token.ts';
import { createRateLimiter } from './api/rate-limiter.ts';
import { createPauseController } from './app-state/pause-controller.ts';
import { startCursorTracker } from './cursor/cursor-tracker.ts';
import { createFindsRepository } from './db/finds-repository.ts';
import { createMemoryRepository } from './db/memory-repository.ts';
import { createNeedsRepository } from './db/needs-repository.ts';
import { openDatabase } from './db/open-database.ts';
import { createProfileRepository } from './db/profile-repository.ts';
import { createSessionRepository } from './db/session-repository.ts';
import { devUserDataFolder } from './dev-user-data.ts';
import { registerAiHandlers } from './ipc/register-ai-handlers.ts';
import { type ChatAccess, registerChatHandlers } from './ipc/register-chat-handlers.ts';
import { registerCommentHandlers } from './ipc/register-comment-handlers.ts';
import { registerIpcHandlers } from './ipc/register-ipc-handlers.ts';
import { registerOverlayHandlers } from './ipc/register-overlay-handlers.ts';
import { registerProfileHandlers } from './ipc/register-profile-handlers.ts';
import { registerReminderHandlers } from './ipc/register-reminder-handlers.ts';
import { registerRitualHandlers } from './ipc/register-ritual-handlers.ts';
import { registerSettingsHandlers } from './ipc/register-settings-handlers.ts';
import { registerTowerHandlers } from './ipc/register-tower-handlers.ts';
import { createFindsKeeper } from './pet/finds-keeper.ts';
import { createKeyClock } from './pet/key-clock.ts';
import { createNeedsKeeper } from './pet/needs-keeper.ts';
import {
  applyPerchChoice,
  createPerchController,
  dragWhenGrounded,
  type PerchController,
  userAway,
} from './pet/perch-controller.ts';
import { createPetQuiet, flightQuiet, stareQuiet } from './pet/pet-quiet.ts';
import { createStareController, type StareController } from './pet/stare-controller.ts';
import {
  disturbStareOnPet,
  endStareOnGrab,
  endStareOnHover,
  endStareWhenQuiet,
} from './pet/stare-ends.ts';
import { towerView } from './pet/tower-view.ts';
import { type DueState, reminderInfo } from './reminder/reminder-info.ts';
import { reminderPosition } from './reminder/reminder-placement.ts';
import { reminderTransition } from './reminder/reminder-transition.ts';
import { followRitualPoses } from './ritual/ritual-poses.ts';
import { createRitualTracker } from './ritual/ritual-tracker.ts';
import { ritualTransition } from './ritual/ritual-transition.ts';
import { loginItemView } from './settings/login-item.ts';
import { chooseLook } from './settings/look-choice.ts';
import { createSettingsStore, type Settings } from './settings/settings-store.ts';
import { watchSpaceChanges } from './space/space-watcher.ts';
import { chatSeesBrowsing, createChatMoment, forgetWhenAway } from './talk/chat-moment.ts';
import { createChatOpener, createCommentAnswer } from './talk/comment-answer.ts';
import { keepQuiet } from './talk/keep-quiet.ts';
import { createSaidLately, type SaidLine } from './talk/said-lately.ts';
import { trayIconBitmap } from './tray/tray-icon.ts';
import { trayMenuTemplate } from './tray/tray-menu.ts';
import { appPageUrl, type RendererPage } from './windows/app-protocol.ts';
import { registerAppScheme, serveAppScheme } from './windows/app-protocol-register.ts';
import { createBubbleWindow } from './windows/create-bubble-window.ts';
import { createOverlayWindow } from './windows/create-overlay-window.ts';
import { createSettingsWindow } from './windows/create-settings-window.ts';
import { createTowerWindow } from './windows/create-tower-window.ts';
import {
  initialOverlayPosition,
  placeOnDisplays,
  resizedPosition,
} from './windows/overlay-placement.ts';
import { singleWindow } from './windows/single-window.ts';
import { createWindowDragger } from './windows/window-dragger.ts';

// Composition root: wires Electron to the app's modules. Logic lives in
// the imported modules, which are unit-tested; this file stays thin.

const preloadPath = join(import.meta.dirname, '../preload/index.cjs');
// Set by electron-vite in development only.
const devServerUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];

// The reminder, ritual, comment, settings and Tower windows each have their own preload and page.
type Page = Exclude<RendererPage, 'index'>;
const pagePreload = (page: Page) => join(import.meta.dirname, `../preload/${page}.cjs`);
// Every page is a URL: the dev server's in development, app://mocha/<page>.html otherwise.
// Nothing is loaded from file://.
const pageUrl = (page: RendererPage) =>
  devServerUrl ? new URL(`${page}.html`, devServerUrl).href : appPageUrl(page);
// A page that draws Mocha learns its look from the query (?look=baby); the
// name comes from the looks list, never from a file or a page. The sender
// check ignores the query.
const loadPage = (target: BrowserWindow, page: RendererPage, look?: LookName) => {
  const url = new URL(pageUrl(page));
  if (look !== undefined) url.searchParams.set('look', look);
  return target.loadURL(url.href);
};
const loadOverlay = (target: BrowserWindow, look: LookName) => loadPage(target, 'index', look);

const every = (ms: number, callback: () => void) => {
  const id = setInterval(callback, ms);
  return () => clearInterval(id);
};
const after = (ms: number, callback: () => void) => {
  const id = setTimeout(callback, ms);
  return () => clearTimeout(id);
};

const workAreas = () => screen.getAllDisplays().map((display) => display.workArea);

/** Where the local API listens unless that port is taken (ADR-0011). */
const DEFAULT_API_PORT = 47213;

// Kept at module level: a tray that is garbage-collected disappears.
let tray: Tray | undefined;

function createTrayIcon() {
  const { width, height, data } = trayIconBitmap(2);
  const icon = nativeImage.createFromBitmap(Buffer.from(data), { width, height, scaleFactor: 2 });
  icon.setTemplateImage(true); // let macOS tint it for light and dark menu bars
  return icon;
}

// An unpackaged run (the dev server, `electron-vite preview`, `electron .` on a
// local build) keeps its own data, so it never upgrades the installed app's
// database or writes test runs into its history. Set before the lock and before
// ready, so Chromium's storage moves too. MOCHA_DEV_USER_DATA asks for a
// throwaway folder inside the system temporary folder instead; a bad value
// stops the run, and never falls back to Mocha Dev. A packaged build keeps the
// default folder.
let devDataRejected = false;
const devData = devUserDataFolder({
  // A packaged build never reads the variable (the helper checks again).
  value: app.isPackaged ? undefined : process.env['MOCHA_DEV_USER_DATA'],
  isPackaged: app.isPackaged,
  appData: app.getPath('appData'),
  tmpdir: tmpdir(),
  realpath: realpathSync,
  isDirectory: (path) => statSync(path).isDirectory(),
});
if (devData && 'error' in devData) {
  console.error(`[dev] MOCHA_DEV_USER_DATA ${devData.error}; not starting.`);
  devDataRejected = true;
  app.exit(1);
} else if (devData) {
  app.setPath('userData', devData.path);
}
// The app:// scheme must be declared before ready (a no-op for the pages in development).
registerAppScheme(protocol);

// Only one Mocha at a time: a second launch exits immediately.
if (devDataRejected) {
  // Already exiting; nothing else may start.
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.whenReady().then(async () => {
    // First, before any window loads: app://mocha/<page> is served from the built renderer.
    if (!devServerUrl) {
      serveAppScheme(protocol, {
        root: join(import.meta.dirname, '../renderer'),
        readFile,
        realpath,
      });
    }
    // Deny every permission request (camera, notifications, geolocation...).
    // Features that need one will allow it explicitly (least privilege).
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
      callback(false),
    );
    session.defaultSession.setPermissionCheckHandler(() => false);

    const trustedUrls = [pageUrl('index')];
    registerIpcHandlers(trustedUrls, console);

    const settingsPath = join(app.getPath('userData'), 'settings.json');
    // Before anything is created: a start with no settings and no database is a new install.
    const hadSettings = existsSync(settingsPath);
    const hadDatabase = existsSync(join(app.getPath('userData'), 'mocha.db'));
    const settings = createSettingsStore(
      settingsPath,
      {
        read: (path) => readFile(path, 'utf8'),
        write: (path, data) => writeFile(path, data, 'utf8'),
        rename,
      },
      console,
    );
    const saved = await settings.load();

    // Which look Mocha has: decided once, at the first start, and saved at
    // once so it never flips later. An existing install keeps Baby; a new one
    // gets Adult, which shows as Baby until its art ships.
    let lookName: LookName = saved.look ?? initialLook({ hadSettings, hadDatabase });
    if (saved.look === undefined) void settings.update({ look: lookName });
    let shown = shownLook(lookName);
    // The overlay window's side follows the look shown; it changes with a switch.
    let overlayPx = overlaySize(LOOK_SPRITE_SIZES[shown]);

    // Undefined if it cannot be opened: Mocha then runs without history.
    const database = openDatabase(join(app.getPath('userData'), 'mocha.db'), console);

    const window = createOverlayWindow(
      preloadPath,
      initialOverlayPosition(
        saved.overlayPosition,
        screen.getPrimaryDisplay().workArea,
        workAreas(),
        overlayPx,
      ),
      process.platform,
      overlayPx,
    );
    const windowPosition = () => {
      const [x = 0, y = 0] = window.getPosition();
      return { x, y };
    };

    /** Keeps Mocha fully visible and remembers where it is. */
    let remembered = saved.overlayPosition;
    const settle = (position: { x: number; y: number }) => {
      const placed = placeOnDisplays(position, overlayPx, workAreas());
      window.setPosition(placed.x, placed.y);
      // Display events can fire often; write only when the position changed.
      if (remembered?.x === placed.x && remembered.y === placed.y) return placed;
      remembered = placed;
      void settings.update({ overlayPosition: placed });
      return placed;
    };
    // "Home" is where the user last put Mocha: a drag drop or Reset Position,
    // never a spot Mocha flew to on its own.
    let perchHome = saved.perchHome;
    const setPerchHome = (position: { x: number; y: number }) => {
      perchHome = position;
      void settings.update({ perchHome: position });
    };
    // The flight controller is built further down, once what it asks about exists.
    // Off unless the user turns it on in Settings, which can happen at any time.
    let perchOn = saved.perch ?? false;
    let perch: PerchController | undefined;
    // Mocha's turn to look at the user; built further down with the perch.
    let stare: StareController | undefined;
    // Whether the skin shown can stare (the overlay says so at each load), and whether the
    // cursor is on Mocha's pixels (the window is interactive).
    let stareCapable = false;
    let mochaHovered = false;
    // Set where the pieces it needs exist; the overlay page loads after that.
    let requestCaw: () => void = () => {};

    const dragger = createWindowDragger({
      getCursor: () => screen.getCursorScreenPoint(),
      getPosition: windowPosition,
      setPosition: ({ x, y }) => window.setPosition(x, y),
      every,
      onDrop: (position) => setPerchHome(settle(position)),
    });
    // The Tower and the needs are set up further down; the overlay's page
    // loads after all of this, so its requests can only arrive later.
    registerOverlayHandlers(
      {
        webContents: window.webContents,
        // During a flight the window ignores the mouse, so nothing can grab Mocha mid-air.
        // Hover ends a stare first, so the pet hop that follows plays on its own.
        setIgnoreMouseEvents: endStareOnHover(
          () => stare,
          (ignore, options) => {
            if (perch?.flying) return;
            mochaHovered = !ignore;
            window.setIgnoreMouseEvents(ignore, options);
          },
        ),
      },
      endStareOnGrab(
        dragWhenGrounded(dragger, () => perch?.flying === true),
        () => stare,
      ),
      {
        ready: () => syncOverlay(),
        openTower: () => openTower(),
        petted: disturbStareOnPet(
          () => stare,
          () => needs.dispatch({ type: 'pet', now: Date.now() }),
        ),
        caw: () => requestCaw(),
        stareCapable: (capable) => {
          stareCapable = capable;
        },
      },
      trustedUrls,
      console,
    );
    // If the renderer dies mid-drag, its "end" never arrives: stop following.
    window.webContents.on('render-process-gone', () => dragger.end());

    // A monitor was unplugged or rearranged: bring Mocha back on screen.
    const onDisplaysChanged = () => {
      // A flight in the air lands where it is (and settles) before anything else.
      if (perch?.flying) perch.interrupt();
      else settle(windowPosition());
    };
    screen.on('display-removed', onDisplaysChanged);
    screen.on('display-metrics-changed', onDisplaysChanged);

    const startTracking = () =>
      startCursorTracker({
        getCursor: () => screen.getCursorScreenPoint(),
        getOrigin: () => window.getContentBounds(),
        send: (point) => window.webContents.send(IpcChannel.OverlayCursor, point),
        every,
      });
    let stopCursorTracking: (() => void) | undefined = startTracking();

    // Pausing stops everything Mocha does: animation (in the overlay) and
    // cursor polling (here). Every dependent part subscribes to the change.
    // Work and breaks: the system idle time drives the break rules. Only
    // the duration since the last input is read, never what the input was.
    // The user's durations and quiet hours, changed in the settings window.
    let preferences = saved.preferences ?? DEFAULT_PREFERENCES;
    // In development, MOCHA_DEV_WORK_MS shortens the work stretch so the
    // reminder can be tried without waiting. Packaged builds ignore it.
    const devWorkMs = devServerUrl ? Number(process.env['MOCHA_DEV_WORK_MS']) : Number.NaN;
    const breakConfigFor = (current: Preferences) => {
      const config = toBreakConfig(current);
      return devWorkMs > 0 && Number.isFinite(devWorkMs)
        ? { ...config, workMs: devWorkMs }
        : config;
    };
    const breaks = createBreakController(breakConfigFor(preferences), Date.now());
    // Focus sessions ("Focus with Mocha") go through the break rules
    // (ADR-0009). In development, MOCHA_DEV_FOCUS_MS shortens every session.
    const devFocusMs = devServerUrl ? Number(process.env['MOCHA_DEV_FOCUS_MS']) : Number.NaN;
    // MOCHA_DEV_STARE_MS shortens the idle stare and the pause between stares, so each
    // trigger can be seen. Only in development; packaged builds ignore it.
    const devStareMs = devServerUrl ? Number(process.env['MOCHA_DEV_STARE_MS']) : Number.NaN;
    const startFocus = (minutes: FocusMinutes) =>
      breaks.dispatch({
        type: 'startFocus',
        now: Date.now(),
        durationMs: devFocusMs > 0 && Number.isFinite(devFocusMs) ? devFocusMs : minutes * 60_000,
      });
    const endFocus = () => breaks.dispatch({ type: 'endFocus', now: Date.now() });
    const endBreak = () => breaks.dispatch({ type: 'endBreak', now: Date.now() });

    // History: work and break sessions, stored as kinds and timestamps only.
    // The heartbeat lets the next start close a session a crash left open.
    const sessions = database ? createSessionRepository(database) : undefined;
    const recorder = sessions ? createSessionRecorder(sessions, console) : undefined;
    const todayStats = sessions ? createTodayStats(sessions, console) : () => undefined;
    recorder?.begin(breaks.state, Date.now());
    breaks.onChange((next, previous) => recorder?.record(previous, next, Date.now()));

    // Mocha's needs (ADR-0008): restored with the closed time counted as
    // rest, moved on by break changes and every activity sample, and saved
    // with the session heartbeat and on quit.
    const needs = createNeedsKeeper(
      database ? createNeedsRepository(database) : undefined,
      Date.now(),
      console,
    );
    breaks.onChange((next, previous) => {
      for (const event of needsEventsForBreakChange(previous, next, Date.now())) {
        needs.dispatch(event);
      }
    });

    const stopHeartbeat = every(SESSION_HEARTBEAT_MS, () => {
      recorder?.heartbeat(Date.now());
      needs.save();
    });
    app.on('will-quit', () => {
      stopHeartbeat();
      recorder?.finish(Date.now());
      needs.dispatch({ type: 'elapse', now: Date.now(), activity: needsActivity(breaks.state) });
      needs.save();
      database?.close();
    });

    // Mocha naps on the desktop through every break: one the user took,
    // "Rest together", or stepping away, which the break rules count too.
    const restingReporter = createChangeReporter<boolean>((resting) =>
      window.webContents.send(IpcChannel.OverlayResting, resting),
    );
    breaks.onChange((next) => restingReporter.report(next.phase === 'onBreak'));
    // During a focus session Mocha reads on the desktop.
    const focusingReporter = createChangeReporter<boolean>((focusing) =>
      window.webContents.send(IpcChannel.OverlayFocusing, focusing),
    );
    breaks.onChange((next) => focusingReporter.report(next.phase === 'focusing'));
    // Low energy shows on the desktop as Mocha's tired pose.
    const tiredReporter = createChangeReporter<boolean>((tired) =>
      window.webContents.send(IpcChannel.OverlayTired, tired),
    );
    needs.onChange((state) => tiredReporter.report(isTired(state)));
    // What the user does in the browser, if they let Mocha know (ADR-0012):
    // the latest context, in memory, gone after three quiet minutes, and the
    // last half hour while the chat may see it (ADR-0013).
    const awareness = createBrowsingAwareness({
      staleMs: 3 * 60_000,
      now: Date.now,
      schedule: (ms, run) => {
        const timer = setTimeout(run, ms);
        return () => clearTimeout(timer);
      },
    });
    // The reader layer (ADR-0014): a page's text into a gist, in memory. The
    // model is looked up when a page is read, once the AI settings are known.
    const reader = createPageReader({
      provider: () => readerFor(ai, { fetch: aiFetch, claudeKey: () => keys.open(ai.claudeKey) }),
    });
    let reading: { context: BrowsingContext; gist: Promise<PageGist | undefined> } | undefined;
    // What Mocha said lately, for its next written comment and for the chat; memory only
    // (the chat saves a line the user answers).
    const saidLately = createSaidLately(Date.now);
    // Set once the comment bubble's answering is wired, below.
    let refreshComment = () => {};
    /** Forgets the page, the half hour, every gist and what Mocha said: pause, sleep, lock. */
    const forgetBrowsing = () => {
      saidLately.clear();
      awareness.forget();
      reader.forget();
      reading = undefined;
    };
    const browsingReporter = createChangeReporter<BrowsingPose | null>((pose) =>
      window.webContents.send(IpcChannel.OverlayBrowsing, pose),
    );
    awareness.onChange((context) => browsingReporter.report(browsingPose(context)));
    /**
     * The overlay page said it listens: send it everything it shows, since
     * a page that loaded or reloaded knows nothing. Waiting for the page to
     * ask, rather than for Electron's load event, means no message can
     * arrive before the page listens.
     */
    function syncOverlay() {
      restingReporter.reset();
      restingReporter.report(breaks.state.phase === 'onBreak');
      focusingReporter.reset();
      focusingReporter.report(breaks.state.phase === 'focusing');
      ritualReporter.reset();
      ritualReporter.report(ritualTracker.poseAt(Date.now())?.pose ?? null);
      tiredReporter.reset();
      tiredReporter.report(isTired(needs.state));
      browsingReporter.reset();
      browsingReporter.report(browsingPose(awareness.current));
      sendLook();
      sendSounds();
      window.webContents.send(IpcChannel.OverlayPaused, pause.paused);
    }
    // How long the user has not touched the computer, as of the last sample.
    let lastIdleMs = 0;
    // When the user last pressed a key, worked out from the idle time (the stare keeps off it).
    const keyClock = createKeyClock({ now: Date.now });
    const activity = createActivityTracker(
      {
        now: () => Date.now(),
        systemIdleMs: () => powerMonitor.getSystemIdleTime() * 1_000,
        every,
      },
      (sample) => {
        lastIdleMs = sample.idleMs;
        keyClock.sample(sample.idleMs, screen.getCursorScreenPoint());
        breaks.dispatch({
          type: 'tick',
          now: sample.now,
          idleMs: sample.idleMs,
          quiet: isQuietTime(preferences.quietHours, minuteOfDay(sample.now)),
        });
        // After the break rules, so a gap that became a break counts as rest.
        // Date.now() like the break-change listener: the needs clock must not
        // step back between the two.
        needs.dispatch({ type: 'elapse', now: Date.now(), activity: needsActivity(breaks.state) });
      },
    );
    activity.start();

    // The break reminder: a bubble next to Mocha while a break is due. It
    // closes on its own when the state leaves "due" (a choice, walking away
    // or a pause), so the break rules stay the single source of truth.
    let reminder: BrowserWindow | undefined;
    let reminderShow: ReminderShow | undefined;
    const placeReminder = () => {
      const bounds = window.getBounds();
      return reminderPosition(
        bounds,
        { width: REMINDER_WIDTH, height: REMINDER_HEIGHT },
        screen.getDisplayMatching(bounds).workArea,
      );
    };
    const openReminder = (state: DueState) => {
      stare?.end(); // a bubble comes first
      const placed = placeReminder();
      reminderShow = { ...reminderInfo(state, breaks.config), side: placed.side };
      const opened = createBubbleWindow(
        pagePreload('reminder'),
        placed,
        { width: REMINDER_WIDTH, height: REMINDER_HEIGHT, title: 'Mocha: break reminder' },
        process.platform,
      );
      reminder = opened;
      // The page shows nothing until this arrives, so it never flashes empty.
      opened.webContents.once('did-finish-load', () =>
        opened.webContents.send(IpcChannel.ReminderShow, reminderShow),
      );
      opened.on('closed', () => {
        if (reminder === opened) reminder = undefined;
      });
      loadPage(opened, 'reminder');
    };
    const closeReminder = () => {
      reminder?.close();
      reminder = undefined;
    };
    /** Mocha moved: the bubble follows, switching sides if it must. */
    const followMocha = () => {
      if (!reminder || !reminderShow) return;
      const placed = placeReminder();
      reminder.setPosition(placed.x, placed.y);
      if (placed.side === reminderShow.side) return;
      reminderShow = { ...reminderShow, side: placed.side };
      reminder.webContents.send(IpcChannel.ReminderShow, reminderShow);
    };
    window.on('move', followMocha);
    window.on('move', () => followRitual());
    breaks.onChange((next, previous) => {
      const transition = reminderTransition(next, previous);
      if (transition === 'open' && next.phase === 'due') {
        openReminder(next);
        playSound('reminder');
      }
      if (transition === 'close') closeReminder();
    });
    registerReminderHandlers(
      () => reminder?.webContents,
      (choice) => breaks.dispatch({ type: choice, now: Date.now() }),
      [pageUrl('reminder')],
      console,
    );

    // The ritual: a bubble that opens when a planned break starts and
    // guides a short ritual while Mocha acts along on the desktop. It closes
    // with the break, or when the user chooses to just rest.
    let ritual: BrowserWindow | undefined;
    let ritualShow: RitualShow = { side: 'left' };
    const ritualTracker = createRitualTracker();
    // The bubble also closes with the overlay, when Mocha's window is gone.
    const ritualReporter = createChangeReporter<RitualPose | null>((pose) => {
      if (!window.isDestroyed()) window.webContents.send(IpcChannel.OverlayRitual, pose);
    });
    // Mocha changes pose with each step of the ritual, in step with the bubble.
    const ritualPoses = followRitualPoses(ritualTracker, { now: Date.now, after }, (pose) =>
      ritualReporter.report(pose),
    );
    const placeRitual = () => {
      const bounds = window.getBounds();
      return reminderPosition(
        bounds,
        { width: RITUAL_WIDTH, height: RITUAL_HEIGHT },
        screen.getDisplayMatching(bounds).workArea,
      );
    };
    const openRitual = () => {
      const placed = placeRitual();
      ritualShow = { side: placed.side };
      const opened = createBubbleWindow(
        pagePreload('ritual'),
        placed,
        { width: RITUAL_WIDTH, height: RITUAL_HEIGHT, title: 'Mocha: break ritual' },
        process.platform,
      );
      ritual = opened;
      opened.on('closed', () => {
        if (ritual !== opened) return;
        ritual = undefined;
        ritualTracker.stop();
        ritualPoses.update();
      });
      loadPage(opened, 'ritual');
    };
    function closeRitual() {
      ritual?.close();
      ritual = undefined;
      ritualTracker.stop();
      ritualPoses.update();
    }
    function followRitual() {
      if (!ritual) return;
      const placed = placeRitual();
      ritual.setPosition(placed.x, placed.y);
      if (placed.side === ritualShow.side) return;
      ritualShow = { side: placed.side };
      ritual.webContents.send(IpcChannel.RitualShow, ritualShow);
    }
    breaks.onChange((next, previous) => {
      const transition = ritualTransition(next, previous);
      if (transition === 'open') {
        ritualTracker.newBreak();
        openRitual();
      }
      if (transition === 'close') closeRitual();
    });
    registerRitualHandlers(
      () => ritual?.webContents,
      {
        ready: () => ritual?.webContents.send(IpcChannel.RitualShow, ritualShow),
        start: (id) => {
          ritualTracker.start(id, Date.now());
          ritualPoses.update();
        },
        finish: () => {
          // Main decides whether it counts: once per break, and only if the
          // ritual really took its time.
          if (ritualTracker.finish(Date.now())) needs.dispatch({ type: 'ritualCompleted' });
          playSound('ritualDone');
          ritualPoses.update();
        },
        close: () => closeRitual(),
      },
      [pageUrl('ritual')],
      console,
    );

    // What Mocha finds (ADR-0010): the meter moves when a break ends, with
    // the ritual done in it, and a find makes Mocha sparkle as it wakes.
    const finds = createFindsKeeper(
      database ? createFindsRepository(database) : undefined,
      Date.now(),
      console,
    );
    breaks.onChange((next, previous) => {
      const event = findsEventForBreakChange(previous, next, Date.now(), ritualTracker.rewarded);
      if (event) finds.dispatch(event);
    });
    finds.onChange((_state, found) => {
      if (found.length > 0 && !window.isDestroyed()) {
        window.webContents.send(IpcChannel.OverlayFound);
      }
    });

    // What Mocha wears: only found accessories, each in its slot, saved in
    // the settings for each look. A file edited by hand loses what Mocha may
    // not wear.
    let accessories = saved.accessories ?? {};
    let worn = validLook(accessories[shown] ?? BARE_LOOK, finds.state);
    function sendLook() {
      if (!window.isDestroyed()) window.webContents.send(IpcChannel.OverlayLook, worn);
    }
    // What stands in Mocha's room, checked and saved the same way.
    let room = validRoom(saved.room ?? EMPTY_ROOM, finds.state);

    // Sounds: off unless the user turns them on in Settings. The overlay
    // plays them; main says when.
    let soundsOn = saved.sounds ?? false;
    function sendSounds() {
      if (!window.isDestroyed()) window.webContents.send(IpcChannel.OverlaySounds, soundsOn);
    }
    function playSound(kind: SoundKind) {
      if (soundsOn && !window.isDestroyed()) window.webContents.send(IpcChannel.OverlaySound, kind);
    }

    // The browser companion (ADR-0011, ADR-0012). The local API listens
    // only while the user allows the extension and it is paired; what
    // Mocha knows lives in memory and is forgotten on pause, sleep or lock.
    let browser: NonNullable<Settings['browser']> = saved.browser ?? {
      allowed: false,
      capabilities: NO_BROWSER_CAPABILITIES,
    };
    const apiLimiter = createRateLimiter(120, 60_000, Date.now);
    let apiServer: ApiServer | undefined;
    async function syncApi() {
      if (!(browser.allowed && browser.token)) {
        await apiServer?.close();
        apiServer = undefined;
        forgetBrowsing();
        return;
      }
      if (apiServer) return;
      apiServer = await startApiServer({
        port: browser.port ?? DEFAULT_API_PORT,
        logger: console,
        // Read per request, so a new pairing code applies at once.
        handle: (request) =>
          handleApiRequest(request, {
            token: browser.token ?? '',
            origin: EXTENSION_ORIGIN,
            allowRequest: () => apiLimiter.allow(),
            capabilities: () => browser.capabilities,
            report: (context) => awareness.report(context),
            read: (text) => readPage(text),
          }),
      });
      if (apiServer.port !== browser.port) {
        browser = { ...browser, port: apiServer.port };
        void settings.update({ browser });
      }
    }
    const startApi = () =>
      syncApi().catch((error: unknown) => console.warn('[api] could not start', error));
    void startApi();
    app.on('will-quit', () => void apiServer?.close());
    function setBrowser(next: typeof browser) {
      browser = next;
      void settings.update({ browser });
    }
    // What the Browser section of Settings may do; main keeps the rules.
    const browserAccess = {
      get: () => browserView(browser, apiServer?.port),
      allow: async (allowed: boolean) => {
        setBrowser({ ...browser, allowed, token: browser.token ?? newPairingToken() });
        await startApi();
        return browserAccess.get();
      },
      // The handler reads the token on every request: the old one fails at once.
      newPairingCode: () => {
        setBrowser({ ...browser, token: newPairingToken() });
        return browserAccess.get();
      },
      copyPairingCode: () => {
        const code = browserAccess.get().pairingCode;
        if (code === null) return false;
        clipboard.writeText(code);
        return true;
      },
      setCapability: (name: BrowserCapability, enabled: boolean) => {
        chatMoment.capabilityChanged(enabled);
        setBrowser({ ...browser, capabilities: { ...browser.capabilities, [name]: enabled } });
        return browserAccess.get();
      },
    };

    // Settings: one window at a time, opened from the tray. Saved values
    // apply at once: the break rules take the new durations on the next tick.
    const settingsWindow = singleWindow(() => {
      const opened = createSettingsWindow(pagePreload('settings'));
      loadPage(opened, 'settings');
      return opened;
    });
    const openSettings = () => {
      // Mocha has no Dock icon, so it is not the active app: bring it forward.
      app.focus({ steal: true });
      settingsWindow.open();
    };
    registerSettingsHandlers(
      () => settingsWindow.current?.webContents,
      {
        preferences: {
          load: () => preferences,
          save: (next) => {
            preferences = next;
            breaks.setConfig(breakConfigFor(next));
            void settings.update({ preferences: next });
          },
        },
        // Only the installed app becomes a login item (see loginItemView).
        loginItem: {
          get: () => loginItemView(app.isPackaged, app.getLoginItemSettings()),
          set: (open) => {
            if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: open });
            return loginItemView(app.isPackaged, app.getLoginItemSettings());
          },
        },
        browser: browserAccess,
        appearance: {
          get: () => ({ look: shown, available: AVAILABLE_LOOKS, busy: false }),
          set: (next) => {
            const choice = chooseLook({
              shown,
              next,
              available: AVAILABLE_LOOKS,
              flying: perch?.flying === true,
            });
            if (choice.kind === 'change') {
              const from = overlayPx;
              lookName = next;
              shown = next;
              void settings.update({ look: lookName });
              overlayPx = overlaySize(LOOK_SPRITE_SIZES[shown]);
              // The feet stay where they are; the window grows or shrinks around them.
              const placed = resizedPosition(windowPosition(), from, overlayPx, workAreas());
              window.setBounds({ ...placed, width: overlayPx, height: overlayPx });
              settle(placed);
              // Each look has its own hat and scarf. The pages load again with the new look
              // and ask for the state (ready), which sends what is worn.
              worn = validLook(accessories[shown] ?? BARE_LOOK, finds.state);
              stare?.end();
              stareCapable = false; // until the page for the new look says what it can do
              loadOverlay(window, shown);
              if (towerWindow.current) loadPage(towerWindow.current, 'tower', shown);
            }
            return { look: shown, available: AVAILABLE_LOOKS, busy: choice.kind === 'busy' };
          },
        },
        perch: {
          get: () => perchOn,
          set: (enabled) => {
            if (enabled === perchOn) return perchOn;
            perchOn = enabled;
            void settings.update({ perch: enabled });
            // Off lands a flight at once (and schedules nothing more); on
            // starts the wait. No restart needed.
            if (perch) applyPerchChoice(perch, enabled);
            return perchOn;
          },
        },
        sounds: {
          get: () => soundsOn,
          set: (enabled) => {
            soundsOn = enabled;
            void settings.update({ sounds: enabled });
            sendSounds();
            playSound('pet'); // a sample, so turning sounds on is heard at once
            return soundsOn;
          },
        },
      },
      [pageUrl('settings')],
      console,
    );

    // AI (ADR-0013): off until the user picks where it runs. Main talks to
    // Ollama on 127.0.0.1 or to Anthropic with the user's own key, which is
    // kept only encrypted by the keychain and never sent to a window.
    let ai: AiSettings = saved.ai ?? DEFAULT_AI;
    const keys = createKeyStore(safeStorage);
    const aiFetch = (url: string, init: RequestInit) => net.fetch(url, init);
    const chatMoment = createChatMoment({
      ai: () => ai,
      said: saidLately,
      phase: () => breaks.state.phase,
      tired: () => isTired(needs.state),
    });
    // Main keeps the last half hour only while the chat may see it.
    awareness.keepRecent(chatSeesBrowsing(ai));
    const readsPages = () =>
      ai.provider !== 'off' && (ai.features.comments || chatSeesBrowsing(ai));
    function readPage(text: string) {
      const context = awareness.current;
      if (!context || !readsPages()) return;
      const gist = reader.read(text, { site: context.site, title: context.title });
      reading = { context, gist };
      void gist.then((about) => {
        if (about) awareness.describe(context, about);
      });
    }
    /** A comment waits this long at most for the reader's gist. */
    const ABOUT_WAIT_MS = 20_000;
    /** What the page in front is about, waiting a little for the reader. */
    async function aboutPage(): Promise<PageGist | undefined> {
      const pending = reading;
      const current = awareness.current;
      if (awareness.about || !pending || !current || !samePage(pending.context, current)) {
        return awareness.about;
      }
      const wait = new Promise<void>((resolve) => setTimeout(resolve, ABOUT_WAIT_MS));
      await Promise.race([pending.gist, wait]);
      return awareness.about;
    }
    const setAi = (next: AiSettings) => {
      chatMoment.aiChanged(ai, next);
      ai = next;
      awareness.keepRecent(chatSeesBrowsing(ai));
      void settings.update({ ai });
    };
    const aiAccess = createAiAccess({
      ai: () => ai,
      setAi,
      keys,
      localModels: () => ollamaModels(aiFetch),
      tryIt: () =>
        tryAi(providerFor(ai, { fetch: aiFetch, claudeKey: () => keys.open(ai.claudeKey) })),
      forgetEverything: () => {
        chatService?.stop();
        saidLately.drop();
        memory?.forgetEverything();
      },
    });
    // Mocha's memory and chat (ADR-0013), when the database opened.
    const memory = database ? createMemoryRepository(database) : undefined;
    const chatOn = () => ai.provider !== 'off' && ai.features.chat;
    const chatWeek = sessions ? createChatWeek(() => ai, sessions, console) : () => undefined;
    const profile = database ? createProfileRepository(database) : undefined;
    const chatService =
      memory && profile
        ? createChatService({
            memory,
            profile,
            enabled: chatOn,
            provider: () =>
              providerFor(ai, { fetch: aiFetch, claudeKey: () => keys.open(ai.claudeKey) }),
            context: () => {
              const today = todayStats(Date.now());
              const week = chatWeek(Date.now());
              return {
                ...(today && { today: dayNumbers('today', today) }),
                ...(week && { week }),
                ...(chatSeesBrowsing(ai) && {
                  browsing: recentPages(awareness.recent(), browser.capabilities, Date.now()),
                }),
                moment: chatMoment.moment(),
                feelings: {
                  mood: Math.round(needs.state.mood),
                  energy: Math.round(needs.state.energy),
                },
              };
            },
            now: Date.now,
            remark: saidLately,
            onAnswering: () => refreshComment(),
          })
        : undefined;
    // Ended chats are summed up in the background, one round at a time.
    let tidying = false;
    const tidy = () => {
      if (!chatService || tidying) return;
      tidying = true;
      chatService
        .tidy()
        .catch((error: unknown) => console.warn('[chat] could not tidy up', error))
        .finally(() => {
          tidying = false;
        });
    };
    const stopTidying = every(5 * 60_000, tidy);
    app.on('will-quit', stopTidying);
    // The weekly insight (ADR-0013): the past week's numbers per day only.
    const insightsOn = () => ai.provider !== 'off' && ai.features.insights;
    const insights =
      memory && sessions
        ? createInsightService({
            memory,
            sessions,
            enabled: insightsOn,
            provider: () =>
              providerFor(ai, { fetch: aiFetch, claudeKey: () => keys.open(ai.claudeKey) }),
            now: Date.now,
            logger: console,
          })
        : undefined;
    // The week of the latest insight the user has heard of: from Mocha's
    // bubble, or by opening it in the Tower.
    let insightNewsWeek = saved.insightNewsWeek;
    const heardInsight = () => {
      const week = memory?.insight()?.weekStart;
      if (week === undefined || week === insightNewsWeek) return;
      insightNewsWeek = week;
      void settings.update({ insightNewsWeek });
    };
    registerAiHandlers(
      () => settingsWindow.current?.webContents,
      aiAccess,
      [pageUrl('settings')],
      console,
    );

    // Mocha's Tower: opened from the tray or by double-clicking Mocha. It
    // gets the needs when its page says it listens and then only when what
    // it shows changes, not on every tick.
    let shownView = '';
    const sendTowerView = (force: boolean) => {
      const target = towerWindow.current;
      if (!target) return;
      const view = towerView(
        {
          needs: needs.state,
          breaks: breaks.state,
          finds: finds.state,
          look: worn,
          room,
          canAnswer: chatMoment.canAnswer(),
        },
        Date.now(),
      );
      const key = JSON.stringify(view);
      if (!force && key === shownView) return;
      shownView = key;
      target.webContents.send(IpcChannel.TowerNeeds, view);
    };
    const towerWindow = singleWindow(() => {
      const opened = createTowerWindow(pagePreload('tower'));
      loadPage(opened, 'tower', shown);
      return opened;
    });
    const chatOpener = createChatOpener(
      () => towerWindow.current?.webContents,
      (tower) => tower.send(IpcChannel.TowerOpenChat),
    );
    function openTower() {
      app.focus({ steal: true });
      towerWindow.open();
    }
    needs.onChange(() => sendTowerView(false));
    saidLately.onChange(() => {
      sendTowerView(false);
      refreshComment();
    });
    saidLately.onForgot(() =>
      towerWindow.current?.webContents.send(IpcChannel.TowerRemarkForgotten),
    );
    // A remark grows too old to answer with nothing else changing.
    app.on(
      'will-quit',
      every(60_000, () => {
        saidLately.expire();
        sendTowerView(false);
      }),
    );
    breaks.onChange(() => sendTowerView(false)); // a break starts or ends
    finds.onChange(() => sendTowerView(false));
    registerTowerHandlers(
      () => towerWindow.current?.webContents,
      {
        ready: () => {
          sendTowerView(true);
          chatOpener.ready();
        },
        act: (action) => {
          const now = Date.now();
          // Resting goes through the break rules like any break; the needs
          // follow from the break change.
          if (action === 'rest') breaks.dispatch({ type: 'startBreak', now });
          else if (action === 'endBreak') endBreak();
          else needs.dispatch({ type: action, now });
        },
        focus: (minutes) => (minutes === null ? endFocus() : startFocus(minutes)),
        // Main decides: only found accessories, in their own slot.
        wear: ({ slot, id }) => {
          const next = wear(worn, finds.state, slot, id);
          if (next === worn) return;
          worn = next;
          accessories = { ...accessories, [shown]: worn };
          void settings.update({ accessories });
          sendLook();
          sendTowerView(false);
        },
        place: ({ slot, id }) => {
          const next = place(room, finds.state, slot, id);
          if (next === room) return;
          room = next;
          void settings.update({ room });
          sendTowerView(false);
        },
      },
      [pageUrl('tower')],
      console,
    );
    // The Tower's chat: what Mocha learned since the chat was last opened is
    // shown there (ADR-0013).
    let memoriesSeenAt = saved.memoriesSeenAt ?? Date.now();
    const memoryViews = () =>
      memory?.memories().map(({ id, text, pinned }) => ({ id, text, pinned })) ?? [];
    const chatAccess: ChatAccess = {
      view() {
        const learned =
          memory
            ?.memories()
            .filter(({ createdAt }) => createdAt > memoriesSeenAt)
            .map(({ text }) => text) ?? [];
        memoriesSeenAt = Date.now();
        void settings.update({ memoriesSeenAt });
        return {
          available: chatService !== undefined && chatOn(),
          entries: chatService?.history().map(toChatEntry) ?? [],
          learned,
        };
      },
      chooseRemark() {
        chatMoment.chooseRemark();
      },
      send: (message, onText) =>
        chatService
          ? chatService.send(message, onText)
          : Promise.resolve({ ok: false, problem: 'off' }),
      stop: () => chatService?.stop() ?? false,
      newChat() {
        chatService?.newChat();
        return chatAccess.view();
      },
      past: () => chatService?.pastChats().map(toPastChat) ?? [],
      remove: (id) => chatService?.deleteChat(id) ?? 'missing',
      memories: memoryViews,
      edit(id, text) {
        const clean = cleanMemory(text);
        return clean !== undefined && (memory?.editMemory(id, clean) ?? false);
      },
      pin(id, pinned) {
        memory?.pinMemory(id, pinned);
        return memoryViews();
      },
      forget(id) {
        memory?.forgetMemory(id);
        return memoryViews();
      },
      forgetEverything() {
        chatService?.stop();
        saidLately.drop();
        memory?.forgetEverything();
      },
      insight() {
        heardInsight();
        return insights?.view() ?? { available: false };
      },
      async writeInsight() {
        if (!insights) return { ok: false, problem: 'off' };
        const reply = await insights.write();
        heardInsight();
        return reply;
      },
    };
    registerChatHandlers(
      () => towerWindow.current?.webContents,
      chatAccess,
      [pageUrl('tower')],
      console,
    );
    registerProfileHandlers(
      () => towerWindow.current?.webContents,
      createProfileAccess({ profile, building: chatOn, now: Date.now }),
      [pageUrl('tower')],
      console,
    );

    const pause = createPauseController();
    const stopForgetting = forgetWhenAway({
      power: powerMonitor,
      pause,
      markAway: () => {
        lastIdleMs = Number.POSITIVE_INFINITY; // away until the next sample says otherwise
        activity.markAway();
      },
      forget: forgetBrowsing,
    });
    pause.onChange((paused) => {
      window.webContents.send(IpcChannel.OverlayPaused, paused);
      breaks.dispatch({ type: paused ? 'pause' : 'resume', now: Date.now() });
      if (paused) {
        stopCursorTracking?.();
        stopCursorTracking = undefined;
        activity.stop();
      } else {
        stopCursorTracking ??= startTracking();
        activity.start();
      }
    });

    // Mocha talks about what the user does in the browser, if they let it
    // (#176): the rules are in core; main only tells them when to keep quiet
    // and shows what Mocha says in a bubble that fades on its own.
    let talk = FRESH_TALK;
    let hushedUntil = saved.hushedUntil;
    let comment: BrowserWindow | undefined;
    let commentShow: CommentShow | undefined;
    let commentTimer: ReturnType<typeof setTimeout> | undefined;
    // A click on a comment whose line may be answered opens the chat (#376).
    const commentAnswer = createCommentAnswer({
      eligible: (line) =>
        chatService !== undefined && !chatService.answering() && chatMoment.canAnswer(line),
      choose: (line) => chatMoment.chooseRemark(line),
      close: () => closeComment(),
      openChat() {
        openTower();
        chatOpener.open();
      },
    });
    refreshComment = () => commentAnswer.refresh();
    registerCommentHandlers(
      () => comment?.webContents,
      {
        pointer: (over) => commentAnswer.pointer(over),
        answer: () => commentAnswer.click(),
      },
      [pageUrl('comment')],
      console,
    );
    const placeComment = () => {
      const bounds = window.getBounds();
      return reminderPosition(
        bounds,
        { width: COMMENT_WIDTH, height: COMMENT_HEIGHT },
        screen.getDisplayMatching(bounds).workArea,
      );
    };
    function closeComment() {
      clearTimeout(commentTimer);
      comment?.close();
      comment = undefined;
    }
    const openComment = (saying: Saying, line?: SaidLine) => {
      perch?.interrupt(); // land first, so the bubble opens beside where Mocha stays
      stare?.end();
      const placed = placeComment();
      commentShow = { text: saying.text, side: placed.side, clickable: false };
      const opened = createBubbleWindow(
        pagePreload('comment'),
        placed,
        { width: COMMENT_WIDTH, height: COMMENT_HEIGHT, title: 'Mocha: comment' },
        process.platform,
      );
      comment = opened;
      // Clicks go through to whatever is under it, unless its line may be answered.
      const answerable = {
        setIgnoreMouseEvents: (ignore: boolean, options?: { forward: boolean }) =>
          opened.setIgnoreMouseEvents(ignore, options),
        show: (clickable: boolean) =>
          opened.webContents.send(IpcChannel.CommentShow, { ...commentShow, clickable }),
      };
      commentAnswer.opened(answerable, line);
      opened.webContents.once('did-finish-load', () => commentAnswer.show());
      opened.on('closed', () => {
        commentAnswer.closed(answerable);
        if (comment === opened) comment = undefined;
      });
      loadPage(opened, 'comment');
      commentTimer = setTimeout(() => {
        closeComment();
        // The user may have gone to another site while it showed.
        considerTalking(awareness.current);
      }, COMMENT_SHOW_MS);
      playSound('comment');
    };
    window.on('move', () => {
      if (!comment || !commentShow) return;
      const placed = placeComment();
      comment.setPosition(placed.x, placed.y);
      if (placed.side === commentShow.side) return;
      commentShow = { ...commentShow, side: placed.side };
      commentAnswer.show();
    });
    const placeOf = (context: BrowsingContext | undefined) => context?.site ?? context?.kind;
    let talkRetry: ReturnType<typeof setTimeout> | undefined;
    // Whenever the latest context changes, which the extension reports at
    // least once a minute while the user browses, and when a comment that
    // waits only for time is due.
    function considerTalking(context: BrowsingContext | undefined) {
      clearTimeout(talkRetry);
      const now = Date.now();
      const minute = minuteOfDay(now);
      const next = nextTalk(talk, {
        now,
        minute,
        day: localDay(now).start,
        context,
        may: { talk: browser.capabilities.talk, nudge: browser.capabilities.nudge },
        quiet: keepQuiet({
          now,
          paused: pause.paused,
          phase: breaks.state.phase,
          ritual: ritual !== undefined,
          bubble: comment !== undefined || reminder !== undefined,
          quietHours: isQuietTime(preferences.quietHours, minute),
          hushedUntil,
        }),
        random: Math.random,
      });
      talk = next.state;
      if (next.retryAt !== undefined) {
        talkRetry = setTimeout(() => considerTalking(awareness.current), next.retryAt - now);
      }
      const saying = next.say;
      if (!saying) return;
      // With "Let AI write Mocha's comments", the model writes the line from
      // the allowed details; the fixed line stays as the fallback.
      if (saying.kind !== 'comment' || !context || ai.provider === 'off' || !ai.features.comments) {
        openComment(saying, saidLately.add(saying.text));
        return;
      }
      const provider = providerFor(ai, {
        fetch: aiFetch,
        claudeKey: () => keys.open(ai.claudeKey),
      });
      const remember = saidLately.later();
      void aboutPage()
        .then((about) =>
          writeComment(provider, context, saying.text, {
            ...(about && { about }),
            minute,
            tired: isTired(needs.state),
            recent: saidLately.list(),
          }),
        )
        .then((text) => {
          // A break, a pause or another bubble may have come while it wrote,
          // or the user may have left the site.
          if (comment || reminder || ritual || pause.paused || breaks.state.phase !== 'working')
            return;
          if (placeOf(awareness.current) !== placeOf(context)) return;
          openComment({ ...saying, text }, remember(text));
        });
    }
    awareness.onChange(considerTalking);
    // A break, a focus session, a ritual or a pause comes first: the
    // comment makes way at once.
    breaks.onChange((next) => {
      if (next.phase !== 'working') closeComment();
    });
    pause.onChange((paused) => {
      if (paused) {
        closeComment();
      }
    });

    // Now and then Mocha flies to a new perch (off unless the settings say so).
    // In development, MOCHA_PERCH_DELAY_MS sets the wait between flights;
    // packaged builds ignore it.
    const devPerchMs = app.isPackaged ? Number.NaN : Number(process.env['MOCHA_PERCH_DELAY_MS']);
    const reducedMotion = () => systemPreferences.getAnimationSettings().prefersReducedMotion;
    // One answer to "keep still?" for the flight and the stare, so they cannot drift apart.
    const petQuiet = createPetQuiet({
      keptQuiet: () => {
        const now = Date.now();
        return keepQuiet({
          now,
          paused: pause.paused,
          phase: breaks.state.phase,
          ritual: ritual !== undefined,
          bubble: comment !== undefined || reminder !== undefined,
          quietHours: isQuietTime(preferences.quietHours, minuteOfDay(now)),
          hushedUntil,
        });
      },
      dragging: () => dragger.dragging,
      away: () => userAway(lastIdleMs),
    });
    perch = createPerchController({
      enabled: () => perchOn,
      quiet: flightQuiet(petQuiet, reducedMotion),
      now: Date.now,
      random: Math.random,
      after,
      every,
      size: () => overlayPx,
      workArea: () => screen.getDisplayMatching(window.getBounds()).workArea,
      getPosition: windowPosition,
      setPosition: ({ x, y }) => window.setPosition(x, y),
      cursor: () => screen.getCursorScreenPoint(),
      home: () => perchHome,
      ignoreMouse: () => window.setIgnoreMouseEvents(true, { forward: true }),
      send: (flight) => {
        if (flight.phase === 'takeoff') stare?.end();
        if (!window.isDestroyed()) window.webContents.send(IpcChannel.OverlayFlight, flight);
      },
      settle,
      onLand: () => stare?.onLand(),
      ...(devPerchMs > 0 && Number.isFinite(devPerchMs) ? { delayMs: devPerchMs } : {}),
    });
    // The pointer rested on Mocha: it caws now and then, never while it keeps
    // quiet. The overlay only measures the rest; this is the one gate.
    const cawGate = createCawGate({ now: Date.now });
    requestCaw = () => {
      const now = Date.now();
      const bubble = comment !== undefined || reminder !== undefined;
      const allowed = cawGate.request({
        soundsOn,
        quiet: keepQuiet({
          now,
          paused: pause.paused,
          phase: breaks.state.phase,
          ritual: ritual !== undefined,
          bubble,
          quietHours: isQuietTime(preferences.quietHours, minuteOfDay(now)),
          hushedUntil,
        }),
        flying: perch?.flying === true,
        paused: pause.paused,
        bubble,
      });
      if (allowed) playSound('caw');
    };
    // Pausing or a break lands a flight at once, wherever it is.
    pause.onChange((paused) => {
      if (paused) perch?.interrupt();
    });
    breaks.onChange((next) => {
      if (next.phase !== 'working') perch?.interrupt();
    });
    perch.refresh();

    // Now and then Mocha turns to look at the user: when it has been still a while, after a
    // landing, and when the cursor rests close by. Main keeps the time and ends it.
    stare = createStareController({
      quiet: stareQuiet(petQuiet, () => stareCapable),
      reducedMotion,
      flying: () => perch?.flying === true,
      msSinceKey: keyClock.sinceKey,
      now: Date.now,
      random: Math.random,
      after,
      every,
      ...(devStareMs > 0 && Number.isFinite(devStareMs)
        ? { idleDelayMs: devStareMs, cooldownMs: devStareMs }
        : {}),
      cursor: () => {
        const origin = window.getContentBounds();
        const point = screen.getCursorScreenPoint();
        return { x: point.x - origin.x, y: point.y - origin.y };
      },
      windowSize: () => ({ width: overlayPx, height: overlayPx }),
      onMocha: () => mochaHovered,
      send: (change) => {
        if (!window.isDestroyed()) window.webContents.send(IpcChannel.OverlayStare, change);
      },
    });
    endStareWhenQuiet(
      () => stare,
      (listener) => pause.onChange(listener),
      (listener) => breaks.onChange(listener),
    );
    stare.start();

    // Once a week Mocha writes its insight and says so in a bubble, when it
    // would not interrupt: the same quiet rules as its comments.
    const tellInsightNews = () => {
      if (!insightsOn()) return;
      const week = memory?.insight()?.weekStart;
      if (week === undefined || week === insightNewsWeek) return;
      const now = Date.now();
      const quiet = keepQuiet({
        now,
        paused: pause.paused,
        phase: breaks.state.phase,
        ritual: ritual !== undefined,
        bubble: comment !== undefined || reminder !== undefined,
        quietHours: isQuietTime(preferences.quietHours, minuteOfDay(now)),
        hushedUntil,
      });
      if (quiet) return;
      openComment({ kind: 'nudge', text: INSIGHT_NEWS });
      heardInsight();
    };
    const keepInsightUp = () => {
      if (!pause.paused && insights?.due()) {
        void insights.write().then((reply) => {
          if (reply.ok) tellInsightNews();
        });
      }
      tellInsightNews();
    };
    // First a minute after start, so Mocha settles in before it talks.
    const stopInsights = every(60_000, keepInsightUp);
    app.on('will-quit', stopInsights);
    const setHush = (until: number | undefined) => {
      hushedUntil = until;
      void settings.update({ hushedUntil: until });
      if (until !== undefined) closeComment();
    };
    /** Hush in the tray menu, while Mocha may talk or nudge at all. */
    const hushMenu = () => {
      const { allowed, capabilities } = browser;
      if (!(allowed && (capabilities.talk || capabilities.nudge))) return undefined;
      const until = hushedUntil;
      if (until === undefined || Date.now() >= until) return { until: null };
      return {
        until: new Date(until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
    };

    app.setAboutPanelOptions({
      applicationName: 'Mocha',
      applicationVersion: app.getVersion(),
      credits: 'A pixel-art raven that keeps you company.',
    });
    tray = new Tray(createTrayIcon());
    tray.setToolTip('Mocha');
    // The menu is built when it opens, not kept up to date in the background,
    // so today's numbers are always current. popUpContextMenu is how macOS
    // shows a fresh menu; a menu set with setContextMenu would be fixed.
    // A session's end can pass up to a tick before the rules notice: no
    // negative time left.
    const leftIn = (phase: 'onBreak' | 'focusing', now: number) =>
      breaks.state.phase === phase ? Math.max(0, breaks.state.endsAt - now) : undefined;
    const showTrayMenu = () =>
      tray?.popUpContextMenu(
        Menu.buildFromTemplate(
          trayMenuTemplate(
            {
              paused: pause.paused,
              today: todayStats(Date.now()),
              breakLeftMs: leftIn('onBreak', Date.now()),
              focusLeftMs: leftIn('focusing', Date.now()),
              hush: hushMenu(),
            },
            {
              togglePause: () => pause.toggle(),
              hush: (length) => {
                const now = Date.now();
                setHush(hushEnd(now, minuteOfDay(now), length));
              },
              talkAgain: () => setHush(undefined),
              openSettings,
              openTower,
              startFocus,
              endFocus,
              endBreak,
              resetPosition: () =>
                setPerchHome(
                  settle(
                    initialOverlayPosition(
                      undefined,
                      screen.getPrimaryDisplay().workArea,
                      [],
                      overlayPx,
                    ),
                  ),
                ),
              quit: () => app.quit(),
            },
          ),
        ),
      );
    tray.on('click', showTrayMenu);
    tray.on('right-click', showTrayMenu);

    // The desktop slides under Mocha when the user switches Spaces.
    const stopWatchingSpaces = watchSpaceChanges(process.platform, systemPreferences, () =>
      window.webContents.send(IpcChannel.OverlaySpaceChanged),
    );

    window.on('closed', () => {
      closeReminder();
      closeRitual();
      closeComment();
      settingsWindow.close();
      towerWindow.close();
      perch?.stop();
      stare?.stop();
      activity.stop();
      stopForgetting();
      stopWatchingSpaces();
      stopCursorTracking?.();
      screen.off('display-removed', onDisplaysChanged);
      screen.off('display-metrics-changed', onDisplaysChanged);
    });

    loadOverlay(window, shown);
  });

  app.on('window-all-closed', () => app.quit());
}
