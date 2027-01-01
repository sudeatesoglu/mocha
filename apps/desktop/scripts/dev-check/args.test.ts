import { describe, expect, it } from 'vitest';
import { DEFAULT_CHECK_SECONDS, MAX_CHECK_SECONDS, parseArgs } from './args.ts';

describe('parseArgs: start', () => {
  it('starts with nothing set when there are no flags', () => {
    expect(parseArgs(['start'])).toEqual({ kind: 'start', perch: false, sounds: false });
  });

  it('reads --perch alone, and does not take it for a look', () => {
    expect(parseArgs(['start', '--perch'])).toEqual({ kind: 'start', perch: true, sounds: false });
  });

  it('reads --look adult together with --sounds, in any order', () => {
    const expected = { kind: 'start', look: 'adult', perch: false, sounds: true };
    expect(parseArgs(['start', '--look', 'adult', '--sounds'])).toEqual(expected);
    expect(parseArgs(['start', '--sounds', '--look', 'adult'])).toEqual(expected);
  });

  it('reads every flag at once', () => {
    expect(parseArgs(['start', '--look', 'baby', '--perch', '--sounds'])).toEqual({
      kind: 'start',
      look: 'baby',
      perch: true,
      sounds: true,
    });
  });

  it('reads --browser, for a development run only', () => {
    expect(parseArgs(['start', '--browser'])).toEqual({
      kind: 'start',
      perch: false,
      sounds: false,
      browser: true,
    });
    expect(parseArgs(['start-packaged', 'Mocha Smoke.app', '--browser'])).toEqual({
      kind: 'error',
      message: 'unknown argument "--browser"',
    });
  });

  it('reads comment with one folder', () => {
    expect(parseArgs(['comment', '/tmp/mocha-check-a'])).toEqual({
      kind: 'comment',
      folder: '/tmp/mocha-check-a',
    });
    expect(parseArgs(['comment'])).toEqual({ kind: 'error', message: 'comment needs a folder' });
  });

  it('refuses an unknown look', () => {
    expect(parseArgs(['start', '--look', 'raven'])).toEqual({
      kind: 'error',
      message: 'unknown look "raven"',
    });
  });

  it('refuses --look with no value, or with another flag where the value should be', () => {
    const message = '--look needs baby or adult';
    expect(parseArgs(['start', '--look'])).toEqual({ kind: 'error', message });
    expect(parseArgs(['start', '--look', '--perch'])).toEqual({ kind: 'error', message });
  });

  it('refuses an unknown argument', () => {
    expect(parseArgs(['start', '--loud'])).toEqual({
      kind: 'error',
      message: 'unknown argument "--loud"',
    });
  });
});

describe('parseArgs: stop, clean and the rest', () => {
  it.each(['stop', 'clean'] as const)('%s takes one folder', (command) => {
    expect(parseArgs([command, '/tmp/mocha-check-abc'])).toEqual({
      kind: command,
      folder: '/tmp/mocha-check-abc',
    });
  });

  it.each(['stop', 'clean'])('%s with no folder is an error, also with only a flag', (command) => {
    expect(parseArgs([command])).toEqual({ kind: 'error', message: `${command} needs a folder` });
    expect(parseArgs([command, '--perch'])).toEqual({
      kind: 'error',
      message: `${command} needs a folder`,
    });
  });

  it('refuses more than one folder', () => {
    expect(parseArgs(['stop', 'a', 'b'])).toEqual({
      kind: 'error',
      message: 'stop takes one folder',
    });
  });

  it('refuses no command and an unknown one', () => {
    expect(parseArgs([])).toEqual({ kind: 'error', message: 'no command' });
    expect(parseArgs(['dance'])).toEqual({ kind: 'error', message: 'unknown command "dance"' });
  });
});

