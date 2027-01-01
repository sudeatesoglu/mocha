import { DatabaseSync } from 'node:sqlite';
import {
  CONVERSATION_IDLE_MS,
  type DayNumbers,
  MESSAGE_RETENTION_DAYS,
  NO_BROWSER_CAPABILITIES,
  type Present,
  type Prompt,
  type RecentPage,
} from '@mocha/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiProblem } from '../../shared/ai.ts';
import { createMemoryRepository, type MemoryRepository } from '../db/memory-repository.ts';
import { MIGRATIONS, runMigrations } from '../db/migrations.ts';
import { createProfileRepository } from '../db/profile-repository.ts';
import { createSaidLately, SAID_LATELY_MS } from '../talk/said-lately.ts';
import type { AiProvider, AiResult } from './ai-provider.ts';
import {
  CHAT_BUDGET_TOKENS,
  createChatService,
  recentPages,
  toChatEntry,
  toPastChat,
} from './chat-service.ts';
import { OLLAMA_CONTEXT_TOKENS } from './ollama-provider.ts';
import { createProfileAccess } from './profile-access.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
type Moment = Pick<Present, 'doing' | 'tired' | 'saidLately'>;
const dataOf = (prompt: Prompt) =>
  JSON.parse(prompt.system.slice(prompt.system.lastIndexOf('\n') + 1));

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  runMigrations(db, MIGRATIONS);
  const memory: MemoryRepository = createMemoryRepository(db);
  const profile = createProfileRepository(db);
  let ids = 0;
  const world = {
    enabled: true,
    now: 10 * DAY,
    answers: [] as AiResult[],
    problem: undefined as AiProblem | undefined,
    aiOff: false,
  };
  const prompts: Prompt[] = [];
  const holder: {
    browsing?: RecentPage[] | undefined;
    week?: DayNumbers[] | undefined;
    moment?: Moment;
    heard?: () => void;
  } = {};
  const provider: AiProvider = {
    answer: vi.fn(async (prompt: Prompt, options?: { onText?: (piece: string) => void }) => {
      prompts.push(prompt);
      const next = world.answers.shift() ?? { ok: true, text: 'Caw!' };
      if (next.ok) for (const piece of next.text.split(' ')) options?.onText?.(piece);
      return next;
    }),
  };
  const said = createSaidLately(() => world.now);
  const chat = createChatService({
    memory,
    profile,
    newId: () => `id${++ids}`,
    enabled: () => world.enabled,
    provider: () => (world.aiOff ? undefined : (world.problem ?? provider)),
    remark: said,
    onAnswering: () => holder.heard?.(),
    context: () => ({
      ...(holder.browsing && { browsing: holder.browsing }),
      ...(holder.week && { week: holder.week }),
      ...(holder.moment && { moment: holder.moment }),
      today: {
        day: 'today',
        minutesWorked: 200,
        breaksTaken: 3,
        longestWorkWithoutBreakMinutes: 50,
      },
      feelings: { mood: 80, energy: 60 },
    }),
    now: () => world.now,
  });
  return {
    db,
    memory,
    profile,
    world,
    prompts,
    provider,
    chat,
    said,
    get browsing() {
      return holder.browsing;
    },
    set browsing(pages: RecentPage[] | undefined) {
      holder.browsing = pages;
    },
    set moment(moment: Moment) {
      holder.moment = moment;
    },
    set heard(listener: () => void) {
      holder.heard = listener;
    },
    set week(days: DayNumbers[] | undefined) {
      holder.week = days;
    },
  };
}

