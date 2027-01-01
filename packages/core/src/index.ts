export { cleanAnswer, outermostJson } from './ai/answer.ts';
export { type CommentFit, chooseComment, commentLines } from './ai/comment.ts';
export { MAX_INSIGHT_CHARS, weekNumbers, workedThisWeek } from './ai/insight.ts';
export {
  CONVERSATION_IDLE_MS,
  cleanMemory,
  MAX_MEMORIES,
  MAX_MEMORY_CHARS,
  MAX_SUMMARY_CHARS,
  MESSAGE_RETENTION_DAYS,
  memoryQuery,
  parseSummary,
  summaryPrompt,
} from './ai/memory.ts';
export { MOCHA_PERSONA } from './ai/persona.ts';
export {
  cleanProfileValue,
  deleteProfileItem,
  editProfileItem,
  emptyProfile,
  fitProfile,
  forbiddenCategory,
  isNearDuplicate,
  MAX_PROFILE_BYTES,
  MAX_PROFILE_ITEMS,
  MAX_PROFILE_VALUE_CHARS,
  mergeProfile,
  PROFILE_LISTS,
  type Profile,
  type ProfileEditProblem,
  type ProfileEditResult,
  type ProfileItem,
  type ProfileList,
  type ProfileUpdate,
  parseProfile,
  parseProfileUpdate,
  parseSummaryProfile,
  pinProfileItem,
  profileBytes,
  profileItemSchema,
  workRhythm,
} from './ai/profile.ts';
export {
  addForgotten,
  dropForgotten,
  MAX_FORGOTTEN,
  normaliseForgotten,
  parseForgotten,
} from './ai/profile-forgotten.ts';
export {
  CHARS_PER_TOKEN,
  type ChatTurn,
  COMMENT_ANGLES,
  COMMENT_CHOICES,
  type CommentMoment,
  chatPrompt,
  commentPrompt,
  type DayNumbers,
  dataBlock,
  dayNumbers,
  insightPrompt,
  MAX_COMMENT_CHARS,
  MAX_MESSAGE_CHARS,
  type MochaFeelings,
  notableHour,
  type Prompt,
  pickAngles,
  RECENT_COMMENTS,
  type RecentPage,
  untrusted,
  weekAtAGlance,
} from './ai/prompt.ts';
export {
  chunkPage,
  cleanNote,
  gistPrompt,
  MAX_GIST_CHARS,
  MAX_READ_CHUNKS,
  MAX_TOPIC_CHARS,
  notePrompt,
  type PageGist,
  type PageLabel,
  parseGist,
  READ_CHUNK_CHARS,
  readPagePrompt,
} from './ai/reader.ts';

/**
 * Public API of @mocha/core.
 *
 * Other packages import only from here, never from internal paths, so the
 * internals can be reorganized without breaking consumers.
 */