describe('parseArgs: inject and capture', () => {
  it('reads inject with a folder and a script', () => {
    expect(parseArgs(['inject', '/tmp/mocha-check-a', 'steps.json'])).toEqual({
      kind: 'inject',
      folder: '/tmp/mocha-check-a',
      script: 'steps.json',
    });
  });

  it.each([
    [['inject'], 'inject needs a folder and a script'],
    [['inject', '/tmp/x'], 'inject needs a folder and a script'],
    [['inject', '/tmp/x', 'a.json', 'b.json'], 'inject takes a folder and a script'],
    [['inject', '--look', 'a.json'], 'inject takes a folder and a script'],
    [['inject', '/tmp/x', '--perch'], 'inject takes a folder and a script'],
  ])('refuses %j', (argv, message) => {
    expect(parseArgs(argv)).toEqual({ kind: 'error', message });
  });

  it('reads capture of the comment bubble', () => {
    expect(parseArgs(['capture', '/tmp/x', '--page', 'comment', '--seconds', '20'])).toEqual({
      kind: 'capture',
      folder: '/tmp/x',
      seconds: 20,
      everyMs: 200,
      page: 'comment',
    });
  });

  it('reads capture with its defaults, or with seconds and every in any order', () => {
    expect(parseArgs(['capture', '/tmp/x'])).toEqual({
      kind: 'capture',
      folder: '/tmp/x',
      seconds: 10,
      everyMs: 200,
    });
    expect(parseArgs(['capture', '/tmp/x', '--every', '500', '--seconds', '6'])).toEqual({
      kind: 'capture',
      folder: '/tmp/x',
      seconds: 6,
      everyMs: 500,
    });
  });

  it.each([
    [['capture'], 'capture needs a folder'],
    [['capture', '--seconds', '5'], 'capture needs a folder'],
    [['capture', '/tmp/x', '--loud', '1'], 'unknown argument "--loud"'],
    [['capture', '/tmp/x', '--seconds'], '--seconds needs a number'],
    [['capture', '/tmp/x', '--every', 'fast'], '--every needs a number'],
    [['capture', '/tmp/x', '--page', 'tower'], '--page needs comment'],
    [['capture', '/tmp/x', '--page'], '--page needs comment'],
  ])('refuses %j', (argv, message) => {
    expect(parseArgs(argv)).toEqual({ kind: 'error', message });
  });
});

describe('parseArgs: start-packaged', () => {
  it('takes the app path and the same settings as start', () => {
    expect(parseArgs(['start-packaged', '/tmp/x/Mocha Smoke.app'])).toEqual({
      kind: 'start-packaged',
      app: '/tmp/x/Mocha Smoke.app',
      origin: 'app',
      perch: false,
      sounds: false,
    });
    expect(
      parseArgs(['start-packaged', '/tmp/x/A.app', '--look', 'adult', '--perch', '--sounds']),
    ).toEqual({
      kind: 'start-packaged',
      app: '/tmp/x/A.app',
      origin: 'app',
      look: 'adult',
      perch: true,
      sounds: true,
    });
  });

  it.each([[[]], [['--perch']]])('needs an app path (%j)', (rest) => {
    expect(parseArgs(['start-packaged', ...rest])).toEqual({
      kind: 'error',
      message: 'start-packaged needs an app path',
    });
  });

  it('refuses an unknown argument', () => {
    expect(parseArgs(['start-packaged', '/tmp/x/A.app', '--loud'])).toEqual({
      kind: 'error',
      message: 'unknown argument "--loud"',
    });
  });
});

describe('parseArgs: start-packaged --origin', () => {
  it('takes app or file, in any place after the path', () => {
    expect(parseArgs(['start-packaged', '/a.app', '--origin', 'file', '--perch'])).toEqual({
      kind: 'start-packaged',
      app: '/a.app',
      origin: 'file',
      perch: true,
      sounds: false,
    });
    expect(parseArgs(['start-packaged', '/a.app', '--origin', 'app'])).toMatchObject({
      origin: 'app',
    });
  });

  it.each([[['--origin']], [['--origin', 'web']], [['--origin', '--perch']]])(
    'refuses %j',
    (flags) => {
      expect(parseArgs(['start-packaged', '/a.app', ...flags])).toEqual({
        kind: 'error',
        message: '--origin needs app or file',
      });
    },
  );

  it('is not an argument of start, which has no packaged windows', () => {
    expect(parseArgs(['start', '--origin', 'file'])).toEqual({
      kind: 'error',
      message: 'unknown argument "--origin"',
    });
  });
});