describe('createChatService', () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => {
    s = setup();
  });

  it('answers as Mocha with the numbers, memories and summaries, and streams it', async () => {
    s.memory.remember(['Is learning Rust', 'Has a cat'], 0);
    s.memory.saveSummary(s.memory.addMessage('user', 'old chat', 0), 'We talked about cats.');
    s.world.answers.push({ ok: true, text: '**Rust** again? 🦀🦀 Nice.' });
    const pieces: string[] = [];

    const reply = await s.chat.send('How is my Rust going?', (piece) => pieces.push(piece));

    expect(reply).toEqual({ ok: true, text: 'Rust again? 🦀 Nice.' });
    expect(pieces.length).toBeGreaterThan(1);
    const data = dataOf(s.prompts[0] as Prompt);
    expect(data.today).toMatchObject({ minutesWorked: 200 });
    expect(data.mochaFeels).toEqual({ mood: 80, energy: 60 });
    expect(data.memories[0]).toBe('Is learning Rust');
    expect(data.earlierChats).toEqual(['We talked about cats.']);
    expect(s.prompts[0]?.turns.at(-1)).toEqual({ role: 'user', content: 'How is my Rust going?' });
  });

  it('passes the recent pages only when the context has them', async () => {
    s.browsing = [{ minutesAgo: 2, kind: 'video', site: 'youtube.com' }];
    await s.chat.send('What was I watching?');
    s.browsing = undefined;
    await s.chat.send('And now?');

    expect(dataOf(s.prompts[0] as Prompt).pagesLately).toEqual([
      { when: '2 minutes ago', kind: 'video', site: 'youtube.com' },
    ]);
    expect(dataOf(s.prompts[1] as Prompt)).not.toHaveProperty('pagesLately');
  });

  it('keeps the prompt budget at 3000 tokens, with or without the week', () => {
    expect(CHAT_BUDGET_TOKENS).toBe(3_000);
  });

  it('passes the week only when the context has it, and says which day is today', async () => {
    const day = (name: string, minutesWorked: number) => ({
      day: name,
      minutesWorked,
      breaksTaken: 1,
      longestWorkWithoutBreakMinutes: 30,
    });
    s.week = [day('Mon', 0), day('Tue', 120)];
    await s.chat.send('How was my week?');
    s.week = undefined;
    await s.chat.send('And now?');

    const first = dataOf(s.prompts[0] as Prompt);
    expect(first.week).toEqual([day('Mon', 0), day('Tue', 120)]);
    expect(String(first.weekNote)).toContain('Today is Wed');
    expect(dataOf(s.prompts[1] as Prompt)).not.toHaveProperty('week');
  });

  it('sends the profile as its own section, with how the user works when the week is allowed', async () => {
    const item = (value: string, id: string) => ({
      id,
      value,
      source: 'chat' as const,
      updatedAt: 1,
    });
    s.profile.save(
      {
        addressAs: item('Jane', 'a'),
        interests: [item('Ravens', 'i')],
        currentProjects: [],
        dislikes: [],
      },
      1,
    );
    await s.chat.send('hi');
    s.week = [90, 90, 90].map((minutesWorked) => ({
      day: 'Mon',
      minutesWorked,
      breaksTaken: 3,
      longestWorkWithoutBreakMinutes: 40,
    }));
    await s.chat.send('again');

    expect(dataOf(s.prompts[0] as Prompt).aboutUser).toEqual({
      addressAs: 'Jane',
      interests: ['Ravens'],
    });
    expect(dataOf(s.prompts[1] as Prompt).aboutUser).toEqual({
      addressAs: 'Jane',
      interests: ['Ravens'],
      workRhythm: 'Usually works about 30 min before a break',
    });
    // The fresh rhythm goes into the prompt only; saving it is tidy's job.
    expect(s.profile.get().workRhythm).toBeUndefined();
  });

  it('keeps the conversation and sends it with the next message', async () => {
    await s.chat.send('hi');
    s.world.now += MINUTE;
    await s.chat.send('again');

    expect(s.chat.history()).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'Caw!' },
      { role: 'user', content: 'again' },
      { role: 'assistant', content: 'Caw!' },
    ]);
    expect(s.prompts[1]?.turns.map((turn) => turn.content)).toEqual(['hi', 'Caw!', 'again']);
  });

  describe('stopping an answer', () => {
    /** A model that waits until it is stopped, after the pieces it says first. */
    const waitsForStop = (...pieces: string[]) =>
      vi.mocked(s.provider.answer).mockImplementationOnce(async (_prompt, options) => {
        for (const piece of pieces) options?.onText?.(piece);
        await new Promise<void>((resolve) =>
          options?.signal?.addEventListener('abort', () => resolve()),
        );
        return { ok: false, problem: 'not running' };
      });

    it('stops mid-stream and keeps nothing, neither the message nor the pieces', async () => {
      waitsForStop('Caw', 'caw');
      const pieces: string[] = [];
      const reply = s.chat.send('hi', (piece) => pieces.push(piece));
      await vi.waitFor(() => expect(pieces).toEqual(['Caw', 'caw']));

      expect(s.chat.stop()).toBe(true);

      expect(await reply).toEqual({ ok: false, problem: 'stopped' });
      expect(s.chat.history()).toEqual([]);
    });

    it('stops before the first piece', async () => {
      waitsForStop();
      const reply = s.chat.send('hi');
      await vi.waitFor(() => expect(s.provider.answer).toHaveBeenCalled());

      expect(s.chat.stop()).toBe(true);

      expect(await reply).toEqual({ ok: false, problem: 'stopped' });
      expect(s.chat.history()).toEqual([]);
    });

    it('does nothing when no answer is coming', async () => {
      expect(s.chat.stop()).toBe(false);
      await s.chat.send('hi');
      expect(s.chat.stop()).toBe(false);
      expect(s.chat.history()).toHaveLength(2);
    });

    it('keeps nothing when the stop arrives as the model finishes', async () => {
      vi.mocked(s.provider.answer).mockImplementationOnce(async (_prompt, options) => {
        s.chat.stop();
        expect(options?.signal?.aborted).toBe(true);
        return { ok: true, text: 'Caw!' };
      });

      expect(await s.chat.send('hi')).toEqual({ ok: false, problem: 'stopped' });
      expect(s.chat.history()).toEqual([]);
    });

    it('answers the next message normally after a stop', async () => {
      waitsForStop();
      const reply = s.chat.send('hi');
      await vi.waitFor(() => expect(s.provider.answer).toHaveBeenCalled());
      s.chat.stop();
      await reply;

      expect(await s.chat.send('again')).toEqual({ ok: true, text: 'Caw!' });
      const options = vi.mocked(s.provider.answer).mock.calls[1]?.[1];
      expect(options?.signal?.aborted).toBe(false);
      expect(s.chat.history()).toEqual([
        { role: 'user', content: 'again' },
        { role: 'assistant', content: 'Caw!' },
      ]);
    });

    it('still reports a timeout as a problem, not as a stop', async () => {
      s.world.answers.push({ ok: false, problem: 'timeout' });

      expect(await s.chat.send('hi')).toEqual({ ok: false, problem: 'timeout' });
      expect(s.chat.history()).toEqual([]);
    });
  });

  it('keeps nothing when the model fails, and says why', async () => {
    s.world.answers.push({ ok: false, problem: 'busy' }, { ok: true, text: ' ' });

    expect(await s.chat.send('hi')).toEqual({ ok: false, problem: 'busy' });
    expect(await s.chat.send('hi')).toEqual({ ok: false, problem: 'unavailable' });
    expect(s.chat.history()).toEqual([]);
  });

  it('asks no model while the chat is off or has no model, and ignores empty messages', async () => {
    s.world.enabled = false;
    expect(await s.chat.send('hi')).toEqual({ ok: false, problem: 'off' });
    s.world.enabled = true;
    s.world.problem = 'wrong key';
    expect(await s.chat.send('hi')).toEqual({ ok: false, problem: 'wrong key' });
    s.world.problem = undefined;
    s.world.aiOff = true;
    expect(await s.chat.send('hi')).toEqual({ ok: false, problem: 'off' });
    s.world.aiOff = false;
    expect(await s.chat.send('   ')).toEqual({ ok: false, problem: 'unavailable' });

    expect(s.provider.answer).not.toHaveBeenCalled();
  });

  it('starts afresh after a quiet spell', async () => {
    await s.chat.send('hi');
    s.world.now += CONVERSATION_IDLE_MS + MINUTE;

    expect(s.chat.history()).toEqual([]);
  });

  describe('the present moment', () => {
    const last = () => dataOf(s.prompts.at(-1) as Prompt);

    it('tells how long ago the last chat was, only with a new chat’s first message', async () => {
      await s.chat.send('hi');
      expect(last()).toHaveProperty('now');
      expect(last()).not.toHaveProperty('lastChat');

      s.world.now += 3 * DAY;
      await s.chat.send('back again');
      expect(last().lastChat).toBe('3 days ago');

      await s.chat.send('and more');
      expect(last()).not.toHaveProperty('lastChat');
    });

    it('still knows it once the old messages are gone', async () => {
      s.memory.saveSummary(s.memory.addMessage('user', 'old', 0), 'Talked about ravens.');
      s.memory.prune(100 * DAY, MESSAGE_RETENTION_DAYS);
      s.world.now = 100 * DAY;

      await s.chat.send('hi');

      expect(last().lastChat).toBe('100 days ago');
    });

    it('says nothing of a last chat after "Forget everything"', async () => {
      await s.chat.send('hi');
      s.memory.forgetEverything();
      s.world.now += DAY;

      await s.chat.send('hi again');

      expect(last()).not.toHaveProperty('lastChat');
    });

    it('passes on what Mocha is doing and what it said, as given', async () => {
      s.moment = { doing: 'break', tired: true, saidLately: ['A fine lamp.'] };

      await s.chat.send('what did you mean?');

      expect(last()).toMatchObject({
        youAreDoing: 'on a break with the user',
        youAreTired: true,
        youSaidLately: ['A fine lamp.'],
      });
    });
  });

  describe('a new chat', () => {
    it('starts afresh without deleting the old one, which is summed up soon', async () => {
      await s.chat.send('I started learning Rust');
      expect(s.chat.newChat()).toBe(true);

      expect(s.chat.history()).toEqual([]);
      await s.chat.send('hello again');
      expect(s.prompts[1]?.turns.map((turn) => turn.content)).toEqual(['hello again']);
      s.world.answers.push({
        ok: true,
        text: '{"summary": "We talked about Rust.", "remember": ["Is learning Rust"]}',
      });

      expect(await s.chat.tidy()).toEqual(['Is learning Rust']);
      expect(s.memory.summaries(1)).toEqual(['We talked about Rust.']);
    });

    it('says so when there was no chat to end', () => {
      expect(s.chat.newChat()).toBe(false);
    });

    it('stops an answer on its way and keeps it in neither chat', async () => {
      await s.chat.send('first');
      vi.mocked(s.provider.answer).mockImplementationOnce(async (_prompt, options) => {
        await new Promise<void>((resolve) =>
          options?.signal?.addEventListener('abort', () => resolve()),
        );
        return { ok: true, text: 'late answer' };
      });
      const late = s.chat.send('second');
      await vi.waitFor(() => expect(s.provider.answer).toHaveBeenCalledTimes(2));

      expect(s.chat.newChat()).toBe(true);

      expect(await late).toEqual({ ok: false, problem: 'stopped' });
      expect(s.chat.history()).toEqual([]);
      expect(s.memory.toSummarize(s.world.now, 5)).toHaveLength(1);
    });
  });

  describe('past chats', () => {
    it('lists them, and deletes an old one but never the open one', async () => {
      await s.chat.send('I started learning Rust');
      s.chat.newChat();
      await s.chat.send('hello again');

      const [open, old] = s.chat.pastChats();
      expect(open).toMatchObject({ open: true, opening: 'hello again' });
      expect(old).toMatchObject({ open: false, opening: 'I started learning Rust' });

      expect(s.chat.deleteChat(open?.id ?? 0)).toBe('open');
      expect(s.chat.deleteChat(old?.id ?? 0)).toBe('deleted');
      expect(s.chat.pastChats()).toHaveLength(1);
      expect(s.chat.history()).toHaveLength(2);
    });
  });

  describe('tidy', () => {
    it('sums up ended conversations and remembers what Mocha learned', async () => {
      await s.chat.send('I started learning Rust');
      s.world.now += CONVERSATION_IDLE_MS + MINUTE;
      s.world.answers.push({
        ok: true,
        text: '{"summary": "We talked about Rust.", "remember": ["Is learning Rust", "Password is x"]}',
      });

      expect(await s.chat.tidy()).toEqual(['Is learning Rust']);
      expect(s.memory.summaries(1)).toEqual(['We talked about Rust.']);
      expect(s.memory.memories().map(({ text }) => text)).toEqual(['Is learning Rust']);
      expect(await s.chat.tidy()).toEqual([]);
    });

    describe('the profile', () => {
      const answer = (profile: unknown) =>
        JSON.stringify({ summary: 'We talked.', remember: ['Is learning Rust'], profile });
      const talk = async () => {
        await s.chat.send('I like ravens, call me Jane');
        s.world.now += CONVERSATION_IDLE_MS + MINUTE;
      };

      it('is built from the same answer as the summary, after filtering', async () => {
        await talk();
        s.world.answers.push({
          ok: true,
          text: answer({
            addressAs: 'Jane',
            interests: ['Ravens', 'Has a girlfriend', 'Kanser tedavisi'],
            currentProjects: ['A desktop pet'],
            dislikes: [7],
          }),
        });

        await s.chat.tidy();

        const saved = s.profile.get();
        expect(saved.addressAs).toMatchObject({ id: 'id1', value: 'Jane', source: 'chat' });
        expect(saved.interests.map(({ value }) => value)).toEqual(['Ravens']);
        expect(saved.currentProjects.map(({ value }) => value)).toEqual(['A desktop pet']);
        expect(saved.dislikes).toEqual([]);
        expect(vi.mocked(s.provider.answer).mock.calls.at(-1)?.[0].turns[0]?.content).toContain(
          '"profile"',
        );
      });

      it.each([
        ['junk', 'junk'],
        ['a number', 7],
        ['null', null],
        ['missing', undefined],
        ['broken lists', { interests: 'x', addressAs: {} }],
      ])('costs nothing when it is %s', async (_name, junk) => {
        await talk();
        s.world.answers.push({ ok: true, text: answer(junk) });

        expect(await s.chat.tidy()).toEqual(['Is learning Rust']);

        expect(s.memory.summaries(1)).toEqual(['We talked.']);
        expect(s.profile.get().interests).toEqual([]);
      });

      it('keeps what the user pinned and never sets a pin', async () => {
        s.profile.save(
          {
            addressAs: { id: 'p', value: 'Boss', source: 'chat', updatedAt: 1, pinned: true },
            interests: [],
            currentProjects: [],
            dislikes: [],
          },
          1,
        );
        await talk();
        s.world.answers.push({
          ok: true,
          text: answer({
            addressAs: 'Jane',
            interests: [{ value: 'Ravens', pinned: true }, 'Tea'],
          }),
        });

        await s.chat.tidy();

        const saved = s.profile.get();
        expect(saved.addressAs?.value).toBe('Boss');
        expect(saved.interests.map(({ value, pinned }) => [value, pinned])).toEqual([
          ['Tea', undefined],
        ]);
      });

      it('gives each new item its own random id when nothing says otherwise', async () => {
        await talk();
        s.world.answers.push({ ok: true, text: answer({ interests: ['Ravens', 'Tea'] }) });
        const chat = createChatService({
          memory: s.memory,
          profile: s.profile,
          enabled: () => true,
          provider: () => s.provider,
          context: () => ({}),
          now: () => s.world.now,
        });

        await chat.tidy();

        const ids = s.profile.get().interests.map(({ id }) => id);
        expect(new Set(ids).size).toBe(2);
        expect(ids.every((id) => id.length >= 16)).toBe(true);
      });

      describe('a deleted item', () => {
        const deleteRavens = () => {
          const access = createProfileAccess({
            profile: s.profile,
            building: () => true,
            now: () => s.world.now,
          });
          const id = s.profile.get().interests.find(({ value }) => value === 'Ravens')?.id;
          expect(access.remove(id ?? 'missing')).toMatchObject({ ok: true });
        };

        it('does not come back when a later summary proposes it again', async () => {
          await talk();
          s.world.answers.push({ ok: true, text: answer({ interests: ['Ravens', 'Tea'] }) });
          await s.chat.tidy();
          deleteRavens();
          expect(s.profile.get().interests.map(({ value }) => value)).toEqual(['Tea']);

          await talk();
          s.world.answers.push({
            ok: true,
            text: answer({ addressAs: 'Jane', interests: ['  RAVENS ', 'Pixel art'] }),
          });
          await s.chat.tidy();

          const saved = s.profile.get();
          expect(saved.interests.map(({ value }) => value)).toEqual(['Tea', 'Pixel art']);
          expect(saved.addressAs?.value).toBe('Jane');
        });

        it('also blocks a proposal that has all the words of the deleted value', async () => {
          await talk();
          s.world.answers.push({ ok: true, text: answer({ interests: ['Ravens', 'Tea'] }) });
          await s.chat.tidy();
          deleteRavens();
          await talk();
          s.world.answers.push({
            ok: true,
            text: answer({ interests: ['Loves ravens', 'Watching ravens', 'Crows'] }),
          });
          await s.chat.tidy();
          expect(s.profile.get().interests.map(({ value }) => value)).toEqual(['Tea', 'Crows']);
        });

        it('still lets the summary and the memories through', async () => {
          await talk();
          s.world.answers.push({ ok: true, text: answer({ interests: ['Ravens'] }) });
          await s.chat.tidy();
          deleteRavens();
          await talk();
          s.world.answers.push({ ok: true, text: answer({ interests: ['ravens'] }) });

          expect(await s.chat.tidy()).toEqual(['Is learning Rust']);
          expect(s.profile.get().interests).toEqual([]);
        });

        it('is allowed back after Clear profile', async () => {
          await talk();
          s.world.answers.push({ ok: true, text: answer({ interests: ['Ravens'] }) });
          await s.chat.tidy();
          deleteRavens();
          s.profile.clear();
          await talk();
          s.world.answers.push({ ok: true, text: answer({ interests: ['Ravens'] }) });
          await s.chat.tidy();
          expect(s.profile.get().interests.map(({ value }) => value)).toEqual(['Ravens']);
        });

        describe('the work rhythm', () => {
          const days = [60, 60, 60].map((minutesWorked) => ({
            day: 'Mon',
            minutesWorked,
            breaksTaken: 2,
            longestWorkWithoutBreakMinutes: 40,
          }));
          const access = () =>
            createProfileAccess({
              profile: s.profile,
              building: () => true,
              now: () => s.world.now,
            });
          const deleteRhythm = async () => {
            s.week = days;
            await s.chat.tidy();
            const id = s.profile.get().workRhythm?.id;
            expect(access().remove(id ?? 'missing')).toMatchObject({ ok: true });
            expect(s.profile.get().workRhythm).toBeUndefined();
          };

          it('is not worked out again once deleted, in tidy or in the prompt', async () => {
            await deleteRhythm();
            s.world.now += MINUTE;

            await s.chat.tidy();
            await s.chat.send('hi');

            expect(s.profile.get().workRhythm).toBeUndefined();
            expect(JSON.stringify(dataOf(s.prompts.at(-1) as Prompt))).not.toContain('min before');
          });

          it('comes back after Clear profile', async () => {
            await deleteRhythm();
            access().clear();
            await s.chat.tidy();
            expect(s.profile.get().workRhythm?.value).toMatch(/min before a break/);
          });
        });

        it('never reaches the prompt', async () => {
          await talk();
          s.world.answers.push({ ok: true, text: answer({ interests: ['Ravens', 'Tea'] }) });
          await s.chat.tidy();
          deleteRavens();
          await s.chat.send('hello again');
          const prompt = s.prompts.at(-1) as Prompt;
          expect(prompt.system).not.toMatch(/ravens/i);
          expect(prompt.system).not.toMatch(/forgotten/i);
        });
      });

      it('is not built while the chat is off', async () => {
        await talk();
        s.world.enabled = false;
        s.world.answers.push({ ok: true, text: answer({ interests: ['Ravens'] }) });

        await s.chat.tidy();

        expect(s.profile.get().interests).toEqual([]);
        expect(s.memory.toSummarize(s.world.now, 5)).toHaveLength(1);
      });

      it('is not touched when no model could be asked', async () => {
        await talk();
        s.world.aiOff = true;
        await s.chat.tidy();
        expect(s.profile.get()).toEqual({ interests: [], currentProjects: [], dislikes: [] });
      });

      it('gets how the user works from the week, once, with no model', async () => {
        s.week = [60, 60, 60].map((minutesWorked) => ({
          day: 'Mon',
          minutesWorked,
          breaksTaken: 2,
          longestWorkWithoutBreakMinutes: 40,
        }));
        const asked = vi.mocked(s.provider.answer).mock.calls.length;

        await s.chat.tidy();
        const first = s.db.prepare('SELECT updated_at AS at FROM profile').get();
        s.world.now += MINUTE;
        await s.chat.tidy();

        expect(s.profile.get().workRhythm).toMatchObject({
          value: 'Usually works about 30 min before a break',
          source: 'activity',
        });
        expect(s.db.prepare('SELECT updated_at AS at FROM profile').get()).toEqual(first);
        expect(vi.mocked(s.provider.answer).mock.calls.length).toBe(asked);
      });

      it('has no work rhythm without three days of numbers', async () => {
        s.week = [
          { day: 'Mon', minutesWorked: 60, breaksTaken: 1, longestWorkWithoutBreakMinutes: 40 },
        ];
        await s.chat.tidy();
        expect(s.profile.get().workRhythm).toBeUndefined();
        expect(s.db.prepare('SELECT count(*) AS n FROM profile').get()).toEqual({ n: 0 });
      });
    });

    it('tries a failed summary again later', async () => {
      await s.chat.send('hi');
      s.world.now += CONVERSATION_IDLE_MS + MINUTE;
      s.world.answers.push({ ok: true, text: 'not JSON' }, { ok: false, problem: 'busy' });

      expect(await s.chat.tidy()).toEqual([]);
      expect(await s.chat.tidy()).toEqual([]);
      expect(s.memory.toSummarize(s.world.now, 5)).toHaveLength(1);
    });

    it('sums up only the newest turns of a long chat, so the prompt fits a local model', async () => {
      const long = 'Öğrendiklerimizi düşünüyorum. '.repeat(30);
      for (let n = 0; n < 40; n++) s.memory.addMessage('user', `turn-${n} ${long}`, s.world.now);
      s.world.now += CONVERSATION_IDLE_MS + MINUTE;

      await s.chat.tidy();

      const prompt = s.prompts[0] as Prompt;
      const sent = [prompt.system, ...prompt.turns.map((turn) => turn.content)].join('');
      expect(sent).toContain('turn-39 ');
      expect(sent).not.toContain('turn-0 ');
      // Two characters a token is a cautious figure for Turkish.
      expect(sent.length / 2 + prompt.maxTokens).toBeLessThanOrEqual(OLLAMA_CONTEXT_TOKENS);
    });

    it('sends nothing to a model while the chat is off, and still drops old messages', async () => {
      await s.chat.send('an old message');
      s.world.enabled = false;
      s.world.now += (MESSAGE_RETENTION_DAYS + 1) * DAY;
      const asked = vi.mocked(s.provider.answer).mock.calls.length;

      expect(await s.chat.tidy()).toEqual([]);
      expect(vi.mocked(s.provider.answer).mock.calls.length).toBe(asked);
      expect(s.db.prepare('SELECT count(*) AS n FROM messages').get()?.['n']).toBe(0);
    });
  });
});

