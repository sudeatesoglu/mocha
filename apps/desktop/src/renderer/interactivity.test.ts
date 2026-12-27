import { describe, expect, it } from 'vitest';
import { createInteractivity } from './interactivity.ts';

function setup() {
  const sent: boolean[] = [];
  return { sent, state: createInteractivity((next) => sent.push(next)) };
}

describe('createInteractivity', () => {
  it('sends only changes', () => {
    const { sent, state } = setup();
    expect(state.set(false)).toBe(false);
    expect(state.set(true)).toBe(true);
    expect(state.set(true)).toBe(false);
    expect(state.set(false)).toBe(true);
    expect(sent).toEqual([true, false]);
  });

  it('forgets being interactive at take-off without sending anything', () => {
    const { sent, state } = setup();
    state.set(true);
    state.takeOff();
    expect(state.interactive).toBe(false);
    expect(state.flying).toBe(true);
    expect(sent).toEqual([true]); // main already made the window click-through
  });

  it('asks for nothing while flying, even over Mocha', () => {
    const { sent, state } = setup();
    state.takeOff();
    expect(state.set(true)).toBe(false);
    expect(state.interactive).toBe(false);
    expect(sent).toEqual([]);
  });

  it('makes a cursor that is over Mocha at landing clickable at once', () => {
    // The bug: the page flipped to "interactive" in the air, main dropped the
    // request, and after landing nothing was sent again.
    const { sent, state } = setup();
    state.takeOff();
    state.set(true); // a forwarded mouse move during the flight
    state.land();
    expect(state.flying).toBe(false);
    expect(state.set(true)).toBe(true); // the test of the cursor after 'end'
    expect(sent).toEqual([true]);
  });

  it('makes a cursor that left Mocha stay click-through after landing', () => {
    const { sent, state } = setup();
    state.set(true);
    state.takeOff();
    state.land();
    expect(state.set(false)).toBe(false);
    expect(sent).toEqual([true]); // only the original request
  });

  it('follows the stages of a flight: nothing is asked in the air, the cursor is tested at the end', () => {
    const { sent, state } = setup();
    state.set(true); // hovering Mocha as the flight starts
    expect(state.flight('takeoff')).toBe(false);
    expect(state.interactive).toBe(false);
    expect(state.set(true)).toBe(false); // a forwarded mouse move in the air
    expect(state.flight('fly')).toBe(false);
    expect(state.flight('land')).toBe(false);
    expect(state.flying).toBe(true); // still click-through while landing
    expect(state.flight('end')).toBe(true); // the caller must test the cursor now
    expect(state.flying).toBe(false);
    expect(state.set(true)).toBe(true); // cursor over Mocha: asked again, so it is clickable
    expect(sent).toEqual([true, true]);
  });
});