describe('parseArgs: check-packaged', () => {
  it('takes a folder and, optionally, the seconds to watch', () => {
    expect(parseArgs(['check-packaged', '/tmp/run'])).toEqual({
      kind: 'check-packaged',
      folder: '/tmp/run',
      seconds: DEFAULT_CHECK_SECONDS,
    });
    expect(parseArgs(['check-packaged', '/tmp/run', '--seconds', '30'])).toEqual({
      kind: 'check-packaged',
      folder: '/tmp/run',
      seconds: 30,
    });
  });

  it.each([
    [[], 'check-packaged needs a folder'],
    [['--seconds'], 'check-packaged needs a folder'],
    [['/tmp/run', '--every', '5'], 'unknown argument "--every"'],
    [['/tmp/run', '--seconds'], 'unknown argument "--seconds"'],
    [['/tmp/run', '--seconds', '0'], `--seconds must be above 0 and at most ${MAX_CHECK_SECONDS}`],
    [['/tmp/run', '--seconds', 'x'], `--seconds must be above 0 and at most ${MAX_CHECK_SECONDS}`],
    [
      ['/tmp/run', '--seconds', '601'],
      `--seconds must be above 0 and at most ${MAX_CHECK_SECONDS}`,
    ],
  ])('refuses %j', (rest, message) => {
    expect(parseArgs(['check-packaged', ...rest])).toEqual({ kind: 'error', message });
  });
});

describe('parseArgs: scan', () => {
  it('takes one folder', () => {
    expect(parseArgs(['scan', '/tmp/out'])).toEqual({ kind: 'scan', dir: '/tmp/out' });
    expect(parseArgs(['scan', '/tmp/out', '--run', '/tmp/r'])).toEqual({
      kind: 'scan',
      dir: '/tmp/out',
      run: '/tmp/r',
    });
  });

  it.each([
    [[], 'scan needs a folder'],
    [['--x'], 'scan needs a folder'],
    [['/a', '/b'], 'scan takes one folder'],
    [['/a', '--run'], '--run needs a run folder'],
    [['/a', '--run', '--x'], '--run needs a run folder'],
    [['/a', '--run', '/b', '/c'], 'scan takes one folder'],
  ])('refuses %j', (rest, message) => {
    expect(parseArgs(['scan', ...rest])).toEqual({ kind: 'error', message });
  });
});

describe('parseArgs: collect', () => {
  const full = [
    '/tmp/run',
    '/tmp/out',
    '--label',
    'adult',
    '--check',
    '/tmp/c.json',
    '--bundle',
    '/tmp/M.app',
  ];

  it('takes a run folder, an output folder, a look, the check file and the bundle', () => {
    expect(parseArgs(['collect', ...full])).toEqual({
      kind: 'collect',
      folder: '/tmp/run',
      outDir: '/tmp/out',
      label: 'adult',
      check: '/tmp/c.json',
      bundle: '/tmp/M.app',
    });
  });

  it.each([
    [[], 'collect needs a folder and an output folder'],
    [['/tmp/run'], 'collect needs a folder and an output folder'],
    [['--x', '/tmp/out'], 'collect needs a folder and an output folder'],
    [['/tmp/run', '--x'], 'collect needs a folder and an output folder'],
    [['/tmp/run', '/tmp/out', '--loud', 'x'], 'unknown argument "--loud"'],
    [['/tmp/run', '/tmp/out', '--label'], '--label needs a value'],
    [['/tmp/run', '/tmp/out', '--label', '--check'], '--label needs a value'],
    [['/tmp/run', '/tmp/out', '--label', 'adult'], 'collect needs --label, --check and --bundle'],
    [
      ['/tmp/run', '/tmp/out', '--label', 'raven', '--check', 'c', '--bundle', 'b'],
      'unknown look "raven"',
    ],
  ])('refuses %j', (rest, message) => {
    expect(parseArgs(['collect', ...rest])).toEqual({ kind: 'error', message });
  });
});
