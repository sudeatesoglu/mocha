import { describe, expect, it } from 'vitest';
import { findings, isPrivateIPv4, scanFiles } from './scan.ts';

describe('isPrivateIPv4', () => {
  it.each([
    [[10, 0, 0, 1], true],
    [[10, 255, 255, 255], true],
    [[172, 16, 0, 1], true],
    [[172, 31, 255, 1], true],
    [[172, 15, 0, 1], false],
    [[172, 32, 0, 1], false],
    [[192, 168, 1, 1], true],
    [[192, 169, 1, 1], false],
    [[169, 254, 1, 1], true],
    [[169, 253, 1, 1], false],
    [[127, 0, 0, 1], false],
    [[8, 8, 8, 8], false],
    [[], false],
  ])('%j is %s', (octets, expected) => {
    expect(isPrivateIPv4(octets)).toBe(expected);
  });
});

describe('findings', () => {
  it.each([
    ['mail me at someone@example.com now', ['an email address']],
    ['/Users/runner/work/x', ['a /Users/ path']],
    ['listening on 192.168.1.20:9333', ['a private IP address']],
    ['from 10.1.2.3 and 172.20.0.9', ['a private IP address']],
    ['169.254.10.10', ['a private IP address']],
    ['a@b.io /Users/x 10.0.0.1', ['an email address', 'a /Users/ path', 'a private IP address']],
  ])('finds the kinds in %j', (text, kinds) => {
    expect(findings(text)).toEqual(kinds);
  });

  it.each([
    'listening on 127.0.0.1:9333',
    'Chrome 128.0.6613.84 and 1.2.3.4.5',
    '999.168.1.1 and 10.0.0.999',
    'the user/home path ~/work and /Library/x',
    'an @ sign, and name@host without a dot',
    '',
  ])('finds nothing in %j', (text) => {
    expect(findings(text)).toEqual([]);
  });
});

describe('scanFiles', () => {
  it('passes clean names and text, binary files by name only', () => {
    expect(
      scanFiles([{ name: 'adult-000.png' }, { name: 'summary.log', text: '== adult ==\n<run>' }]),
    ).toEqual([]);
  });

  it('names the file and the kind, and never repeats the value', () => {
    const problems = scanFiles([
      { name: 'summary.log', text: 'at /Users/runner/x and a@b.io' },
      { name: 'me@example.com.png' },
      { name: '/Users/x.png' },
    ]);
    expect(problems).toEqual([
      'summary.log holds an email address',
      'summary.log holds a /Users/ path',
      'file name #2 holds an email address',
      'file name #3 holds a /Users/ path',
    ]);
    expect(problems.join()).not.toContain('runner');
    expect(problems.join()).not.toContain('example.com');
  });

  it('finds a private address in a name too', () => {
    expect(scanFiles([{ name: '10.0.0.1.png' }])).toEqual([
      'file name #1 holds a private IP address',
    ]);
  });
});

describe('scanFiles with the pairing token', () => {
  const TOKEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  it.each([
    ['a name', { name: `${TOKEN}.png` }],
    ['a text', { name: 'summary.log', text: `Bearer ${TOKEN}` }],
    ['the bytes of a picture', { name: 'shot.png', bytes: `PNG${TOKEN}` }],
  ])('finds it in %s, and does not repeat it', (_where, file) => {
    const problems = scanFiles([file], TOKEN);

    expect(problems).toEqual(['file #1 holds the pairing token']);
    expect(problems.join()).not.toContain(TOKEN);
  });

  it('passes files without it', () => {
    expect(scanFiles([{ name: 'shot.png', bytes: 'PNG' }], TOKEN)).toEqual([]);
  });
});
