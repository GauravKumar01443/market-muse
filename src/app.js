import * as views from './views/index.js';
import { $ } from './dom.js';
import { MONTHS } from './format.js';
import { account, isOwn, refresh, rows, save, state } from './state.js';
import { pill } from './components.js';
import { toTop } from './scroll.js';
import { tip } from './tooltip.js';

let current;

export function render(focus) {
  const [route, arg] = location.hash.slice(1).split('/');
  let sub;
  try {
    sub = arg && decodeURIComponent(arg);
  } catch {
    /* damaged link: show the list */
  }
  const name = Object.hasOwn(views, route) ? route : 'home';
  const d = rows();

  status();
  const opts = [
    ['all', 'All months'],
    ['6', 'Last 6 months'],
    ['3', 'Last 3 months'],
  ];
  $('#period').innerHTML = opts
    .map(([v, t]) => `<option value="${v}"${v === state.period ? ' selected' : ''}>${t}</option>`)
    .join('');
  document
    .querySelectorAll('#nav a')
    .forEach((a) =>
      a.hash === '#' + name
        ? a.setAttribute('aria-current', 'page')
        : a.removeAttribute('aria-current'),
    );
  tip();
  current = views[name](d, sub);
  $('#view').className = 'v-' + name;
  $('#view').innerHTML =
    (name === 'report'
      ? ''
      : pill(
          name,
          { home: 'For creative studios', method: 'How it works' }[name] ||
            name[0].toUpperCase() + name.slice(1),
        )) + current.html;
  const tab = $('#nav [aria-current]');
  if (tab) tab.parentElement.scrollLeft = tab.offsetLeft - 60;
  if (current.draw) current.draw();
  if (current.wire) current.wire();
  document.title =
    (name === 'home'
      ? 'Know what you keep'
      : name === 'method'
        ? 'How it works'
        : name[0].toUpperCase() + name.slice(1)) + ', Market Muse';
  $('.controls.global').hidden = name === 'data' || name === 'method';
  $('.bar').hidden = name === 'home';
  if (focus) {
    $('#view').focus({ preventScroll: true });
    toTop();
  }
}

export function status() {
  const c = account.text();
  $('#source').textContent = !isOwn()
    ? 'Showing sample data. The clients and results are invented.'
    : state.failed
      ? 'Your last change is not saved: this browser could not store it. Export your data to keep it.'
      : [state.notice, c || 'Showing your data, stored only in this browser.']
          .filter(Boolean)
          .join(' ');
}

addEventListener('hashchange', () => {
  refresh();
  render(true);
});

/* Another tab saved something. A page that is being typed in waits: saving merges both. */
addEventListener('storage', (ev) => {
  if (ev.key && ev.key !== 'market-muse-v1') return;
  const typing = document.activeElement?.closest('main input, main select, main textarea');
  if (document.querySelector('dialog[open]') || typing) return;
  if (refresh()) render();
});

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button.rest');
  if (!b) return;
  const open = b.previousElementSibling.classList.toggle('short');
  const n = b.previousElementSibling.querySelectorAll('tbody tr').length;
  b.textContent = open ? `Show all ${n}` : 'Show fewer';
});

/* Any table sorts by its column headings. */
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button.sort');
  if (!b) return;
  const th = b.parentElement;
  const i = th.cellIndex;
  const body = th.closest('table').tBodies[0];
  const first = i === 0 || th.classList.contains('l');
  const dir =
    th.getAttribute('aria-sort') === (first ? 'ascending' : 'descending')
      ? first
        ? -1
        : 1
      : first
        ? 1
        : -1;
  const val = (r) => {
    const t = r.cells[i].textContent.trim();
    const m = t.match(/^([A-Z][a-z]{2}) (\d\d)$/);
    if (m && MONTHS.includes(m[1])) return +m[2] * 12 + MONTHS.indexOf(m[1]);
    const n = parseFloat(t.replace(/−/g, '-').replace(/[€,%+x\s]/g, ''));
    return Number.isNaN(n) || first ? null : n;
  };
  const rs = [...body.rows].map((r) => ({ r, v: val(r), t: r.cells[i].textContent }));
  rs.sort((a, b) =>
    a.v == null && b.v == null
      ? dir * a.t.localeCompare(b.t)
      : a.v == null
        ? 1
        : b.v == null
          ? -1
          : dir * (a.v - b.v),
  );
  body.append(...rs.map((x) => x.r));
  th.parentElement.querySelectorAll('[aria-sort]').forEach((x) => x.removeAttribute('aria-sort'));
  th.setAttribute('aria-sort', dir > 0 ? 'ascending' : 'descending');
});

let width = innerWidth;
let timer;

addEventListener('resize', () => {
  if (innerWidth === width) return;
  width = innerWidth;
  clearTimeout(timer);
  timer = setTimeout(() => current.draw && current.draw(), 120);
});

$('#period').onchange = (e) => {
  state.period = e.target.value;
  render();
};

$('#openSettings').onclick = () => {
  const settings = state.settings;
  $('#sRate').value = settings.rate;
  $('#sTarget').value = Math.round(settings.target * 100);
  $('#sGross').value = Math.round(settings.gross * 100);
  $('#sHide').checked = settings.hide;
  $('#settings').returnValue = '';
  $('#settings').showModal();
};

$('#settings').addEventListener('close', () => {
  if ($('#settings').returnValue !== 'save') return;
  state.settings = {
    rate: +$('#sRate').value,
    target: +$('#sTarget').value / 100,
    gross: +$('#sGross').value / 100,
    hide: $('#sHide').checked,
  };
  save();
  render();
});

render();
