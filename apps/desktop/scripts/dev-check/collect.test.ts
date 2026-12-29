import { describe, expect, it } from 'vitest';
import { artifactName, type CollectDeps, collect, redact } from './collect.ts';
import { scanFiles } from './scan.ts';

const RUN = '/var/folders/ab/T/mocha-check-Xy12';
const REAL_RUN = '/private/var/folders/ab/T/mocha-check-Xy12';
const BUNDLE = '/var/folders/ab/T/smoke-out/mac-arm64/Mocha Smoke.app';
const REAL_BUNDLE = `/private${BUNDLE}`;
const HOME = '/Users/runner';

describe('redact', () => {
  const redactions = { runFolder: [RUN, REAL_RUN], bundle: [BUNDLE], home: HOME };

  it('replaces the exact run folder, bundle and home, in every spelling', () => {
    const text = `${REAL_RUN}/mocha.db ${RUN}.chrome.log ${BUNDLE}/Contents/MacOS/x ${HOME}/work`;
    expect(redact(text, redactions)).toBe(
      '<run>/mocha.db <run>.chrome.log <bundle>/Contents/MacOS/x ~/work',
    );
  });

  it('hides the file URL spelling of the bundle and the run folder too', () => {
    const url = `file://${REAL_BUNDLE.replace(' ', '%20')}/Contents/Resources/app.asar/out/index.html`;
    const withBoth = { ...redactions, bundle: [BUNDLE, REAL_BUNDLE] };
    expect(redact(url, withBoth)).toBe(
      'file://<bundle>/Contents/Resources/app.asar/out/index.html',
    );
    expect(redact(`file://${REAL_RUN}/x`, withBoth)).toBe('file://<run>/x');
    expect(
      redact(`file://${encodeURI(`${RUN} two`)}/x`, { ...withBoth, runFolder: [`${RUN} two`] }),
    ).toBe('file://<run>/x');
  });

  it('replaces the bundle before the home folder it may sit in', () => {
    const inHome = { runFolder: [], bundle: [`${HOME}/out/Mocha Smoke.app`], home: HOME };
    expect(redact(`${HOME}/out/Mocha Smoke.app/x ${HOME}/y`, inHome)).toBe('<bundle>/x ~/y');
  });

  it('leaves every other path, email and address in the text, for the scan to find', () => {
    const text = '/Users/someone/else a@b.io 10.0.0.1 /private/var/other';
    const out = redact(text, redactions);
    expect(out).toBe(text);
    expect(scanFiles([{ name: 'summary.log', text: out }]).length).toBeGreaterThan(0);
  });

  it('does nothing without a home, and ignores empty or one-character values', () => {
    expect(redact('a / b', { runFolder: [''], bundle: ['/'], home: undefined })).toBe('a / b');
  });
});

describe('collect', () => {
  function machine() {
    const files = new Map<string, string>([
      ['/tmp/check.json', `{"run":"${REAL_RUN}","home":"${HOME}"}`],
    ]);
    const copies: Array<[string, string]> = [];
    const deps: CollectDeps = {
      readFile: (path) => files.get(path) ?? '',
      appendFile: (path, data) => void files.set(path, (files.get(path) ?? '') + data),
      listDir: () => ['shot-001-200ms.png', 'shot-000-0ms.png', 'notes.txt'],
      copyFile: (from, to) => void copies.push([from, to]),
    };
    return { deps, files, copies };
  }
  const options = {
    folder: RUN,
    outDir: '/tmp/out',
    label: 'adult',
    checkFile: '/tmp/check.json',
    redactions: { runFolder: [RUN, REAL_RUN], bundle: [BUNDLE], home: HOME },
  };

  it('adds the redacted summary and the screenshots, renamed in order', () => {
    const { deps, files, copies } = machine();
    expect(collect(deps, options)).toEqual(['adult-000.png', 'adult-001.png']);
    expect(files.get('/tmp/out/summary.log')).toBe('== adult ==\n{"run":"<run>","home":"~"}\n\n');
    expect(copies).toEqual([
      [`${RUN}.shots/shot-000-0ms.png`, '/tmp/out/adult-000.png'],
      [`${RUN}.shots/shot-001-200ms.png`, '/tmp/out/adult-001.png'],
    ]);
  });

  it('keeps one summary for both looks', () => {
    const { deps, files } = machine();
    collect(deps, options);
    collect(deps, { ...options, label: 'baby' });
    expect(files.get('/tmp/out/summary.log')).toContain('== baby ==');
    expect(files.get('/tmp/out/summary.log')).toContain('== adult ==');
  });

  it('names a screenshot by look and a three-digit number', () => {
    expect(artifactName('baby', 7)).toBe('baby-007.png');
  });
});
