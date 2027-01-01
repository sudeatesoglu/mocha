import { describe, expect, it, vi } from 'vitest';
import { createBubblePointer } from './comment-pointer.ts';

// As on screen: the window is 240 by 84, the tail to the right of the bubble.
const EDGES = { left: 4, top: 4, right: 224, bottom: 76 };
const ON = { x: 100, y: 40 };

function setup(clickable = true) {
  const deps = { edges: () => EDGES, pointer: vi.fn(), answer: vi.fn() };
  const page = createBubblePointer(deps);
  page.show(clickable);
  return { page, deps };
}

describe('createBubblePointer', () => {
  it('says when the pointer comes onto the bubble and leaves it, once each', () => {
    const { page, deps } = setup();

    page.move(ON);
    page.move({ x: 101, y: 40 });
    page.leave();
    page.leave();

    expect(deps.pointer.mock.calls).toEqual([[true], [false]]);
  });

  it.each([
    ['the margin', { x: 2, y: 40 }],
    ['the tail', { x: 230, y: 30 }],
    ['the shadow below', { x: 100, y: 77 }],
    ['above it', { x: 100, y: 3 }],
  ])('leaves %s to the window below', (_name, point) => {
    const { page, deps } = setup();
    page.move(ON);

    page.move(point);
    page.click(point);

    expect(deps.pointer).toHaveBeenLastCalledWith(false);
    expect(deps.answer).not.toHaveBeenCalled();
  });

  it('sends one click, however often it comes', () => {
    const { page, deps } = setup();

    page.click(ON);
    page.click(ON);

    expect(deps.answer).toHaveBeenCalledOnce();
  });

  it('does nothing on a bubble that takes no click', () => {
    const { page, deps } = setup(false);

    page.move(ON);
    page.leave();
    page.click(ON);

    expect(deps.pointer).not.toHaveBeenCalled();
    expect(deps.answer).not.toHaveBeenCalled();
  });

  it('starts over when main sends the bubble again', () => {
    const { page, deps } = setup();
    page.move(ON);

    page.show(true);
    page.move(ON);

    expect(deps.pointer.mock.calls).toEqual([[true], [true]]);
  });
});
