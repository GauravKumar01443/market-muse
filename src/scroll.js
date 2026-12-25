import Lenis from 'lenis';
import { wheelKind } from './wheel.js';

/* A mouse wheel moves the page in steps, so Lenis eases between them. Trackpads and touch are
   smooth already: for them nothing runs, and the browser scrolls without waiting for the page.
   "Reduce motion" is respected by Lenis. */
const isWheel = wheelKind();
let page = null;

addEventListener(
  'wheel',
  (ev) => {
    if (ev.ctrlKey) return; // zoom
    const wheel = isWheel(ev);
    if (wheel && !page)
      page = new Lenis({
        autoRaf: true,
        lerp: 0.18,
        allowNestedScroll: true,
        naiveDimensions: true, // measure on every scroll, as each view has its own height
        prevent: (el) => el.nodeName === 'DIALOG',
      });
    else if (!wheel && page) {
      page.destroy();
      page = null;
    }
  },
  { passive: true, capture: true },
);

export const toTop = () => {
  if (page) page.scrollTo(0, { immediate: true, force: true });
  else scrollTo({ top: 0, behavior: 'instant' });
};