describe('recentPages', () => {
  const visits = [
    { until: 10 * MINUTE, kind: 'video' as const, site: 'youtube.com', title: 'Ravens' },
    { until: 4 * MINUTE, kind: 'code' as const, site: 'github.com' },
  ];

  it('gives each page with only what the user allows now, in minutes ago', () => {
    const kindAndTitle = { ...NO_BROWSER_CAPABILITIES, kind: true, title: true };

    expect(recentPages(visits, kindAndTitle, 10 * MINUTE)).toEqual([
      { minutesAgo: 0, kind: 'video', title: 'Ravens' },
      { minutesAgo: 6, kind: 'code' },
    ]);
  });

  it('passes the site when that is allowed', () => {
    expect(recentPages(visits, { ...NO_BROWSER_CAPABILITIES, site: true }, 10 * MINUTE)).toEqual([
      { minutesAgo: 0, site: 'youtube.com' },
      { minutesAgo: 6, site: 'github.com' },
    ]);
  });

  it('says what a page is about only while the user lets Mocha read pages', () => {
    const read = [{ until: 0, kind: 'docs' as const, about: 'A chapter on lifetimes.' }];
    const kind = { ...NO_BROWSER_CAPABILITIES, kind: true };

    expect(recentPages(read, { ...kind, pageContent: true }, 0)).toEqual([
      { minutesAgo: 0, kind: 'docs', about: 'A chapter on lifetimes.' },
    ]);
    expect(recentPages(read, kind, 0)).toEqual([{ minutesAgo: 0, kind: 'docs' }]);
  });

  it('drops pages with nothing left to tell', () => {
    expect(recentPages(visits, NO_BROWSER_CAPABILITIES, 10 * MINUTE)).toEqual([]);
    expect(recentPages([{ until: 0 }], { ...NO_BROWSER_CAPABILITIES, kind: true }, 0)).toEqual([]);
  });
});

