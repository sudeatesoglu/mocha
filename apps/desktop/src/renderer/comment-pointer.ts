/** The edges of the bubble, as `getBoundingClientRect` gives them. */
export interface BubbleEdges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The page's side of a clickable comment (#376): tells main when the pointer
 * comes onto the bubble or leaves it, so the window takes the mouse only
 * there, and sends one click. The tail and the shadow lie outside the
 * edges, so a click on them reaches the window below.
 */
export function createBubblePointer(deps: {
  edges(): BubbleEdges;
  pointer(over: boolean): void;
  answer(): void;
}) {
  let clickable = false;
  let over = false;
  let sent = false;
  const inside = ({ x, y }: { x: number; y: number }) => {
    const { left, top, right, bottom } = deps.edges();
    return x >= left && x < right && y >= top && y < bottom;
  };
  const set = (next: boolean) => {
    if (next === over) return;
    over = next;
    deps.pointer(over);
  };
  return {
    /** What main just sent: it has made the window click-through again. */
    show(next: boolean): void {
      clickable = next;
      over = false;
    },
    move(point: { x: number; y: number }): void {
      if (clickable) set(inside(point));
    },
    leave(): void {
      if (clickable) set(false);
    },
    click(point: { x: number; y: number }): void {
      if (!clickable || sent || !inside(point)) return;
      sent = true;
      deps.answer();
    },
  };
}
