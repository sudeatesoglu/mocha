// Overlay renderer entry: draws Mocha on a transparent canvas.
import {
  BARE_LOOK,
  CAW_DWELL_MS,
  createGameLoop,
  createPetAnimator,
  createReactionDetector,
  type Facing,
  facingAfter,
  type Gaze,
  gazeOffset,
  isMirrored,
  type Look,
  type Reaction,
  type RitualPose,
  type SkinFrame,
} from '@mocha/core';
import { lookFromSearch } from '../shared/looks.ts';
import { OVERLAY_SCALE, overlaySize } from '../shared/overlay.ts';
import { drawAccessories } from './accessories.ts';
import { createBreathPuff } from './breath-puff.ts';
import { createBrowserScheduler } from './browser-scheduler.ts';
import { clipBytes } from './clip-bytes.ts';
import { loadLook } from './default-skin.ts';
import { createEffects } from './effects.ts';
import { canvasPoint, facingTransform } from './facing-view.ts';
import { isOpaqueAt, type Point } from './hit-test.ts';
import { createHoverDwell } from './hover-dwell.ts';
import { createInteractivity } from './interactivity.ts';
import { loadImage } from './load-image.ts';
import { createPressGesture } from './press-gesture.ts';
import { createSoundPlayer } from './sound-player.ts';
import { createPendingGape, type SoundMoment, soundReaction } from './sound-reaction.ts';
import { canStare, createStareHold, isReaction } from './stare-hold.ts';
import { wingFrame } from './wing-frame.ts';

// Synchronous exceptions fire 'error'; rejected promises fire
// 'unhandledrejection'. Both are forwarded to the main-process log.
window.addEventListener('error', (event) => {
  window.mocha.reportError({ message: event.message, source: event.filename });
});
window.addEventListener('unhandledrejection', (event) => {
  const reason: unknown = event.reason;
  const message = reason instanceof Error ? reason.message : String(reason);
  window.mocha.reportError({ message: message || 'Unhandled promise rejection' });
});

const canvas = document.getElementById('mocha');
if (!(canvas instanceof HTMLCanvasElement)) throw new Error('#mocha canvas is missing');

// willReadFrequently keeps the pixels in CPU memory for fast getImageData.
const context = canvas.getContext('2d', { willReadFrequently: true });
if (!context) throw new Error('2D canvas context is unavailable');

// Main loads this page with the look in the query (?look=baby) and loads it
// again when the look changes. Only a name from the list counts.
// A broken skin is reported, and Mocha appears as the placeholder.
const {
  appearance,
  animations,
  facing: nativeFacing,
  spriteSize,
} = await loadLook(lookFromSearch(location.search), loadImage, (message) =>
  window.mocha.reportError({ message }),
);

// The backing store stays at sprite resolution (the skin's frame size); CSS
// scales it to the window, which main sizes the same way.
const overlayPx = overlaySize(spriteSize);
canvas.width = spriteSize;
canvas.height = spriteSize;
canvas.style.width = `${overlayPx}px`;
canvas.style.height = `${overlayPx}px`;

// Which way Mocha looks. A flight turns it to face the way it goes, by
// mirroring the whole canvas: the art, the pupil, what Mocha wears, the
// shadow and the effects turn together. It stays turned after landing.
const view: HTMLCanvasElement = canvas; // narrowed: `canvas` is not inside functions
let facing: Facing = nativeFacing;
let mirrored = false;

function turn(next: Facing): void {
  facing = next;
  const wasMirrored = mirrored;
  mirrored = isMirrored(next, nativeFacing);
  view.style.transform = facingTransform(facing, nativeFacing);
  // The click area moves to the other side with Mocha, under a still cursor.
  if (mirrored !== wasMirrored) refreshHitTest();
}

// Clicks pass through the window except where Mocha is drawn. The main
// process is told only when the state changes, not on every mouse move.
const access = createInteractivity((next) => window.mocha.setOverlayInteractive(next));
let pointer: Point | undefined;
let pixels = context.getImageData(0, 0, spriteSize, spriteSize);

function setInteractive(next: boolean): void {
  if (!access.set(next)) return;
  // Input path: show the hover state on the next frame, not the next step.
  loop.invalidate();
}

// Click or drag: decided by how far the pointer moves while pressed.
const press = createPressGesture();

