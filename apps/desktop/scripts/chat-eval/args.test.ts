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

  it.each([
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
