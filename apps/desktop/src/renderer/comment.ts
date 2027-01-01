import { COMMENT_SHOW_MS } from '../shared/comment.ts';
import { createBubblePointer } from './comment-pointer.ts';

// Entry point of the comment bubble. It shows what the main process sends, as
// plain text: a comment can hold a page title, which is never trusted as HTML
// (ADR-0011). A click on it may open the chat (#376).

const text = document.getElementById('text');
if (!text) throw new Error('comment.html is missing #text');
const bubble = document.querySelector('.bubble');
if (!bubble) throw new Error('comment.html is missing .bubble');
document.body.style.setProperty('--show-ms', `${COMMENT_SHOW_MS}ms`);

const pointer = createBubblePointer({
  edges: () => bubble.getBoundingClientRect(),
  pointer: (over) => window.comment.pointer(over),
  answer: () => window.comment.answer(),
});
const at = (event: MouseEvent) => ({ x: event.clientX, y: event.clientY });
window.addEventListener('mousemove', (event) => pointer.move(at(event)));
document.addEventListener('mouseleave', () => pointer.leave());
window.addEventListener('click', (event) => pointer.click(at(event)));

window.comment.onShow((show) => {
  pointer.show(show.clickable);
  document.body.toggleAttribute('data-clickable', show.clickable);
  text.textContent = show.text;
  document.body.dataset['side'] = show.side;
  document.body.dataset['ready'] = '';
});
