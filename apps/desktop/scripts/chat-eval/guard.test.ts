import { describe, expect, it, vi } from 'vitest';
import { isInside, localFetch, modelProblem } from './guard.ts';

describe('localFetch', () => {
  it('reaches Ollama on this computer and follows no redirect', async () => {
    const inner = vi.fn(async () => new Response());
    await localFetch(inner)('http://127.0.0.1:11434/api/tags', { method: 'GET' });
    expect(inner).toHaveBeenCalledWith('http://127.0.0.1:11434/api/tags', {
      method: 'GET',
      redirect: 'error',
    });
  });

  it.each([
    'http://example.com/api/chat',
    'http://127.0.0.1:11434.example.com/api/chat',
    'http://127.0.0.1:11435/api/chat',
  ])('refuses %s', (url) => {
    const inner = vi.fn();
    expect(() => localFetch(inner)(url, {})).toThrow('refused');
    expect(inner).not.toHaveBeenCalled();
  });
});

describe('modelProblem', () => {
  it('accepts an installed model only', () => {
    expect(modelProblem('tiny:1b', ['tiny:1b'])).toBeUndefined();
    expect(modelProblem('big:9b', ['tiny:1b'])).toContain('not installed');
    expect(modelProblem('tiny:1b', null)).toContain('does not answer');
  });

  it.each(['big:cloud', 'big:120b-cloud'])('refuses %s, even when listed', (model) => {
    expect(modelProblem(model, [model])).toContain("Ollama's servers");
  });
});

describe('isInside', () => {
  it('knows the folder and what is in it', () => {
    expect(isInside('/a/repo', '/a/repo')).toBe(true);
    expect(isInside('/a/repo', '/a/repo/out')).toBe(true);
    expect(isInside('/a/repo', '/a/repo/..out')).toBe(true);
    expect(isInside('/a/repo', '/a')).toBe(false);
    expect(isInside('/a/repo', '/a/repo-2')).toBe(false);
    expect(isInside('/a/repo', '/tmp/x')).toBe(false);
  });
});
