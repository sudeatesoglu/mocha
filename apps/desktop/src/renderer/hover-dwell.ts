export interface HoverDwell {
  /** The pointer is on Mocha. Starts the wait once; later calls change nothing. */
  enter(): void;
  /** The pointer left, pressed, dragged or Mocha took off: stop and forget. */
  cancel(): void;
}

/**
 * Tells a pointer that rests on Mocha from one that sweeps across it:
 * `onDwell` fires once, after `delayMs` of unbroken hovering, and not again
 * until the hover was cancelled and began anew.
 */
export function createHoverDwell(delayMs: number, onDwell: () => void): HoverDwell {
  let hovering = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  return {
    enter() {
      if (hovering) return;
      hovering = true;
      timer = setTimeout(() => {
        timer = undefined;
        onDwell();
      }, delayMs);
    },
    cancel() {
      hovering = false;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