function refreshHitTest(): void {
  // Stay interactive while pressed: becoming click-through mid-drag would
  // lose the release, and the drag would never end.
  if (press.pressed) return;
  setInteractive(
    pointer !== undefined &&
      isOpaqueAt(pixels, canvasPoint(pointer, overlayPx, mirrored), OVERLAY_SCALE),
  );
}

// Picks the frame to show: idle, with a blink now and then.
const animator = createPetAnimator(animations, { random: Math.random });

// Petting and dizziness: input becomes a reaction, which plays an
// animation and an effect.
const reactions = createReactionDetector();
const effects = createEffects();
// The cloud of the out-breath, once per breathe cycle.
const breathPuff = createBreathPuff(animations);
// Sounds, while the user has them on; main says so and when to play.
const sounds = createSoundPlayer(() => new AudioContext(), clipBytes);
// A pointer that rests on Mocha asks main for a caw; main decides. It
// replaces the chirp that hovering used to play.
const dwell = createHoverDwell(CAW_DWELL_MS, () => window.mocha.requestCaw());

// A caw that came during the hover hop waits for the hop to end (sound-reaction.ts).
const pendingGape = createPendingGape();

function react(reaction: Reaction | undefined): void {
  // Opening the Tower is a request to the app, not a reaction of Mocha's.
  if (reaction === 'tower') {
    window.mocha.openTower();
    return;
  }
  if (paused || resting) return; // a napping Mocha does not react
  // A dizzy spell outlasts the petting cooldown; do not cut it short.
  if (reaction === 'pet' && animator.current === 'dizzy') return;
  if (reaction === 'pet') {
    pendingGape.drop();
    stareHold.end(); // the reaction shows at once, not behind a held stare frame
    animator.play('hop');
    effects.add('heart');
    window.mocha.petted(); // lifts Mocha's mood, within its cap
  } else if (reaction === 'dizzy') {
    pendingGape.drop();
    stareHold.end();
    animator.play('dizzy');
    effects.add('stars');
  } else if (reaction === 'slip') {
    // A dizzy Mocha is already off balance; let that play out.
    if (animator.current === 'dizzy') return;
    pendingGape.drop();
    stareHold.end();
    animator.play('slip');
    effects.add('dust');
  } else {
    return;
  }
  loop.invalidate(); // input path: react on the next frame
}

// Where the eye looks. The cursor arrives from the main process in window
// pixels and is converted to sprite pixels to compare with the eye.
let cursor: Point | undefined;
let gaze: Gaze = { x: 0, y: 0 };

/** Recomputes the gaze; returns true if it changed. */
function updateGaze(): boolean {
  const eye = appearance.eyeCenter(shownFrame());
  if (!cursor || !eye) return false; // closed eye or no cursor yet: keep looking
  // The canvas holds the art unmirrored, so the cursor is mirrored to match.
  const target = canvasPoint(cursor, overlayPx, mirrored);
  const next = gazeOffset(eye, { x: target.x / OVERLAY_SCALE, y: target.y / OVERLAY_SCALE });
  if (next.x === gaze.x && next.y === gaze.y) return false;
  gaze = next;
  return true;
}

// While Mocha flies, main names the wing stroke and the frame comes from it,
// so the wing and the bob of the window stay in step. Otherwise the animator's
// own frame shows.
let wing: SkinFrame | undefined;
// A stare holds its last frame until main says it is over (see stare-hold.ts).
const stareHold = createStareHold(animations);
const shownFrame = (): SkinFrame => wing ?? stareHold.frame ?? animator.frame;

// What Mocha wears, from main.
let look: Look = BARE_LOOK;

// Draws one frame. Defined as a const so TypeScript keeps `context`
// narrowed to non-null inside it.
const render = (): void => {
  context.clearRect(0, 0, spriteSize, spriteSize);
  updateGaze(); // the eye may have moved with the frame
  const frame = shownFrame();
  appearance.draw(context, { frame, hovered: access.interactive, gaze });
  // What Mocha wears is part of Mocha: clicks on it count, effects do not.
  drawAccessories(
    context,
    { head: appearance.head(frame), neck: appearance.neck(frame) },
    look,
    lookFromSearch(location.search),
  );
  // Read the pixels once per drawing, not on every mouse move, and before
  // effects: a heart or a star is not part of Mocha's body.
  pixels = context.getImageData(0, 0, spriteSize, spriteSize);
  effects.draw(context, {
    head: appearance.head(frame),
    feet: appearance.feet(frame),
    // The cloud drifts to the right of the beak, so only art that faces right has it.
    beak: nativeFacing === 'right' ? appearance.beak(frame) : undefined,
  });
  // Mocha may have moved under a still cursor.
  refreshHitTest();
};

