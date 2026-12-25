import { $ } from './dom.js';

/* Motion explains a change: where you went, how a chart reads, what a slider did.
   Figures never animate, so they can be read straight away. */
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(0.22, 0.8, 0.3, 1)';

export function enter(el) {
  if (calm.matches) return;
  el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1 }], {
    duration: 260,
    easing: EASE,
  });
}

/* One marker slides between the menu items. */
const marker = document.createElement('i');
marker.className = 'marker';
marker.setAttribute('aria-hidden', 'true');
$('#nav').append(marker);

export function moveMarker(slide = true) {
  const tab = $('#nav [aria-current]');
  if (!tab) {
    marker.style.opacity = 0;
    return;
  }
  const appearing = marker.style.opacity !== '1';
  marker.style.transition = slide && !appearing && !calm.matches ? '' : 'none';
  marker.style.width = `${tab.offsetWidth}px`;
  marker.style.height = `${tab.offsetHeight}px`;
  marker.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop}px)`;
  marker.style.opacity = 1;
}
addEventListener('resize', () => moveMarker(false));
document.fonts.ready.then(() => moveMarker(false));

/* Charts draw from left to right, the direction they are read, once they are on screen. */
const seen = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      seen.unobserve(target);
      target.classList.add('play');
    }
  },
  { threshold: 0.1 },
);

export function reveal(view) {
  seen.disconnect();
  if (calm.matches) return;
  view.querySelectorAll('.strip, .spark, .chart > svg, .bars .track, .split-bars').forEach((el) => {
    if (el.closest('#wStrip, #hStrip')) return;
    el.classList.add('reveal');
    el.addEventListener('animationend', () => el.classList.remove('reveal', 'play'), {
      once: true,
    });
    seen.observe(el);
  });
}

/* Replace a strip in place, so its parts slide to their new widths. */
export function morphStrip(box, html) {
  const next = document.createElement('div');
  next.innerHTML = html;
  const now = box.firstElementChild;
  const to = next.firstElementChild;
  const parts = (el) => [...el.children].map((c) => c.className).join();
  if (!now || parts(now) !== parts(to)) {
    box.replaceChildren(to);
    return;
  }
  now.setAttribute('aria-label', to.getAttribute('aria-label'));
  [...to.children].forEach((c, i) => {
    now.children[i].style.flexGrow = c.style.flexGrow;
    now.children[i].dataset.tip = c.dataset.tip;
  });
}
