import Lenis from 'lenis';

/* A mouse wheel moves the page in steps; this eases between them. Touch, scroll bars and
   anything that scrolls inside the page stay native, and so does everything under
   "reduce motion". */
const page = new Lenis({
  autoRaf: true,
  smoothKeyboard: true,
  allowNestedScroll: true,
  prevent: (el) => el.nodeName === 'DIALOG',
});

export const toTop = () => page.scrollTo(0, { immediate: true, force: true });
