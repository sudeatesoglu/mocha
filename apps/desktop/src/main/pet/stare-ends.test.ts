import { describe, expect, it, vi } from 'vitest';
import {
  disturbStareOnPet,
  endStareOnGrab,
  endStareOnHover,
  endStareWhenQuiet,
} from './stare-ends.ts';

const makeStare = () => ({ end: vi.fn(), disturb: vi.fn() });

describe('endStareOnHover', () => {
  it('ends the stare before the window turns interactive', () => {
    const stare = makeStare();
    const calls: string[] = [];
    stare.end.mockImplementation(() => calls.push('end'));
    const set = vi.fn((_ignore: boolean, _options?: unknown) => calls.push('set'));

    endStareOnHover(() => stare, set)(false, { forward: true });

    expect(calls).toEqual(['end', 'set']);
    expect(set).toHaveBeenCalledWith(false, { forward: true });
  });

  it('leaves the stare alone when the cursor leaves Mocha', () => {
    const stare = makeStare();
    const set = vi.fn((_ignore: boolean, _options?: unknown) => {});

    endStareOnHover(() => stare, set)(true, { forward: true });

    expect(stare.end).not.toHaveBeenCalled();
    expect(set).toHaveBeenCalledWith(true, { forward: true });
  });

  it('works before the stare controller exists', () => {
    const set = vi.fn((_ignore: boolean, _options?: unknown) => {});

    endStareOnHover(() => undefined, set)(false);

    expect(set).toHaveBeenCalledWith(false);
  });
});

describe('endStareOnGrab', () => {
  it('ends the stare and restarts the rest when a drag starts', () => {
    const stare = makeStare();
    const dragger = { start: vi.fn(), end: vi.fn() };

    endStareOnGrab(dragger, () => stare).start();

    expect(stare.end).toHaveBeenCalledOnce();
    expect(stare.disturb).toHaveBeenCalledOnce();
    expect(dragger.start).toHaveBeenCalledOnce();
  });

  it('passes the rest of the dragger on and works without a stare controller', () => {
    const dragger = { start: vi.fn(), end: vi.fn() };
    const wrapped = endStareOnGrab(dragger, () => undefined);

    wrapped.start();
    wrapped.end();

    expect(dragger.start).toHaveBeenCalledOnce();
    expect(dragger.end).toHaveBeenCalledOnce();
  });
});

describe('disturbStareOnPet', () => {
  it('ends the stare, restarts the rest and passes the pet on', () => {
    const stare = makeStare();
    const petted = vi.fn();

    disturbStareOnPet(() => stare, petted)();

    expect(stare.end).toHaveBeenCalledOnce();
    expect(stare.disturb).toHaveBeenCalledOnce();
    expect(petted).toHaveBeenCalledOnce();
  });

  it('works without a stare controller', () => {
    const petted = vi.fn();

    disturbStareOnPet(() => undefined, petted)();

    expect(petted).toHaveBeenCalledOnce();
  });
});

describe('endStareWhenQuiet', () => {
  function setup(stare: ReturnType<typeof makeStare> | undefined = makeStare()) {
    let onPause: (paused: boolean) => void = () => {};
    let onBreak: (next: { phase: string }) => void = () => {};
    endStareWhenQuiet(
      () => stare,
      (listener) => {
        onPause = listener;
      },
      (listener) => {
        onBreak = listener;
      },
    );
    return {
      stare,
      pause: (p: boolean) => onPause(p),
      phase: (phase: string) => onBreak({ phase }),
    };
  }

  it('ends the stare when the pause begins, not when it ends', () => {
    const { stare, pause } = setup();

    pause(false);
    expect(stare?.end).not.toHaveBeenCalled();
    pause(true);
    expect(stare?.end).toHaveBeenCalledOnce();
  });

  it.each(['onBreak', 'focusing', 'ritual'])(
    'ends the stare when the phase becomes %s',
    (phase) => {
      const { stare, phase: change } = setup();

      change(phase);

      expect(stare?.end).toHaveBeenCalledOnce();
    },
  );

  it('keeps the stare while the user is working', () => {
    const { stare, phase } = setup();

    phase('working');

    expect(stare?.end).not.toHaveBeenCalled();
  });

  it('works before the stare controller exists', () => {
    const { pause, phase } = setup(undefined);

    expect(() => {
      pause(true);
      phase('onBreak');
    }).not.toThrow();
  });
});
