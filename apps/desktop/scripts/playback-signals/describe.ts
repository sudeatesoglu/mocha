// What one playback notification looked like, without what it said (#352). The values hold
// what the user listens to, so only field names and value types are recorded. The single
// exception is the playback state, and only as one of three known words.

const STATE_KEY = 'Player State';
const STATES = ['Playing', 'Paused', 'Stopped'];
const GENRE_KEY = 'Genre';
const MAX_KEY_CHARS = 64;

const typeOf = (value: unknown) =>
  value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;

/** One log line for a notification: the time, its name, and its fields as types. */
export function describeEvent(name: string, userInfo: unknown, at: Date): string {
  const info: Record<string, unknown> =
    typeOf(userInfo) === 'object' ? (userInfo as Record<string, unknown>) : {};
  const keys = Object.fromEntries(
    Object.keys(info)
      .sort()
      .map((key) => [key.slice(0, MAX_KEY_CHARS), typeOf(info[key])]),
  );
  return JSON.stringify({
    at: at.toISOString(),
    name,
    userInfo: typeOf(userInfo),
    keys,
    ...(Object.hasOwn(info, STATE_KEY) && {
      playerState: STATES.find((state) => state === info[STATE_KEY]) ?? 'other',
    }),
    genre: Object.hasOwn(info, GENRE_KEY) ? typeOf(info[GENRE_KEY]) : 'absent',
  });
}
