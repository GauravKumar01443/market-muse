import { $ } from './dom.js';

export function tip(text, ev) {
  const t = $('#tip');
  if (!text) {
    t.hidden = true;
    return;
  }
  t.textContent = text;
  t.hidden = false;
  t.style.left = Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, ev.clientX + 14)) + 'px';
  t.style.top =
    (ev.clientY + t.offsetHeight + 24 > innerHeight
      ? ev.clientY - t.offsetHeight - 12
      : ev.clientY + 16) + 'px';
}

let lit = null;

const hover = (ev) => {
  if (/^hit/.test(ev.target.id)) return;
  const near = (q) => ev.target.closest && ev.target.closest(q);
  const sp = near('[data-spark]');
  const m = near('[data-tip]');
  if (lit && lit !== sp) {
    lit.lastElementChild.hidden = true;
    lit = null;
  }
  if (sp) {
    const d = sp.data || (sp.data = JSON.parse(sp.dataset.spark));
    const b = sp.getBoundingClientRect();
    const n = d.ys.length - 1;
    const i = Math.max(0, Math.min(n, Math.round(((ev.clientX - b.left) / b.width) * n)));
    const dot = sp.lastElementChild;
    if (d.labels[i]) {
      dot.style.left = (i / n) * 100 + '%';
      dot.style.top = d.ys[i] + '%';
      dot.hidden = false;
      lit = sp;
      return tip(d.labels[i], ev);
    }
  }
  tip(m && m.dataset.tip, ev);
};

document.addEventListener('pointermove', hover);

document.addEventListener('pointerdown', hover);
