import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../shared/preferences.ts';
import { createSettingsStore, type SettingsFiles } from './settings-store.ts';

const PATH = '/user-data/settings.json';

/** An in-memory file system that records the order of operations. */
function memoryFiles(initial?: string) {
  const disk = new Map<string, string>();
  if (initial !== undefined) disk.set(PATH, initial);
  const log: string[] = [];
  const files: SettingsFiles = {
    read: async (path) => {
      const content = disk.get(path);
      if (content === undefined) {
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
      }
      return content;
    },
    write: async (path, data) => {
      log.push(`write ${path}`);
      disk.set(path, data);
    },
    rename: async (from, to) => {
      log.push(`rename ${from} -> ${to}`);
      disk.set(to, disk.get(from) ?? '');
      disk.delete(from);
    },
  };
  return { files, disk, log };
}

describe('createSettingsStore', () => {
  const logger = { warn: vi.fn() };

  beforeEach(() => {
    logger.warn.mockClear();
  });

  describe('load', () => {
    it('reads a valid file', async () => {
      const { files } = memoryFiles('{"overlayPosition":{"x":10,"y":-20}}');

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({
        overlayPosition: { x: 10, y: -20 },
      });
    });

    it('reads valid preferences', async () => {
      const { files } = memoryFiles(JSON.stringify({ preferences: DEFAULT_PREFERENCES }));

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({
        preferences: DEFAULT_PREFERENCES,
      });
    });

    it('reads a saved local model as it was chosen', async () => {
      const { files } = memoryFiles('{"ai":{"provider":"local","localModel":"qwen3.5:9b"}}');

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toMatchObject({
        ai: { localModel: 'qwen3.5:9b' },
      });
    });

    it.each([
      ['claude-sonnet-5-5', 'claude-sonnet-5-6'],
      ['claude-sonnet-5-6', 'claude-sonnet-5-6'],
      ['claude-1', 'claude-haiku-5-5'],
    ])('reads a saved Claude model %s as %s', async (saved, claudeModel) => {
      const { files } = memoryFiles(JSON.stringify({ ai: { claudeModel: saved } }));

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toMatchObject({
        ai: { claudeModel },
      });
    });

    describe('the chat week switch (ADR-0013)', () => {
      const load = async (features: unknown) => {
        const { files } = memoryFiles(JSON.stringify({ ai: { provider: 'local', features } }));
        return (await createSettingsStore(PATH, files, logger).load()).ai?.features;
      };

      it('stays off in a file written before the switch existed', async () => {
        await expect(load({ chat: true, chatBrowsing: true })).resolves.toMatchObject({
          chat: true,
          chatBrowsing: true,
          chatWeek: false,
        });
      });

      it('reads it when it is on', async () => {
        await expect(load({ chat: true, chatWeek: true })).resolves.toMatchObject({
          chatWeek: true,
        });
      });

      it('treats junk as off and keeps the other switches', async () => {
        await expect(load({ chat: true, chatWeek: 'yes' })).resolves.toMatchObject({
          chat: true,
          chatWeek: false,
        });
        await expect(load('junk')).resolves.toMatchObject({ chat: false, chatWeek: false });
      });
    });

    it('drops only invalid preferences and keeps the rest', async () => {
      const { files } = memoryFiles(
        JSON.stringify({
          overlayPosition: { x: 1, y: 2 },
          preferences: { ...DEFAULT_PREFERENCES, workMinutes: 1_000 },
        }),
      );

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({
        overlayPosition: { x: 1, y: 2 },
      });
    });

    it('reads what Mocha wears for each look, dropping ids this version does not know', async () => {
      const { files } = memoryFiles(
        JSON.stringify({
          accessories: { baby: { neck: 'redScarf', hat: 'crown' }, adult: { neck: 'redScarf' } },
          overlayPosition: { x: 1, y: 2 },
        }),
      );

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({
        accessories: {
          baby: { neck: 'redScarf', hat: null },
          adult: { neck: 'redScarf', hat: null },
        },
        overlayPosition: { x: 1, y: 2 },
      });
    });

    it('reads which look Mocha has, and drops a name that is not one', async () => {
      const adult = memoryFiles(JSON.stringify({ look: 'adult' }));
      const odd = memoryFiles(JSON.stringify({ look: '../adult', sounds: true }));

      await expect(createSettingsStore(PATH, adult.files, logger).load()).resolves.toEqual({
        look: 'adult',
      });
      await expect(createSettingsStore(PATH, odd.files, logger).load()).resolves.toEqual({
        sounds: true,
      });
    });

    describe('a file from before the looks', () => {
      it('moves the old accessories to Baby and leaves the look unset', async () => {
        const { files } = memoryFiles(
          JSON.stringify({
            look: { neck: 'redScarf', hat: 'crown' },
            overlayPosition: { x: 1, y: 2 },
          }),
        );

        await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({
          accessories: { baby: { neck: 'redScarf', hat: null } },
          overlayPosition: { x: 1, y: 2 },
        });
      });

      it('writes the new shape when it saves, so the old one is gone', async () => {
        const { files, disk } = memoryFiles(
          JSON.stringify({ look: { neck: 'redScarf', hat: null } }),
        );
        const store = createSettingsStore(PATH, files, logger);
        await store.load();

        await store.update({ look: 'baby' });

        expect(JSON.parse(disk.get(PATH) ?? '')).toEqual({
          look: 'baby',
          accessories: { baby: { neck: 'redScarf', hat: null } },
        });
      });

      it('reads a file already in the new shape unchanged', async () => {
        const { files } = memoryFiles(
          JSON.stringify({ look: 'baby', accessories: { baby: { neck: null, hat: null } } }),
        );

        await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({
          look: 'baby',
          accessories: { baby: { neck: null, hat: null } },
        });
      });

      it('falls back to defaults for a broken file, as before', async () => {
        const broken = memoryFiles('{"look":{"neck":');
        const notObject = memoryFiles('["look"]');

        await expect(createSettingsStore(PATH, broken.files, logger).load()).resolves.toEqual({});
        await expect(createSettingsStore(PATH, notObject.files, logger).load()).resolves.toEqual(
          {},
        );
      });
    });

    it('reads what stands in the room, with a missing slot as empty', async () => {
      const { files } = memoryFiles(
        JSON.stringify({ room: { shelf: 'crystalBall', wall: 'poster', floor: 'fern' } }),
      );

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({
        room: { shelf: 'crystalBall', wall: null, floor: 'fern', sill: null },
      });
    });

    it('reads whether sounds are on, and drops anything but a boolean', async () => {
      const on = memoryFiles(JSON.stringify({ sounds: true }));
      const odd = memoryFiles(JSON.stringify({ sounds: 'loud', overlayPosition: { x: 1, y: 2 } }));

      await expect(createSettingsStore(PATH, on.files, logger).load()).resolves.toEqual({
        sounds: true,
      });
      await expect(createSettingsStore(PATH, odd.files, logger).load()).resolves.toEqual({
        overlayPosition: { x: 1, y: 2 },
      });
    });

    it('reads whether Mocha changes perch and its home, and drops anything else', async () => {
      const on = memoryFiles(JSON.stringify({ perch: true, perchHome: { x: 5, y: 6 } }));
      const odd = memoryFiles(
        JSON.stringify({
          perch: 'yes',
          perchHome: { x: 1.5, y: 'a' },
          overlayPosition: { x: 1, y: 2 },
        }),
      );

      await expect(createSettingsStore(PATH, on.files, logger).load()).resolves.toEqual({
        perch: true,
        perchHome: { x: 5, y: 6 },
      });
      await expect(createSettingsStore(PATH, odd.files, logger).load()).resolves.toEqual({
        overlayPosition: { x: 1, y: 2 },
      });
    });

    it('reads until when Mocha is hushed, and drops anything but a time', async () => {
      const hushed = memoryFiles(JSON.stringify({ hushedUntil: 1_800_000_000_000 }));
      const odd = memoryFiles(JSON.stringify({ hushedUntil: 'forever' }));

      await expect(createSettingsStore(PATH, hushed.files, logger).load()).resolves.toEqual({
        hushedUntil: 1_800_000_000_000,
      });
      await expect(createSettingsStore(PATH, odd.files, logger).load()).resolves.toEqual({});
    });

    it('reads which week’s insight the user heard of, and drops anything else', async () => {
      const heard = memoryFiles(JSON.stringify({ insightNewsWeek: 1_795_000_000_000 }));
      const odd = memoryFiles(JSON.stringify({ insightNewsWeek: -1 }));

      await expect(createSettingsStore(PATH, heard.files, logger).load()).resolves.toEqual({
        insightNewsWeek: 1_795_000_000_000,
      });
      await expect(createSettingsStore(PATH, odd.files, logger).load()).resolves.toEqual({});
    });

    it('reads the browser companion, with unknown or broken parts off', async () => {
      const { files } = memoryFiles(
        JSON.stringify({
          browser: {
            allowed: true,
            token: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
            port: 47213,
            capabilities: { kind: true, title: 'yes', hacked: true },
          },
        }),
      );

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({
        browser: {
          allowed: true,
          token: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
          port: 47213,
          capabilities: {
            kind: true,
            site: false,
            title: false,
            talk: false,
            nudge: false,
            browserActivity: false,
            pageActivity: false,
            pageContent: false,
          },
        },
      });
    });

    it('drops a token that is not a pairing token', async () => {
      const { files } = memoryFiles(
        JSON.stringify({ browser: { allowed: true, token: 'short', capabilities: {} } }),
      );

      const loaded = await createSettingsStore(PATH, files, logger).load();
      expect(loaded.browser?.token).toBeUndefined();
      expect(loaded.browser?.allowed).toBe(true);
    });

    it('drops a look name it does not know and keeps the rest', async () => {
      const { files } = memoryFiles(
        JSON.stringify({ look: 'fancy', overlayPosition: { x: 1, y: 2 } }),
      );

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({
        overlayPosition: { x: 1, y: 2 },
      });
    });

    it('starts with defaults when there is no file yet, without a warning', async () => {
      const { files } = memoryFiles();

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({});
      expect(logger.warn).not.toHaveBeenCalled();
    });

    it.each([
      ['broken JSON', '{"overlayPosition":'],
      ['a wrong type', '{"overlayPosition":{"x":"left","y":0}}'],
      ['a fractional coordinate', '{"overlayPosition":{"x":1.5,"y":0}}'],
      ['an absurd coordinate', '{"overlayPosition":{"x":1e12,"y":0}}'],
      ['not an object', '[1,2,3]'],
    ])('falls back to defaults on %s, with a warning', async (_case, content) => {
      const { files } = memoryFiles(content);

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({});
      expect(logger.warn).toHaveBeenCalledOnce();
    });

    it('drops unknown keys, e.g. from a newer version', async () => {
      const { files } = memoryFiles('{"overlayPosition":{"x":1,"y":2},"theme":"dark"}');

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({
        overlayPosition: { x: 1, y: 2 },
      });
    });

    it('warns and uses defaults when the file cannot be read', async () => {
      const { files } = memoryFiles();
      files.read = () => Promise.reject(new Error('EACCES: permission denied'));

      await expect(createSettingsStore(PATH, files, logger).load()).resolves.toEqual({});
      expect(logger.warn).toHaveBeenCalledOnce();
    });
  });

  describe('update', () => {
    it('writes a temporary file and renames it over the real one', async () => {
      const { files, disk, log } = memoryFiles();
      const store = createSettingsStore(PATH, files, logger);

      await store.update({ overlayPosition: { x: 5, y: 6 } });

      expect(log).toEqual([`write ${PATH}.tmp`, `rename ${PATH}.tmp -> ${PATH}`]);
      expect(JSON.parse(disk.get(PATH) ?? '')).toEqual({ overlayPosition: { x: 5, y: 6 } });
      expect(disk.has(`${PATH}.tmp`)).toBe(false);
    });

    it('keeps settings it loaded when saving a change', async () => {
      const { files, disk } = memoryFiles('{"overlayPosition":{"x":1,"y":2}}');
      const store = createSettingsStore(PATH, files, logger);
      await store.load();

      await store.update({});

      expect(JSON.parse(disk.get(PATH) ?? '')).toEqual({ overlayPosition: { x: 1, y: 2 } });
    });

    it('runs saves one after another, the last one winning', async () => {
      const { files, disk, log } = memoryFiles();
      const store = createSettingsStore(PATH, files, logger);

      void store.update({ overlayPosition: { x: 1, y: 1 } });
      await store.update({ overlayPosition: { x: 2, y: 2 } });

      expect(log).toEqual([
        `write ${PATH}.tmp`,
        `rename ${PATH}.tmp -> ${PATH}`,
        `write ${PATH}.tmp`,
        `rename ${PATH}.tmp -> ${PATH}`,
      ]);
      expect(JSON.parse(disk.get(PATH) ?? '')).toEqual({ overlayPosition: { x: 2, y: 2 } });
    });

    it('logs a failed save instead of throwing, and keeps saving afterwards', async () => {
      const { files, disk } = memoryFiles();
      const store = createSettingsStore(PATH, files, logger);
      const write = files.write;
      files.write = () => Promise.reject(new Error('ENOSPC: disk full'));

      await expect(store.update({ overlayPosition: { x: 1, y: 1 } })).resolves.toBeUndefined();
      expect(logger.warn).toHaveBeenCalledOnce();

      files.write = write;
      await store.update({ overlayPosition: { x: 3, y: 3 } });
      expect(JSON.parse(disk.get(PATH) ?? '')).toEqual({ overlayPosition: { x: 3, y: 3 } });
    });
  });
});
