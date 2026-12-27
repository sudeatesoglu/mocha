import { describe, expect, it, vi } from 'vitest';
import { NO_AI_FEATURES } from '../../shared/ai.ts';
import { type AiSettings, DEFAULT_AI } from './ai-settings.ts';
import { chatSeesWeek, createChatWeek } from './chat-week.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// A Wednesday, 10:00 local time.
const NOW = new Date(2026, 5, 17, 10, 0).getTime();
const YESTERDAY_9 = new Date(2026, 5, 16, 9, 0).getTime();

const on = (
  over: Partial<AiSettings['features']> = {},
  provider: AiSettings['provider'] = 'local',
): AiSettings => ({
  ...DEFAULT_AI,
  provider,
  features: { ...NO_AI_FEATURES, chat: true, chatWeek: true, ...over },
});

function setup(ai: AiSettings, sessions: unknown[] = []) {
  const overlapping = vi.fn(() => sessions);
  const warn = vi.fn();
  const read = createChatWeek(() => ai, { overlapping } as never, { warn });
  return { read, overlapping, warn };
}

describe('chatSeesWeek', () => {
  it('needs a provider, the chat switch and the week switch', () => {
    expect(chatSeesWeek(on())).toBe(true);
    expect(chatSeesWeek(on({}, 'claude'))).toBe(true);
    expect(chatSeesWeek(on({}, 'off'))).toBe(false);
    expect(chatSeesWeek(on({ chat: false }))).toBe(false);
    expect(chatSeesWeek(on({ chatWeek: false }))).toBe(false);
    expect(chatSeesWeek(DEFAULT_AI)).toBe(false);
  });
});

describe('createChatWeek', () => {
  it.each([
    ['the week switch is off', on({ chatWeek: false })],
    ['the chat is off', on({ chat: false })],
    ['the provider is off', on({}, 'off')],
    ['AI was never set up', DEFAULT_AI],
  ])('sends no week and reads no sessions when %s', (_name, ai) => {
    const { read, overlapping } = setup(ai);
    expect(read(NOW)).toBeUndefined();
    expect(overlapping).not.toHaveBeenCalled();
  });

  it('sends seven days of numbers, oldest first, ending yesterday', () => {
    const { read, overlapping } = setup(on(), [
      { id: 1, kind: 'work', startedAt: YESTERDAY_9, endedAt: YESTERDAY_9 + 2 * HOUR },
    ]);
    const week = read(NOW);
    expect(overlapping).toHaveBeenCalledOnce();
    expect(week).toHaveLength(7);
    expect(week?.at(-1)?.day).toBe('Tue');
    expect(week?.at(-1)?.minutesWorked).toBe(120);
    // Numbers only: no times, titles or sites.
    expect(Object.keys(week?.at(-1) ?? {}).sort()).toEqual(
      ['breaksTaken', 'day', 'longestWorkWithoutBreakMinutes', 'minutesWorked'].sort(),
    );
  });

  it('sends nothing for a week without work, not seven zeros', () => {
    expect(setup(on(), []).read(NOW)).toBeUndefined();
  });

  it('follows the switch on the next message, with no restart', () => {
    let ai = on({ chatWeek: false });
    const overlapping = vi.fn(() => [
      { id: 1, kind: 'work', startedAt: YESTERDAY_9, endedAt: YESTERDAY_9 + HOUR },
    ]);
    const read = createChatWeek(() => ai, { overlapping } as never, { warn: vi.fn() });
    expect(read(NOW)).toBeUndefined();
    ai = on();
    expect(read(NOW)).toHaveLength(7);
    ai = on({ chatWeek: false });
    expect(read(NOW)).toBeUndefined();
  });

  it('logs and sends nothing when the sessions cannot be read', () => {
    const warn = vi.fn();
    const read = createChatWeek(
      () => on(),
      {
        overlapping: () => {
          throw new Error('locked');
        },
      } as never,
      { warn },
    );
    expect(read(NOW)).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
  });
});
