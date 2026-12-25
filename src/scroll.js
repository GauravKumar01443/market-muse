import Lenis from 'lenis';
import { steppedWheel } from './wheel.js';

/* A mouse wheel moves the page in steps; this eases between them. Trackpads, touch, scroll bars
   and anything that scrolls inside the page stay native, and so does everything under
   "reduce motion". */
const isStep = steppedWheel();
const page = new Lenis({
  lerp: 0.2, // follow the wheel closely; lower values trail behind it
  virtualScroll: ({ event }) => event.type !== 'wheel' || isStep(event),
  autoRaf: true,
  smoothKeyboard: true,
  allowNestedScroll: true,
  naiveDimensions: true, // measure on every scroll, as each view has its own height
  prevent: (el) => el.nodeName === 'DIALOG',
});

export const toTop = () => page.scrollTo(0, { immediate: true, force: true });
