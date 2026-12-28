import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHoverDwell } from './hover-dwell.ts';

describe('createHoverDwell', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fires after the delay, not before', () => {
    const onDwell = vi.fn();
    const dwell = createHoverDwell(300, onDwell);

    dwell.enter();
    vi.advanceTimersByTime(299);
    expect(onDwell).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onDwell).toHaveBeenCalledOnce();
  });

  it('does not fire when the pointer leaves, presses, drags or Mocha flies (cancel)', () => {
    const onDwell = vi.fn();
    const dwell = createHoverDwell(300, onDwell);
    dwell.enter();
    vi.advanceTimersByTime(200);

    dwell.cancel();
    vi.advanceTimersByTime(1_000);

    expect(onDwell).not.toHaveBeenCalled();
  });

  it('does not fire a second time while the pointer still rests', () => {
    const onDwell = vi.fn();
    const dwell = createHoverDwell(300, onDwell);
    dwell.enter();
    vi.advanceTimersByTime(300);

    dwell.enter();
    vi.advanceTimersByTime(1_000);

    expect(onDwell).toHaveBeenCalledOnce();
  });

  it('keeps the first wait when entered again before it ends', () => {
    const onDwell = vi.fn();
    const dwell = createHoverDwell(300, onDwell);
    dwell.enter();
    vi.advanceTimersByTime(200);

    dwell.enter();
    vi.advanceTimersByTime(100);

    expect(onDwell).toHaveBeenCalledOnce();
  });

  it('waits afresh after a cancel', () => {
    const onDwell = vi.fn();
    const dwell = createHoverDwell(300, onDwell);
    dwell.enter();
    vi.advanceTimersByTime(300);
    dwell.cancel();

    dwell.enter();
    vi.advanceTimersByTime(300);

    expect(onDwell).toHaveBeenCalledTimes(2);
  });

  it('cancels harmlessly when nothing runs', () => {
    expect(() => createHoverDwell(300, vi.fn()).cancel()).not.toThrow();
  });
});