export {
  agoText,
  doingOf,
  type MochaDoing,
  type Present,
  presentData,
  timeText,
} from './ai/present.ts';
export {
  BROWSING_POSES,
  type BrowsingPose,
  BUSY_TYPING_KEYS_PER_SECOND,
  browsingPose,
} from './browsing/browsing-pose.ts';
export { CAPABILITY_TEXTS } from './browsing/capability-texts.ts';
export {
  allowedContext,
  BROWSER_CAPABILITIES,
  type BrowserCapabilities,
  type BrowserCapability,
  type BrowsingContext,
  browsingContextSchema,
  MAX_PAGE_TEXT,
  NO_BROWSER_CAPABILITIES,
  type PageText,
  pageTextSchema,
  SITE_KINDS,
  type SiteKind,
} from './browsing/context.ts';
export { matchesDomain, registrableDomain } from './browsing/domains.ts';
export { EXTENSION_ID, EXTENSION_ORIGIN, EXTENSION_PUBLIC_KEY } from './browsing/extension.ts';
export { filterPage, type HoldReason, type PageVerdict } from './browsing/filter.ts';
export { formatPairingCode, parsePairingCode } from './browsing/pairing.ts';
export {
  MAX_TITLE_LENGTH,
  scrubPageText,
  scrubPrivate,
  scrubTitle,
} from './browsing/scrub-title.ts';
export {
  isSensitivePath,
  SENSITIVE_DOMAINS,
  type SensitiveKind,
  sensitiveKind,
} from './browsing/sensitive.ts';
export {
  classifySite,
  SITE_KIND_DOMAINS,
  SITE_KIND_PATH_HINTS,
} from './browsing/site-kinds.ts';
export {
  COMMENT_GAP_MS,
  FRESH_TALK,
  type HushLength,
  hushEnd,
  LATE_NIGHT_END_MINUTE,
  nextTalk,
  type Saying,
  SOCIAL_STRETCH_MS,
  type TalkMoment,
  type TalkState,
} from './browsing/talk.ts';
export { COMMENT_LINES, NUDGE_LINES } from './browsing/talk-lines.ts';
export {
  DEFAULT_FINDS_CONFIG,
  type Find,
  type FindsConfig,
  type FindsEvent,
  type FindsState,
  findStatus,
  pointsForBreak,
  reduceFinds,
  startFinds,
} from './collection/finds.ts';
export { findsEventForBreakChange } from './collection/finds-from-breaks.ts';
export {
  type AccessorySlot,
  type DecorSlot,
  ITEMS,
  type Item,
  type ItemId,
  itemById,
} from './collection/items.ts';
export { BARE_LOOK, type Look, validLook, wear } from './collection/look.ts';
export { EMPTY_ROOM, place, type Room, validRoom } from './collection/room.ts';
export {
  type BreakConfig,
  type BreakEvent,
  type BreakState,
  breakConfig,
  DEFAULT_BREAK_CONFIG,
  reduceBreak,
  startWorking,
} from './habits/break-machine.ts';
export { type DailyStats, dailyStats, type SessionRecord } from './habits/daily-stats.ts';
export {
  isQuietTime,
  MINUTES_PER_DAY,
  minuteOfDay,
  type QuietHours,
} from './habits/quiet-hours.ts';
export {
  RITUALS,
  type Ritual,
  type RitualId,
  type RitualPose,
  type RitualProgress,
  type RitualStep,
  ritualById,
  ritualDuration,
  ritualProgress,
  STRETCH_CAUTION,
} from './habits/rituals.ts';
export { type SessionKind, sessionBoundary, sessionKind } from './habits/session-boundary.ts';
export {
  pastWeek,
  pastWeekSpan,
  WEEK_DAYS,
  type WeekDay,
  weekStart,
  weekStats,
} from './habits/week.ts';
export {
  type Cancel,
  createGameLoop,
  type GameLoop,
  type GameLoopOptions,
  type LoopScheduler,
} from './loop/game-loop.ts';
export { type AnimationPlayer, createAnimationPlayer } from './pet/animation-player.ts';
export { type BlinkTimer, type BlinkTimerOptions, createBlinkTimer } from './pet/blink-timer.ts';
export {
  type CawGate,
  type CawState,
  COOLDOWN_MS as CAW_COOLDOWN_MS,
  createCawGate,
  DWELL_MS as CAW_DWELL_MS,
} from './pet/caw.ts';
export {
  createDanceState,
  DANCE_MAX_MS,
  DANCE_MIN_MS,
  DANCE_PAUSE_MS,
  DANCE_SETTLE_MS,
  DANCE_SILENCE_MS,
  DANCES,
  type Dance,
  type DanceMotion,
  type DanceState,
  type DanceStep,
  hearPlayback,
  type Playback,
  stepDance,
} from './pet/dance.ts';
export { type Facing, facingAfter, isMirrored } from './pet/facing.ts';
export {
  BOB_PX,
  BURST_BEATS,
  FLARE_BEAT_MS,
  type FlightWing,
  GLIDE_MS,
  LANDING_GLIDE_MS,
  RAMP_MS,
  STROKES,
  type Stroke,
  SWAY_PERIOD_MS,
  SWAY_PX,
  strokeFramePosition,
  TAKEOFF_BEAT_MS,
  WING_BEAT_MS,
  wingAt,
} from './pet/flight-motion.ts';
export { type Gaze, type GazeOptions, gazeOffset } from './pet/gaze.ts';
export {
  DEFAULT_NEEDS_CONFIG,
  isTired,
  type NeedsActivity,
  type NeedsConfig,
  type NeedsEvent,
  type NeedsState,
  reduceNeeds,
  startNeeds,
  treatsLeft,
} from './pet/needs.ts';
export { needsActivity, needsEventsForBreakChange } from './pet/needs-from-breaks.ts';
export {
  ARC_LIFT_RATIO,
  choosePerch,
  FLIGHT_MS_PER_PX,
  type FlightFrame,
  flightDuration,
  flightFrame,
  flightPath,
  HOME_CHANCE,
  MAX_ARC_LIFT_PX,
  MAX_FLIGHT_DELAY_MS,
  MAX_FLIGHT_MS,
  MIN_FLIGHT_DELAY_MS,
  MIN_FLIGHT_MS,
  nextFlightDelay,
  PERCH_EDGE_STOPS,
  PERCH_MARGIN,
  PERCH_MIN_MOVE_SIZES,
  type PerchArea,
  type PerchPoint,
  type PerchRandom,
} from './pet/perch.ts';
export {
  createPetAnimator,
  type PetAnimator,
  type PetAnimatorOptions,
} from './pet/pet-animator.ts';
export {
  createReactionDetector,
  type Reaction,
  type ReactionDetector,
  type ReactionOptions,
} from './pet/reactions.ts';
export {
  createNearRest,
  createStareGate,
  LANDING_STARE_CHANCE,
  LANDING_STARE_DELAY_MS,
  landingStares,
  NEAR_MOVE_PX,
  NEAR_RADIUS_PX,
  NEAR_REST_MS,
  type NearRest,
  NO_STARE_AFTER_KEY_MS,
  nearCursor,
  nextIdleStareDelay,
  REDUCED_IDLE_GAP_MS,
  STARE_COOLDOWN_MS,
  STARE_HOLD_MAX_MS,
  STARE_HOLD_MIN_MS,
  STARE_HOURLY_CAP,
  STARE_IDLE_MAX_MS,
  STARE_IDLE_MIN_MS,
  type StareContext,
  type StareGate,
  type StareKind,
  stareHoldMs,
} from './pet/stare.ts';
export {
  ANIMATION_NAMES,
  type AnimationName,
  checkSkinImage,
  frameSource,
  type ManifestResult,
  parseSkinManifest,
  SKIN_SCHEMA_VERSION,
  type SkinAnchors,
  type SkinAnimation,
  type SkinFrame,
  type SkinManifest,
} from './skin/skin-manifest.ts';
export { formatDuration } from './time/format-duration.ts';
export { localDay } from './time/local-day.ts';
export { type TimeOfDay, timeOfDay } from './time/time-of-day.ts';