describe('toPastChat', () => {
  it('turns what is missing into null for the Tower', () => {
    expect(
      toPastChat({
        id: 1,
        startedAt: 5,
        endedAt: undefined,
        open: true,
        summary: undefined,
        turns: 2,
        opening: undefined,
      }),
    ).toEqual({
      id: 1,
      startedAt: 5,
      endedAt: null,
      open: true,
      summary: null,
      turns: 2,
      opening: null,
    });
  });

  it('keeps what is there', () => {
    expect(
      toPastChat({
        id: 2,
        startedAt: 5,
        endedAt: 9,
        open: false,
        summary: 'About Rust.',
        turns: 0,
        opening: 'hi',
      }),
    ).toEqual({
      id: 2,
      startedAt: 5,
      endedAt: 9,
      open: false,
      summary: 'About Rust.',
      turns: 0,
      opening: 'hi',
    });
  });
});

describe('answering a remark', () => {
  let s: ReturnType<typeof setup>;
  const LINE = 'A fine lamp.';
  beforeEach(() => {
    s = setup();
    s.said.add(LINE);
    s.said.choose();
    s.moment = { doing: 'focus', tired: false, saidLately: [LINE] };
  });
  const entries = () => s.chat.history().map(toChatEntry);
  const noop = () => {};

  it('shows the line at the end of the chat, marked', () => {
    expect(entries()).toEqual([{ from: 'mocha', text: LINE, remark: true }]);
  });

  it('quotes it as data when it opens the chat, once', async () => {
    await s.chat.send('Which lamp?', noop);

    const prompt = s.prompts[0] as Prompt;
    expect(prompt.turns).toEqual([{ role: 'user', content: 'Which lamp?' }]);
    expect(dataOf(prompt).youSaidFirst).toEqual([LINE]);
    expect(prompt.system.split(LINE)).toHaveLength(2);
  });

  it('is a turn of its own when the chat already runs', async () => {
    s.said.drop();
    await s.chat.send('Hi', noop);
    s.said.choose();

    await s.chat.send('Which lamp?', noop);

    const prompt = s.prompts[1] as Prompt;
    expect(prompt.turns.map(({ content }) => content)).toEqual(['Hi', 'Caw!', LINE, 'Which lamp?']);
    expect(dataOf(prompt)).not.toHaveProperty('youSaidFirst');
    expect(prompt.system).not.toContain(LINE);
  });

  it('is done with once answered', async () => {
    await s.chat.send('Which lamp?', noop);

    expect(s.said.pending()).toBeUndefined();
    expect(s.said.canAnswer()).toBe(false);
    expect(entries()).toEqual([
      { from: 'mocha', text: LINE },
      { from: 'user', text: 'Which lamp?' },
      { from: 'mocha', text: 'Caw!' },
    ]);
  });

  it('keeps waiting when the answer fails', async () => {
    s.world.answers.push({ ok: false, problem: 'not running' });

    await s.chat.send('Which lamp?', noop);

    expect(s.said.pending()).toBe(LINE);
  });

  it('is let go when the reply comes after half an hour, and not sent', async () => {
    const forgot = vi.fn();
    s.said.onForgot(forgot);
    s.world.now += SAID_LATELY_MS;

    await s.chat.send('Which lamp?', noop);

    expect(forgot).toHaveBeenCalledOnce();
    const prompt = s.prompts[0] as Prompt;
    expect(prompt.turns).toEqual([{ role: 'user', content: 'Which lamp?' }]);
    expect(dataOf(prompt)).not.toHaveProperty('youSaidFirst');
  });

  it('is let go by a new chat', () => {
    s.chat.newChat();

    expect(s.said.pending()).toBeUndefined();
    expect(entries()).toEqual([]);
  });

  const saved = () => s.db.prepare('SELECT role, text FROM messages ORDER BY id').all();
  const rows = (...turns: [string, string][]) => turns.map(([role, text]) => ({ role, text }));

  it('saves it before the message and the answer of a new chat', async () => {
    await s.chat.send('Which lamp?', noop);

    expect(saved()).toEqual(rows(['mocha', LINE], ['user', 'Which lamp?'], ['mocha', 'Caw!']));
    expect(s.db.prepare('SELECT count(*) AS n FROM conversations').get()).toEqual({ n: 1 });
  });

  it('saves it in its place in a chat that runs', async () => {
    s.said.drop();
    await s.chat.send('Hi', noop);
    s.said.choose();

    await s.chat.send('Which lamp?', noop);

    expect(saved()).toEqual(
      rows(
        ['user', 'Hi'],
        ['mocha', 'Caw!'],
        ['mocha', LINE],
        ['user', 'Which lamp?'],
        ['mocha', 'Caw!'],
      ),
    );
    expect(s.db.prepare('SELECT count(*) AS n FROM conversations').get()).toEqual({ n: 1 });
  });

  it.each<[string, AiResult]>([
    ['the answer fails', { ok: false, problem: 'not running' }],
    ['the answer is empty', { ok: true, text: '   ' }],
  ])('saves nothing when %s, and once after Retry', async (_name, result) => {
    s.world.answers.push(result);
    await s.chat.send('Which lamp?', noop);
    expect(saved()).toEqual([]);

    await s.chat.send('Which lamp?', noop);
    await s.chat.send('Thanks', noop);

    expect(saved().filter((row) => row['text'] === LINE)).toHaveLength(1);
  });

  it('saves nothing when the answer is stopped', async () => {
    const reply = s.chat.send('Which lamp?', noop);
    s.chat.stop();

    expect(await reply).toEqual({ ok: false, problem: 'stopped' });
    expect(saved()).toEqual([]);
    expect(s.said.pending()).toBe(LINE);
  });

  it('saves the words the model saw', async () => {
    s.said.drop();
    s.said.add('  A\t\tfine   lamp. ');
    s.said.choose();

    await s.chat.send('Yes', noop);

    const sent = dataOf(s.prompts[0] as Prompt).youSaidFirst[0];
    expect(saved()[0]).toEqual({ role: 'mocha', text: sent });
    expect(sent).toBe('A fine lamp.');
    expect(s.said.pending()).toBeUndefined();
  });

  it('still saves it when it grows too old while the answer is written', async () => {
    const reply = s.chat.send('Which lamp?', noop);
    s.world.now += SAID_LATELY_MS;
    s.said.expire();

    await reply;

    expect(saved()[0]).toEqual({ role: 'mocha', text: LINE });
  });

  it('never saves a line nobody answered', async () => {
    s.said.drop();

    await s.chat.send('Hi', noop);

    expect(saved()).toEqual(rows(['user', 'Hi'], ['mocha', 'Caw!']));
  });

  it('gives it to the model once from then on', async () => {
    await s.chat.send('Which lamp?', noop);

    await s.chat.send('Tell me more', noop);

    const prompt = s.prompts[1] as Prompt;
    expect(dataOf(prompt).youSaidFirst).toEqual([LINE]);
    expect(dataOf(prompt)).not.toHaveProperty('youSaidLately');
    expect(prompt.system.split(LINE)).toHaveLength(2);
    expect(entries().filter(({ text }) => text === LINE)).toHaveLength(1);
  });

  it('goes with its chat, and with Forget everything', async () => {
    await s.chat.send('Which lamp?', noop);
    s.chat.newChat();
    const [past] = s.chat.pastChats();
    expect(s.chat.deleteChat(past?.id ?? 0)).toBe('deleted');
    expect(saved()).toEqual([]);

    s.said.add(LINE);
    s.said.choose();
    await s.chat.send('Which lamp?', noop);
    s.memory.forgetEverything();

    expect(saved()).toEqual([]);
  });

  it.each([
    ['opens', false],
    ['is inside', true],
  ])('is left out of the summary when it %s the chat', async (_name, running) => {
    const remark = '“Folding a paper boat”? Scoot over.';
    s.said.drop();
    if (running) await s.chat.send('Hi Mocha', noop);
    s.said.add(remark);
    s.said.choose();
    await s.chat.send('I am Jane, and I like it', noop);
    s.world.now += CONVERSATION_IDLE_MS + MINUTE;
    s.world.answers.push({ ok: true, text: '{"summary": "Jane said hello.", "remember": []}' });

    await s.chat.tidy();

    const summed = s.prompts.at(-1) as Prompt;
    expect(summed.system).not.toContain('paper boat');
    expect(dataOf(summed).conversation.map(({ text }: { text: string }) => text)).toEqual([
      ...(running ? ['Hi Mocha', 'Caw!'] : []),
      'I am Jane, and I like it',
      'Caw!',
    ]);
  });

  it('says when an answer starts and when it is done', async () => {
    const seen: boolean[] = [];
    s.heard = () => seen.push(s.chat.answering());

    await s.chat.send('Which lamp?', noop);

    expect(seen).toEqual([true, false]);
  });
});
