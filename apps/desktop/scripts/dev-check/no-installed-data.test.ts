import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const folder = import.meta.dirname;
const sources = readdirSync(folder).filter(
  (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
);

describe('the dev-check harness', () => {
  it('never names the app data folders, so it cannot reach the installed app', () => {
    expect(sources.length).toBeGreaterThan(0);
    for (const name of sources) {
      expect(readFileSync(join(folder, name), 'utf8'), name).not.toMatch(
        /Application Support|Library\/|homedir/,
      );
    }
  });

  it('is not shipped in the packaged app', () => {
    const builder = readFileSync(join(folder, '../../electron-builder.yml'), 'utf8');
    const files = builder.slice(builder.indexOf('files:'), builder.indexOf('npmRebuild'));
    expect(files).not.toContain('scripts');
  });
});
