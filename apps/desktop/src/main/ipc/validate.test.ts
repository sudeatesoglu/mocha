import { describe, expect, it, vi } from 'vitest';
import { rendererErrorReportSchema } from './schemas.ts';
import { isTrustedSenderUrl, senderUrl, validated } from './validate.ts';

const PROD_URL = 'app://mocha/index.html';
const FILE_URL = 'file:///Applications/Mocha.app/Contents/Resources/app/out/renderer/index.html';
const DEV_URL = 'http://localhost:5173/';
const APP_URL = 'app://mocha/reminder.html';

describe('isTrustedSenderUrl', () => {
  it('accepts the exact renderer file', () => {
    expect(isTrustedSenderUrl(PROD_URL, [PROD_URL])).toBe(true);
  });

  it('ignores query strings and fragments', () => {
    expect(isTrustedSenderUrl(`${PROD_URL}?window=overlay#top`, [PROD_URL])).toBe(true);
  });

  it('rejects another page of the app', () => {
    expect(isTrustedSenderUrl('app://mocha/tower.html', [PROD_URL])).toBe(false);
  });

  it('never trusts file: pages, not even the exact URL the app used to load', () => {
    expect(isTrustedSenderUrl(FILE_URL, [FILE_URL])).toBe(false);
    expect(isTrustedSenderUrl(FILE_URL, [PROD_URL])).toBe(false);
    expect(isTrustedSenderUrl('file:///Users/someone/Downloads/evil.html', [PROD_URL])).toBe(false);
  });

  it('accepts any page on the dev server origin', () => {
    expect(isTrustedSenderUrl('http://localhost:5173/tower.html', [DEV_URL])).toBe(true);
  });

  it('rejects another origin or port', () => {
    expect(isTrustedSenderUrl('http://localhost:5174/', [DEV_URL])).toBe(false);
    expect(isTrustedSenderUrl('https://example.com/', [DEV_URL])).toBe(false);
  });

  it('rejects a protocol mismatch', () => {
    expect(isTrustedSenderUrl('http://localhost:5173/', [PROD_URL])).toBe(false);
  });

  it('rejects malformed URLs', () => {
    expect(isTrustedSenderUrl('not a url', [PROD_URL])).toBe(false);
  });

  it('never trusts any other scheme, even for the same URL', () => {
    expect(isTrustedSenderUrl('foo://a/x', ['foo://a/x'])).toBe(false);
    expect(isTrustedSenderUrl('foo://b/y', ['foo://a/x'])).toBe(false);
    expect(isTrustedSenderUrl('ftp://a/x', ['ftp://a/x'])).toBe(false);
  });

  describe('app: pages', () => {
    it('accepts the exact page, ignoring query and fragment', () => {
      expect(isTrustedSenderUrl(APP_URL, [APP_URL])).toBe(true);
      expect(isTrustedSenderUrl(`${APP_URL}?a=1#top`, [APP_URL])).toBe(true);
    });

    it('rejects another page of the app', () => {
      expect(isTrustedSenderUrl('app://mocha/tower.html', [APP_URL])).toBe(false);
      expect(isTrustedSenderUrl('app://mocha/assets/reminder.html', [APP_URL])).toBe(false);
    });

    it('rejects another host', () => {
      expect(isTrustedSenderUrl('app://evil/reminder.html', [APP_URL])).toBe(false);
    });

    it('rejects a different scheme in both directions', () => {
      expect(isTrustedSenderUrl(FILE_URL, [APP_URL])).toBe(false);
      expect(isTrustedSenderUrl(APP_URL, [FILE_URL])).toBe(false);
      expect(isTrustedSenderUrl('file://mocha/reminder.html', [APP_URL])).toBe(false);
      expect(isTrustedSenderUrl('https://mocha/reminder.html', [APP_URL])).toBe(false);
    });

    it('does not let a .. path reach a page that is not trusted', () => {
      expect(isTrustedSenderUrl('app://mocha/x/../tower.html', [APP_URL])).toBe(false);
      expect(isTrustedSenderUrl('app://mocha/reminder.html/..', [APP_URL])).toBe(false);
      expect(isTrustedSenderUrl('app://mocha/%2e%2e/tower.html', [APP_URL])).toBe(false);
    });

    it('rejects the http dev origin when only an app page is trusted', () => {
      expect(isTrustedSenderUrl('http://localhost:5173/reminder.html', [APP_URL])).toBe(false);
    });

    it('trusts only the listed pages when several are given', () => {
      const trusted = [APP_URL, 'app://mocha/tower.html'];
      expect(isTrustedSenderUrl('app://mocha/tower.html', trusted)).toBe(true);
      expect(isTrustedSenderUrl('app://mocha/settings.html', trusted)).toBe(false);
    });
  });
});

describe('senderUrl', () => {
  it('returns the URL of the sending frame', () => {
    expect(senderUrl({ senderFrame: { url: PROD_URL } } as never)).toBe(PROD_URL);
  });

  it('returns an empty string when the frame is gone, which no trusted URL matches', () => {
    expect(senderUrl({ senderFrame: null })).toBe('');
    expect(isTrustedSenderUrl(senderUrl({ senderFrame: null }), [PROD_URL])).toBe(false);
  });
});

describe('validated', () => {
  const setup = (trusted = true) => {
    const handler = vi.fn((report: { message: string }) => report.message.length);
    const logger = { warn: vi.fn() };
    const listener = validated('test:channel', rendererErrorReportSchema, handler, {
      isTrusted: () => trusted,
      logger,
    });
    return { handler, logger, listener };
  };

  it('passes a valid payload to the handler and returns its result', () => {
    const { handler, logger, listener } = setup();

    expect(listener(PROD_URL, { message: 'boom' })).toEqual({ ok: true, value: 4 });
    expect(handler).toHaveBeenCalledWith({ message: 'boom' });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('distinguishes a handler that returns undefined from a rejection', () => {
    const listener = validated('test:channel', rendererErrorReportSchema, () => undefined, {
      isTrusted: () => true,
      logger: { warn: vi.fn() },
    });

    expect(listener(PROD_URL, { message: 'boom' })).toEqual({ ok: true, value: undefined });
  });

  it.each([
    ['a missing field', {}],
    ['a wrong type', { message: 42 }],
    ['an empty message', { message: '' }],
    ['an oversized message', { message: 'x'.repeat(2_001) }],
    ['an unknown extra field', { message: 'boom', admin: true }],
    ['a non-object', 'boom'],
    ['null', null],
  ])('rejects and logs %s', (_case, payload) => {
    const { handler, logger, listener } = setup();

    expect(listener(PROD_URL, payload)).toEqual({ ok: false });
    expect(handler).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      '[ipc] test:channel: rejected invalid payload',
      expect.any(Array),
    );
  });

  it('rejects an untrusted sender before looking at the payload', () => {
    const { handler, logger, listener } = setup(false);

    expect(listener('https://example.com/', { message: 'boom' })).toEqual({ ok: false });
    expect(handler).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith('[ipc] test:channel: rejected untrusted sender', {
      senderUrl: 'https://example.com/',
    });
  });
});