const loop = createGameLoop({
  // 50 ms steps: frames of 50 ms or more are always shown at least once,
  // while the loop still sleeps between steps.
  stepMs: 50,
  scheduler: createBrowserScheduler(),
  update(stepMs) {
    // A double click settles here, once no third click followed.
    react(reactions.update(stepMs));
    // Advance both every step; `||` would skip effects when the animator changed.
    let animated = animator.update(stepMs);
    // The hover hop is over: the caw that waited for it opens the beak now.
    const gape = pendingGape.settle(soundMoment());
    if (gape) animated = animator.play(gape) || animated;
    // The one-shot of a stare is over: hold its last frame instead of the base pose.
    if (stareHold.active) stareHold.settle(animator.current);
    // Breathing out: a small cloud leaves the beak.
    const breathedOut = breathPuff.update(animator.current, stepMs);
    if (breathedOut) effects.add('breath');
    const affected = effects.update(stepMs);
    return animated || affected || breathedOut;
  },
  render,
});

// The floor moved: the user swiped to another Space.
window.mocha.onSpaceChanged(() => react(reactions.spaceChanged()));

// Input path: a new gaze is drawn on the next frame, not the next step.
window.mocha.onCursorMove((point) => {
  cursor = point;
  if (updateGaze()) loop.invalidate();
});

window.addEventListener('mousemove', (event) => {
  pointer = { x: event.clientX, y: event.clientY };
  const wasOver = access.interactive;
  refreshHitTest();
  // Pet only when the cursor arrives, not while it rests on Mocha or when
  // Mocha moves under a still cursor.
  if (!wasOver && access.interactive) {
    react(reactions.hover());
    if (!paused && !resting) dwell.enter();
  }
  // Off Mocha again: no caw for a sweep across it.
  if (!access.interactive) dwell.cancel();
});

// Pointer buttons only reach the page while it is interactive, i.e. over
// Mocha. Capturing the pointer keeps the events coming while dragging.
canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  dwell.cancel(); // a press is not a rest
  pendingGape.drop();
  canvas.setPointerCapture(event.pointerId);
  press.down({ x: event.screenX, y: event.screenY });
});
canvas.addEventListener('pointermove', (event) => {
  if (press.move({ x: event.screenX, y: event.screenY }) === 'drag-start') {
    dwell.cancel();
    window.mocha.dragOverlay('start');
  }
});

function release(outcome: 'click' | 'drag-end' | undefined): void {
  if (outcome === 'click') react(reactions.click());
  if (outcome === 'drag-end') {
    window.mocha.dragOverlay('end');
    refreshHitTest(); // the window moved; the cursor may be off Mocha now
  }
}
canvas.addEventListener('pointerup', () => release(press.up()));
canvas.addEventListener('pointercancel', () => release(press.cancel()));
canvas.addEventListener('lostpointercapture', () => release(press.cancel()));
document.addEventListener('mouseleave', () => {
  pointer = undefined;
  refreshHitTest();
});

// Do no work at all while the window is hidden.
// Paused from the tray: Mocha falls asleep and the loop stops completely.
let paused = false;

/** Runs the loop only while visible and not paused: no work otherwise. */
function syncLoop(): void {
  if (!paused && !document.hidden) loop.start();
  else loop.stop();
}

window.mocha.onPausedChange((next) => {
  if (next === paused) return; // main repeats the state when the page loads
  paused = next;
  effects.clear();
  animator.play(paused || resting ? 'sleep' : 'idle');
  if (paused) {
    loop.stop();
    render(); // one last frame so the sleeping pose shows
  } else {
    syncLoop();
  }
});

// A break, taken, shared from the Tower or by stepping away: Mocha naps
// until it ends, then greets the user.
let resting = false;
window.mocha.onRestingChange((next) => {
  if (next === resting) return;
  resting = next;
  if (paused) return; // the pause pose wins; resuming restores the right one
  effects.clear();
  if (resting) {
    animator.play('sleep');
  } else {
    animator.play('hop');
    effects.add('heart');
  }
  loop.invalidate();
});

