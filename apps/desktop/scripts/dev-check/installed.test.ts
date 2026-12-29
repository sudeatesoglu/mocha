import { describe, expect, it } from 'vitest';
import { INSTALLED_WARNING, installedMochaRunning } from './installed.ts';

describe('installedMochaRunning', () => {
  it('sees the installed app and its helpers', () => {
    const commands = '/usr/bin/other\n/Applications/Mocha.app/Contents/MacOS/Mocha\n';
    expect(installedMochaRunning(commands)).toBe(true);
    expect(
      installedMochaRunning('/Applications/Mocha.app/Contents/Frameworks/Mocha Helper.app/x'),
    ).toBe(true);
  });

  it('does not take a development Electron, or a command that only mentions the app, for it', () => {
    const commands = [
      '/Users/me/repo/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .',
      'grep /Applications/Mocha.app/Contents/MacOS',
      '/Applications/Other.app/Contents/MacOS/Other',
      '',
    ].join('\n');
    expect(installedMochaRunning(commands)).toBe(false);
  });

  it('has a warning that says two Mochas will be on screen', () => {
    expect(INSTALLED_WARNING).toContain('two Mochas will be on screen');
  });
});
