import * as E from './engine.js';
import { esc, eur, mon, pct, x1 } from './format.js';
import { state } from './state.js';
import { tip } from './tooltip.js';

function ticks(lo, hi, n = 4) {
  const raw = (hi - lo) / n || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) * mag;
  const out = [];
  for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step)
    out.push(+v.toFixed(6));
  return out;
}

/* The look shared by every chart: a bold line or edge over a fill that fades out. */
const fade = (id, c, from, to, across) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${across ? 1 : 0}" y2="${across ? 0 : 1}"><stop offset="0" stop-color="var(--${c})" stop-opacity="${from}"/><stop offset="1" stop-color="var(--${c})" stop-opacity="${to}"/></linearGradient>`;

const spot = (x, y, c, attr = '') =>
  `<circle cx="${x}" cy="${y}" r="5.5" fill="var(--${c})" stroke="var(--page)" stroke-width="2.500" ${attr}/>`;

export function monthChart(el, ms, pick) {
  const W = el.clientWidth;
  const H = 290;
  const L = 62;
  const R = 14;
  const T = 30;
  const B = 30;
  const vals = ms.flatMap((m) => [m.revenue, m.profit]);
  const tk = ticks(Math.min(0, ...vals), Math.max(...vals, 1));
  const lo = tk[0];
  const hi = tk[tk.length - 1];
  const x = (i) => L + (ms.length > 1 ? (i * (W - L - R)) / (ms.length - 1) : (W - L - R) / 2);
  const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const every = Math.ceil(ms.length / Math.max(2, Math.floor((W - L) / 62)));
  const step = ms.length > 1 ? (W - L - R) / (ms.length - 1) : 60;
  const path = (k) => ms.map((m, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(m[k])).join('');
  const line = (k, c) => {
    const peak = ms.reduce((a, m, i) => (m[k] > ms[a][k] ? i : a), 0);
    const at = Math.max(L + 24, Math.min(W - R - 18, x(peak)));
    return (
      (ms.length < 2
        ? ''
        : `<path d="${path(k)}L${x(ms.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z" fill="url(#g-${k})"/>`) +
      `<path d="${path(k)}" fill="none" stroke="var(--${c})" stroke-width="2.500" stroke-linejoin="round" stroke-linecap="round"/>` +
      spot(x(peak), y(ms[peak][k]), c) +
      `<text class="v halo" x="${at}" y="${y(ms[peak][k]) - 13}" text-anchor="middle">${eur(ms[peak][k])}</text>`
    );
  };
  el.innerHTML =
    /* HTML */ `<svg height="${H}" role="img" aria-label="Billed and profit by month; figures are in the table below"><defs>${fade('g-revenue', 'free', 0.45, 0)}${fade('g-profit', 'kept', 0.55, 0)}</defs><rect class="band" id="picked" y="${T - 22}" width="${step}" height="${H - B - T + 22}" rx="12" hidden/><rect class="band" id="cross" y="${T - 22}" width="${step}" height="${H - B - T + 22}" rx="12" hidden/>` +
    tk
      .map(
        (t) =>
          `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--${t === 0 ? 'rule' : 'grid'})"/><text x="${L - 14}" y="${y(t) + 4}" text-anchor="end">${eur(t)}</text>`,
      )
      .join('') +
    ms
      .map((m, i) =>
        i % every
          ? ''
          : `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${mon(m.name)}</text>`,
      )
      .join('') +
    line('revenue', 'free') +
    line('profit', 'kept') +
    `<g id="dots" hidden>${spot(0, 0, 'free')}${spot(0, 0, 'kept')}</g><rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" id="hit"/></svg>`;
  const hit = el.querySelector('#hit');
  const cross = el.querySelector('#cross');
  const dots = el.querySelector('#dots');
  const nearest = (ev) => {
    const px = ev.clientX - el.getBoundingClientRect().left;
    return ms.length > 1 ? Math.max(0, Math.min(ms.length - 1, Math.round((px - L) / step))) : 0;
  };
  hit.addEventListener('pointermove', (ev) => {
    const i = nearest(ev);
    cross.setAttribute('x', x(i) - step / 2);
    cross.removeAttribute('hidden');
    dots.removeAttribute('hidden');
    ['revenue', 'profit'].forEach((k, n) => {
      dots.children[n].setAttribute('cx', x(i));
      dots.children[n].setAttribute('cy', y(ms[i][k]));
    });
    tip(`${mon(ms[i].name)}\nBilled ${eur(ms[i].revenue)}\nProfit ${eur(ms[i].profit)}`, ev);
  });
  hit.addEventListener('pointerleave', () => {
    cross.setAttribute('hidden', '');
    dots.setAttribute('hidden', '');
    tip();
  });
  hit.style.cursor = 'pointer';
  hit.addEventListener('click', (ev) => {
    const i = nearest(ev);
    const picked = el.querySelector('#picked');
    picked.setAttribute('x', x(i) - step / 2);
    picked.removeAttribute('hidden');
    pick(ms[i]);
  });
}

export function revisionChart(el, ps) {
  const W = el.clientWidth;
  const H = 330;
  const L = 50;
  const R = 14;
  const T = 12;
  const B = 46;
  const rate = state.settings.rate;
  const pts = ps.filter((p) => p.revenue > 0).map((p) => ({ p, m: E.economics([p], rate).margin }));
  if (!pts.length) return;
  const tk = ticks(Math.min(0, ...pts.map((d) => d.m)), Math.max(...pts.map((d) => d.m), 0.1));
  const lo = tk[0];
  const hi = tk[tk.length - 1];
  const mx = Math.max(...ps.map((p) => p.revisions), 1);
  const x = (v) => L + 12 + (v / mx) * (W - L - R - 24);
  const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const step = Math.ceil(mx / 10);
  const tg = state.settings.target;
  /* step sideways where dots would cover each other */
  const gap = Math.min(15, (x(1) - x(0)) * 0.3);
  const placed = [];
  pts.sort((a, b) => b.m - a.m);
  for (const d of pts) {
    const cy = y(d.m);
    const cx = (gap < 15 ? [0, 1, -1] : [0, 1, -1, 2, -2, 3, -3])
      .map((k) => x(d.p.revisions) + k * gap)
      .find((v) => !placed.some((o) => Math.hypot(o.cx - v, o.cy - cy) < gap - 1));
    Object.assign(d, { cx: cx ?? x(d.p.revisions), cy });
    placed.push(d);
  }
  el.innerHTML =
    /* HTML */ `<svg height="${H}" role="img" aria-label="Margin against revision rounds, one dot per project; figures are in the projects table"><rect x="${L}" y="${T}" width="${W - L - R}" height="${Math.max(0, y(tg) - T)}" fill="url(#good-r)"/><defs>${fade('good-r', 'kept', 0.09, 0.02)}</defs>` +
    tk
      .map(
        (t) =>
          `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--${t === 0 ? 'rule' : 'grid'})"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${pct(t)}</text>`,
      )
      .join('') +
    Array.from(
      { length: Math.floor(mx / step) + 1 },
      (_, i) => `<text x="${x(i * step)}" y="${H - 24}" text-anchor="middle">${i * step}</text>`,
    ).join('') +
    `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">Revision rounds</text>` +
    (() => {
      const f = E.fit(pts.map((d) => ({ x: d.p.revisions, y: d.m })));
      if (!f || f.n < 8) return '';
      const x0 = Math.min(...pts.map((d) => d.p.revisions));
      const x1v = Math.max(...pts.map((d) => d.p.revisions));
      const Y = (v) => Math.min(hi, Math.max(lo, f.at0 + f.slope * v));
      return `<line x1="${x(x0)}" y1="${y(Y(x0))}" x2="${x(x1v)}" y2="${y(Y(x1v))}" stroke="var(--past)" stroke-width="2.500" stroke-linecap="round"/>`;
    })() +
    `<line x1="${L}" x2="${W - R}" y1="${y(tg)}" y2="${y(tg)}" stroke="var(--ink)" stroke-width="1.300" stroke-dasharray="3 4"/><text x="${W - R}" y="${y(tg) - 8}" class="halo" text-anchor="end">Target ${pct(tg)}</text>` +
    pts
      .map((d) => {
        /* overlapping dots share one tooltip, so no project is hidden */
        const near = pts
          .filter((o) => o.p.revisions === d.p.revisions && Math.abs(y(o.m) - y(d.m)) < 14)
          .sort((a, b) => b.m - a.m);
        const t = esc(
          `${d.p.revisions} revision rounds\n` +
            near
              .slice(0, 8)
              .map((o) => `${o.p.project}: ${pct(o.m)}`)
              .join('\n') +
            (near.length > 8 ? `\nand ${near.length - 8} more` : ''),
        );
        const c = d.m >= tg ? 'kept' : 'free';
        return `<g data-tip="${t}"><circle cx="${d.cx}" cy="${d.cy}" r="11" fill="transparent"/><circle cx="${d.cx}" cy="${d.cy}" r="${gap < 15 ? 4.5 : 6}" fill="var(--${c})" fill-opacity=".45" stroke="var(--${c})" stroke-width="2"/></g>`;
      })
      .join('') +
    '</svg>';
}

export function clientChart(el, cs) {
  const data = cs.filter((c) => c.revenue);
  if (!data.length) return;
  const W = el.clientWidth;
  const H = 370;
  const L = 50;
  const R = 18;
  const T = 16;
  const B = 46;
  const tg = state.settings.target;
  const mh = Math.max(...data.map((c) => c.hours), 1);
  const ty = ticks(
    Math.min(0, ...data.map((c) => c.margin)),
    Math.max(tg, ...data.map((c) => c.margin)),
  );
  const tx = ticks(0, Math.max(...data.map((c) => c.revenue)), W < 520 ? 3 : 5);
  const lo = ty[0];
  const hi = ty[ty.length - 1];
  const mx = tx[tx.length - 1];
  const x = (v) => L + (v / mx) * (W - L - R);
  const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const rad = (c) =>
    W < 520 ? 5 + Math.sqrt(c.hours / mh) * 12 : 8 + Math.sqrt(c.hours / mh) * 20;
  const boxes = data.map((c) => [
    x(c.revenue) - rad(c),
    y(c.margin) - rad(c),
    x(c.revenue) + rad(c),
    y(c.margin) + rad(c),
  ]);
  boxes.push(W < 520 ? [W - R - 72, y(tg) - 20, W - R, y(tg)] : [L, y(tg) - 20, L + 78, y(tg)]);
  /* put each name where it touches nothing else */
  const label = (c) => {
    const w = c.name.length * 7.2 + 4;
    const cx = x(c.revenue);
    const cy = y(c.margin);
    const r = rad(c);
    const spots = [
      [cx + r + 5, cy + 5, 'start'],
      [cx - r - 5, cy + 5, 'end'],
      [cx, cy - r - 7, 'middle'],
      [cx, cy + r + 16, 'middle'],
      [L + 4, cy + r + 16, 'start'],
      [L, cy - r - 6, 'start'],
      [L, cy + r + 13, 'start'],
    ];
    const box = ([a, b, t]) => {
      const x0 = t === 'start' ? a : t === 'end' ? a - w : a - w / 2;
      return [x0, b - 13, x0 + w, b + 4];
    };
    const free = (s) => {
      const q = box(s);
      return (
        q[0] >= L &&
        q[2] <= W &&
        q[1] >= 0 &&
        q[3] <= H - B + 4 &&
        !boxes.some((k) => q[0] < k[2] && q[2] > k[0] && q[1] < k[3] && q[3] > k[1])
      );
    };
    const s = spots.find(free);
    if (!s) return '';
    boxes.push(box(s));
    return `<text class="v halo" x="${s[0]}" y="${s[1]}" text-anchor="${s[2]}" pointer-events="none">${esc(c.name)}</text>`;
  };
  el.innerHTML =
    /* HTML */ `<svg height="${H}" role="img" aria-label="Client margin against billing; figures are in the table below"><defs>${fade('b-kept', 'kept', 0.62, 0.16)}${fade('b-free', 'free', 0.62, 0.16)}${fade('good-c', 'kept', 0.09, 0.02)}</defs><rect x="${L}" y="${T}" width="${W - L - R}" height="${Math.max(0, y(tg) - T)}" fill="url(#good-c)"/>` +
    ty
      .map(
        (t) =>
          `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--${t === 0 ? 'rule' : 'grid'})"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${pct(t)}</text>`,
      )
      .join('') +
    tx
      .map((t) => `<text x="${x(t)}" y="${H - 24}" text-anchor="middle">${eur(t)}</text>`)
      .join('') +
    `<text x="${(L + W - R) / 2}" y="${H - 3}" text-anchor="middle">Billed</text>` +
    `<line x1="${L}" x2="${W - R}" y1="${y(tg)}" y2="${y(tg)}" stroke="var(--ink)" stroke-width="1.300" stroke-dasharray="3 4"/><text x="${W < 520 ? W - R : L + 6}" y="${y(tg) - 7}" class="halo" text-anchor="${W < 520 ? 'end' : 'start'}">Target ${pct(tg)}</text>` +
    data
      .map(
        (c) =>
          `<a href="#clients/${encodeURIComponent(c.name)}" aria-label="${esc(c.name)}, ${pct(c.margin)} margin" data-tip="${esc(`${c.name}\n${eur(c.revenue)} billed, ${pct(c.margin)} margin\n${c.hours} hours, ${eur(c.profit)} profit`)}"><circle cx="${x(c.revenue)}" cy="${y(c.margin)}" r="${rad(c)}" fill="url(#b-${c.margin >= tg ? 'kept' : 'free'})" stroke="var(--${c.margin >= tg ? 'kept' : 'free'})" stroke-width="2.500"/></a>`,
      )
      .join('') +
    data.map(label).join('') +
    '</svg>';
}

export function budgetChart(el, cv, total) {
  const W = el.clientWidth;
  const H = 330;
  const L = 66;
  const R = 18;
  const T = 26;
  const B = 46;
  const P = cv.pts;
  const all = P.flatMap((p) => [p.best, p.past]);
  const x0 = P[0].total;
  const x9 = P[P.length - 1].total;
  /* the gap between the lines is the point, so this axis does not have to start at zero */
  const tk = ticks(Math.min(...all), Math.max(...all));
  const lo = tk[0];
  const hi = tk[tk.length - 1];
  const x = (v) => L + ((v - x0) / (x9 - x0)) * (W - L - R);
  const y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
  const path = (k) =>
    P.map((p, i) => (i ? 'L' : 'M') + x(p.total).toFixed(1) + ' ' + y(p[k]).toFixed(1)).join('');
  const n = W < 520 ? 3 : 5;
  const mark = (v, t, dy) =>
    `<line x1="${x(v)}" x2="${x(v)}" y1="${T - 6}" y2="${H - B}" stroke="var(--ink)" stroke-width="1.3" stroke-dasharray="3 4"/><text x="${x(v)}" y="${dy}" text-anchor="middle">${t}</text>`;
  const here = P.reduce((a, p) => (Math.abs(p.total - total) < Math.abs(a.total - total) ? p : a));
  /* name both values at the chosen budget, on the side where the lines leave room */
  const ends =
    spot(x(here.total), y(here.past), 'past') +
    spot(x(here.total), y(here.best), 'tools') +
    `<text class="v halo" x="${x(here.total) - 12}" y="${y(here.best) - 10}" text-anchor="end">${eur(here.best)}</text><text class="v halo" x="${x(here.total) + 12}" y="${y(here.past) + 20}">${eur(here.past)}</text>`;
  const inside = total >= x0 && total <= x9 && Math.abs(total - cv.now) > (x9 - x0) * 0.02;
  const near = inside && Math.abs(x(total) - x(cv.now)) < 120;
  el.innerHTML =
    /* HTML */ `<svg height="${H}" role="img" aria-label="Expected profit at different budgets, for the suggested and the past split. ${esc(cv.text)}"><defs>${fade('gap', 'tools', 0.12, 0.6, true)}</defs>` +
    tk
      .map(
        (t) =>
          `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${eur(t)}</text>`,
      )
      .join('') +
    Array.from({ length: n }, (_, i) => x0 + ((x9 - x0) * i) / (n - 1))
      .map(
        (v, i) =>
          `<text x="${x(v)}" y="${H - 24}" text-anchor="${i === n - 1 ? 'end' : i ? 'middle' : 'start'}">${eur(v)}</text>`,
      )
      .join('') +
    `<text x="${(L + W - R) / 2}" y="${H - 3}" text-anchor="middle">Total ad budget</text>` +
    mark(cv.now, near ? 'Past' : 'Past spend', 13) +
    (inside ? mark(total, near ? 'Yours' : 'Your budget', 13) : '') +
    `<path d="${path('past')}L${P.slice()
      .reverse()
      .map((p) => x(p.total).toFixed(1) + ' ' + y(p.best).toFixed(1))
      .join(
        'L',
      )}Z" fill="url(#gap)"/><path d="${path('past')}" fill="none" stroke="var(--past)" stroke-width="2.500" stroke-linecap="round"/><path d="${path('best')}" fill="none" stroke="var(--tools)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${ends}` +
    `<line class="cx" y1="${T}" y2="${H - B}" stroke="var(--soft)" hidden/><rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" id="hit5"/></svg>`;
  const hit = el.querySelector('#hit5');
  const cx = el.querySelector('.cx');
  const show = (ev) => {
    const px = ev.clientX - el.getBoundingClientRect().left;
    const i = Math.max(
      0,
      Math.min(P.length - 1, Math.round(((px - L) / (W - L - R)) * (P.length - 1))),
    );
    const p = P[i];
    cx.setAttribute('x1', x(p.total));
    cx.setAttribute('x2', x(p.total));
    cx.removeAttribute('hidden');
    tip(`${eur(p.total)} budget\nSuggested split ${eur(p.best)}\nPast split ${eur(p.past)}`, ev);
  };
  hit.addEventListener('pointermove', show);
  hit.addEventListener('pointerdown', show);
  hit.addEventListener('pointerleave', () => {
    cx.setAttribute('hidden', '');
    tip();
  });
}

export function channelChart(el, ch) {
  const W = el.clientWidth;
  const L = Math.min(150, W * 0.4);
  const R = 46;
  const row = 52;
  const bar = 28;
  const T = 30;
  const H = T + ch.length * row;
  const be = ch[0].breakEven;
  const max = Math.max(...ch.map((c) => c.fullRoas || 0), be) * 1.04;
  const x = (v) => L + (v / max) * (W - L - R);
  const cut = Math.floor((L - 6) / 7.2);
  el.innerHTML =
    /* HTML */ `<svg height="${H}" role="img" aria-label="Return by channel against break-even; figures are in the table below"><defs>${fade('r-fees', 'fees', 0.08, 0.6, true)}${fade('r-free', 'free', 0.08, 0.6, true)}</defs>` +
    ch
      .map((c, i) => {
        const y = T + i * row + (row - bar) / 2;
        const w = x(c.fullRoas || 0) - L;
        const k = c.fullRoas < be ? 'free' : 'fees';
        return `<g class="pickable" data-focus="${esc(c.name)}" data-tip="${esc(`${c.name}\n${x1(c.fullRoas)} on ${eur(c.invested)} invested\n${eur(c.profit)} ${c.profit < 0 ? 'lost' : 'profit'}`)}"><rect x="0" y="${y - 10}" width="${W}" height="${row - 4}" fill="transparent"/><text x="0" y="${y + bar / 2 + 5}" class="v">${esc(c.name.length > cut ? c.name.slice(0, cut - 1) + '…' : c.name)}</text><rect x="${L}" y="${y}" width="${W - L - R}" height="${bar}" rx="7" fill="var(--band)"/>${w > 3 ? `<rect x="${L}" y="${y}" width="${w}" height="${bar}" fill="url(#r-${k})"/><rect x="${L + w - 3}" y="${y}" width="3" height="${bar}" rx="1.500" fill="var(--${k})"/>` : ''}<text class="v" x="${W}" y="${y + bar / 2 + 5}" text-anchor="end">${x1(c.fullRoas)}</text></g>`;
      })
      .join('') +
    `<line x1="${x(be)}" x2="${x(be)}" y1="${T - 8}" y2="${H}" stroke="var(--ink)" stroke-width="1.300" stroke-dasharray="3 4"/><text x="${x(be)}" y="13" text-anchor="middle">Break-even ${x1(be)}</text>` +
    '</svg>';
}
