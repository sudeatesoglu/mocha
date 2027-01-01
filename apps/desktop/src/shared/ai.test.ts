import { dayNumbers } from '@mocha/core';
import { describe, expect, it } from 'vitest';
import { AI_FEATURE_TEXTS, AI_FEATURES, claudeKeyHint, localModelHint, readerHint } from './ai.ts';

describe('localModelHint', () => {
  it('says what to do without Ollama or a model, and nothing otherwise', () => {
    expect(localModelHint(null)).toMatch(/ollama\.com/);
    expect(localModelHint([])).toMatch(/ollama pull gemma4:12b \(an 8 GB download\)/);
    expect(localModelHint([])).toMatch(/less memory, pull qwen3\.5:4b/);
    expect(localModelHint(['mistral:7b'])).toBe('');
  });
});

describe('readerHint', () => {
  it('says where page text goes', () => {
    expect(readerHint({ provider: 'local', readerModel: null })).toMatch(/in memory only\.$/);
    expect(readerHint({ provider: 'claude', readerModel: null })).toMatch(/goes to Anthropic/);
    expect(readerHint({ provider: 'claude', readerModel: 'qwen3.5:4b' })).toMatch(
      /stays on this computer/,
    );
  });
});

describe('claudeKeyHint', () => {
  it('says whether the key is kept, and why not', () => {
    expect(claudeKeyHint({ hasClaudeKey: true })).toMatch(/saved/);
    expect(claudeKeyHint({ hasClaudeKey: false, keyProblem: 'invalid' })).toMatch(/doesn’t look/);
    expect(claudeKeyHint({ hasClaudeKey: true, keyProblem: 'invalid' })).toMatch(/doesn’t look/);
    expect(claudeKeyHint({ hasClaudeKey: false, keyProblem: 'cannot-encrypt' })).toMatch(
      /would not be kept/,
    );
    expect(claudeKeyHint({ hasClaudeKey: false })).toMatch(/encrypted/);
  });
});

describe('AI_FEATURE_TEXTS', () => {
  it('explains every feature, with what the model sees', () => {
    expect(AI_FEATURE_TEXTS.map(({ name }) => name)).toEqual([...AI_FEATURES]);
    for (const { hint } of AI_FEATURE_TEXTS) expect(hint).toMatch(/model sees|Anthropic/);
  });

  it('names the numbers the chat week really sends, and no others', () => {
    // One phrase for each field dayNumbers produces; a new or renamed field fails here.
    const phrases: Record<string, string> = {
      day: 'per day',
      minutesWorked: 'Minutes worked',
      breaksTaken: 'breaks taken',
      longestWorkWithoutBreakMinutes: 'longest work without a break',
    };
    const sent = dayNumbers('Mon', { activeMs: 0, breaks: 0, longestStretchMs: 0 });
    expect(Object.keys(sent).sort()).toEqual(Object.keys(phrases).sort());
    const hint = AI_FEATURE_TEXTS.find(({ name }) => name === 'chatWeek')?.hint ?? '';
    for (const phrase of Object.values(phrases)) expect(hint).toContain(phrase);
    expect(hint).not.toMatch(/focus|ritual/i);
    expect(hint).toMatch(/Anthropic/);
    expect(hint).toMatch(/local model they stay on this computer/);
  });
});