// A flight to a new perch: a hop, the flight, a hop, then back to rest.
// Main moves the window; a skin without `fly` shows idle for the flight.
let flying = false;
window.mocha.onFlightChange(({ phase, dx, stroke }) => {
  dwell.cancel(); // no caw in flight
  pendingGape.drop();
  flying = phase !== 'end';
  stareHold.end(); // main ends a stare before take-off; this is a belt to the braces
  turn(facingAfter(facing, dx));
  // Main makes the window click-through at take-off and ignores our requests
  // until the end; at the end the cursor is tested again (the window moved
  // under it, and the last position from main is fresher than our last mouse move).
  if (access.flight(phase)) {
    if (cursor) pointer = cursor;
    refreshHitTest();
  }
  if (phase === 'fly' && stroke) {
    // Only the wing changed: show its frame, and leave the rest as it is.
    wing = wingFrame(animations, stroke);
    loop.invalidate();
    return;
  }
  wing = undefined;
  effects.clear();
  if (phase === 'takeoff' || phase === 'land') animator.play('hop');
  else if (phase === 'fly') animator.play('fly');
  else animator.play(paused || resting ? 'sleep' : 'idle');
  loop.invalidate();
});

// A ritual done together during a break: Mocha takes its pose, in step
// with the bubble, then goes back to napping.
let ritualPose: RitualPose | null = null;
window.mocha.onRitualChange((pose) => {
  const previous = ritualPose;
  ritualPose = pose;
  if (paused) return; // the pause pose wins
  if (pose) {
    effects.clear();
    animator.play(pose);
  } else if (previous && animator.current === previous) {
    animator.play(resting ? 'sleep' : 'idle');
  }
  loop.invalidate();
});

// Mocha turns to look at the user: the one-shot plays and its last frame is
// held until main ends it (docs/skins.md promises 1.5 to 3 seconds). Facing
// is left alone: the art is symmetric. Flying and a ritual pose come first.
window.mocha.onStareChange(({ kind, instant }) => {
  if (kind === 'end') {
    if (!stareHold.active) return;
    stareHold.end();
    // Back to the base pose, unless a reaction (a pet's hop) already took over: main's end
    // comes a round trip after the hover, and must not cut it short.
    if (!(flying || ritualPose || isReaction(animator.current))) {
      animator.play(paused || resting ? 'sleep' : 'idle');
    }
    loop.invalidate();
    return;
  }
  if (paused || resting || flying || ritualPose) return;
  const clip = stareHold.start(kind, instant === true);
  if (clip) animator.play(clip);
  loop.invalidate();
});

// A focus session: Mocha reads next to the user until it ends.
window.mocha.onFocusingChange((focusing) => {
  if (animator.setFocus(focusing)) loop.invalidate();
});

// Something to wear was put on or taken off in the Tower. A paused Mocha
// has no running loop, so it is redrawn at once.
window.mocha.onLookChange((next) => {
  look = next;
  if (paused) render();
  else loop.invalidate();
});

// Mocha found something during the break: twinkles as it wakes up.
window.mocha.onFound(() => {
  if (paused) return;
  effects.add('sparkle');
  sounds.play('found');
  loop.invalidate();
});

window.mocha.onSoundsChange((enabled) => sounds.setEnabled(enabled));
const soundMoment = (): SoundMoment => ({
  animations,
  current: animator.current,
  flying,
  ritualPose: ritualPose !== null,
  asleep: paused || resting,
  staring: stareHold.active,
});
window.mocha.onSound((kind) => {
  sounds.play(kind);
  // A caw opens the beak, when the skin has the art; the one-shot ends by itself.
  const reaction = soundReaction(kind, soundMoment());
  if (reaction === 'after-hop') pendingGape.wait();
  if (reaction === 'now') {
    animator.play('gape');
    loop.invalidate();
  }
});

// Low energy: Mocha holds its tired pose instead of idle.
window.mocha.onTiredChange((tired) => {
  if (animator.setTired(tired)) loop.invalidate();
});

// What the user does in the browser, if they let Mocha know: Mocha keeps
// them company with a pose of its own, after focus and tiredness.
window.mocha.onBrowsingChange((pose) => {
  if (animator.setBrowsing(pose)) loop.invalidate();
});

document.addEventListener('visibilitychange', syncLoop);

loop.start();
// Tell main whether this skin can stare, now and at every load (a look switch loads again).
window.mocha.stareCapable(canStare(animations));
// Every listener is in place: ask main for the current state.
window.mocha.ready();
