import { describe, expect, it } from 'vitest';
import { parseArgs } from './args.ts';

describe('parseArgs', () => {
  it('reads the options, one repeat by default', () => {
    expect(parseArgs(['--model', 'tiny:1b'])).toEqual({ model: 'tiny:1b', repeats: 1 });
    expect(parseArgs(['--model', 'tiny:1b', '--repeats', '3', '--out', '/tmp/x'])).toEqual({
      model: 'tiny:1b',
      repeats: 3,
      out: '/tmp/x',
    });
  });

  it.each(['0', '0.4', '2'])('takes a temperature of %s', (value) => {
    expect(parseArgs(['--model', 'a', '--temperature', value])).toMatchObject({
      temperature: Number(value),
    });
  });

  it.each(['', ' ', 'warm', '-1', '2.1', '0x1', '1e0', 'NaN'])(
    'refuses the temperature %j',
    (value) => {
      expect(parseArgs(['--model', 'a', '--temperature', value])).toEqual({
        error: '--temperature is a number from 0 to 2',
      });
    },
  );

  it.each([
    [['--model', 'a', '--temperature']],
    [[]],
    [['--model']],
    [['--model', '--out']],
    [['--model', 'a', '--model', 'b']],
    [['--host', 'example.com']],
    [['--model', 'a', '--repeats', '0']],
    [['--model', 'a', '--repeats', '11']],
    [['--model', 'a', '--repeats', '1.5']],
  ])('refuses %j', (args) => {
    expect(parseArgs(args)).toHaveProperty('error');
  });
});
