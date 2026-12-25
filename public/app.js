(function () {
  'use strict';
  const E = window.Engine, $ = s => document.querySelector(s);
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const eur = n => (n < -0.5 ? '−' : '') + '€' + Math.abs(Math.round(n)).toLocaleString('en-GB');
  const pct = n => (n == null ? 'n/a' : (Math.round(n * 100) < 0 ? '−' : '') + Math.abs(Math.round(n * 100)) + '%');
  const x1 = n => (n == null ? 'n/a' : n.toFixed(1) + 'x');
  const money = n => `<span${n < -0.5 ? ' class="neg"' : ''}>${eur(n)}</span>`;
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const mon = m => MONTHS[+m.slice(5) - 1] + ' ' + m.slice(2, 4);
  const PARTS = [['kept', 'Kept as profit', 'profit'], ['free', 'Freelancers', 'freelancers'], ['fees', 'Platform fees', 'fees'], ['tools', 'Tools', 'tools'], ['time', 'Your own time', 'time']];

  /* ---------- State ---------- */
  const KEY = 'market-muse-v1';
  const DEFAULTS = { rate: 25, target: 0.35, gross: 0.6, hide: false };
  const state = { period: 'all', by: 'channel', plan: { brand: '', total: null, b: 0.7, cap: 0.4 }, report: { kind: 'studio', client: '' }, quote: null, whatIf: {}, log: [], sync: { user: null, etag: null, dirty: false } };
  const within = (v, lo, hi, d) => (Number.isFinite(v) && v >= lo && v <= hi ? v : d);
  /* Everything read from storage or an account passes through here. */
  function apply(d) {
    const s = d && d.settings || {}, own = d && d.own || {};
    state.settings = { rate: within(s.rate, 0, 1000, DEFAULTS.rate), target: within(s.target, 0, 0.9, DEFAULTS.target), gross: within(s.gross, 0.01, 1, DEFAULTS.gross), hide: !!s.hide };
    state.own = { projects: !!own.projects, campaigns: !!own.campaigns };
    const any = isOwn();
    /* never mix real and invented rows */
    state.log = []; state.whatIf = {};
    state.projects = any ? E.clean('projects', d.projects) : Sample.projects;
    state.campaigns = any ? E.clean('campaigns', d.campaigns) : Sample.campaigns;
    state.plan.total = null;
  }
  const isOwn = () => state.own.projects || state.own.campaigns;
  const snapshot = () => ({ settings: state.settings, own: state.own, projects: isOwn() ? state.projects : [], campaigns: isOwn() ? state.campaigns : [] });
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage unavailable: start from sample data */ }
  apply(stored); if (stored && stored.sync) Object.assign(state.sync, stored.sync);
  function store() { try { localStorage.setItem(KEY, JSON.stringify({ ...snapshot(), sync: state.sync })); return true; } catch { return false; } }
  /* Call after every change the user makes. */
  function save() { state.sync.dirty = true; const ok = store(); if (window.Cloud) Cloud.changed(); return ok; }
  function change(kind, rows) {
    if (!isOwn()) { state.projects = []; state.campaigns = []; }
    state[kind] = rows; state.own[kind] = true; state.log = []; state.plan.total = null;
    return save();
  }
  function letter(i) { return i < 26 ? String.fromCharCode(65 + i) : letter(Math.floor(i / 26) - 1) + letter(i % 26); }
  function rows() {
    const last = [...state.projects, ...state.campaigns].reduce((m, r) => (r.month > m ? r.month : m), ''), n = Number(state.period);
    const from = n && last ? E.shiftMonth(last, 1 - n) : '', before = from && E.shiftMonth(from, -n);
    let p = state.projects, c = state.campaigns;
    if (state.settings.hide) {
      const names = [...new Set([...p, ...c].map(r => r.client))].sort(), alias = new Map(names.map((n, i) => [n, 'Client ' + letter(i)]));
      p = p.map((r, i) => ({ ...r, client: alias.get(r.client), project: 'Project ' + (i + 1) }));
      c = c.map((r, i) => ({ ...r, client: alias.get(r.client), campaign: 'Campaign ' + (i + 1) }));
    }
    return { p: p.filter(r => r.month >= from), c: c.filter(r => r.month >= from), prev: before ? p.filter(r => r.month >= before && r.month < from) : [] };
  }

  /* ---------- Pieces ---------- */
  function strip(e, tall) {
    const whole = Math.max(e.revenue, e.cost) || 1;
    return `<div class="strip ${tall ? 'tall' : 'row'}" role="img" aria-label="${esc(PARTS.map(([, n, k]) => `${n} ${eur(e[k])}`).join(', '))}">` +
      PARTS.filter(([, , k]) => e[k] > 0).map(([c, n, k]) => {
        const share = e[k] / whole;
        return `<div class="clip k-${c}" style="flex:${share} 1 0" data-tip="${esc(`${n}\n${eur(e[k])}, ${e.revenue ? pct(e[k] / e.revenue) + ' of billing' : 'nothing billed'}`)}">${tall && share > 0.075 && e.revenue ? `<b>${pct(e[k] / e.revenue)}</b>` : ''}</div>`;
      }).join('') + '</div>';
  }
  const clientLink = n => `<a class="plain" href="#clients/${encodeURIComponent(n)}">${esc(n)}</a>`;
  const legend = () => `<ul class="legend">${PARTS.map(([c, n]) => `<li><i class="k-${c}"></i>${n}</li>`).join('')}</ul>`;
  const table = (head, body) => `<div class="scroll" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${head.map(h => `<th scope="col"${h[0] === '<' ? ' class="l"' : ''}>${h === 'Edit' ? h : `<button type="button" class="sort">${h.replace('<', '')}</button>`}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div>`;
  const empty = what => `<h1>No ${what} in this period</h1><p class="lede">Choose a longer period, or <a href="#data">add ${what}</a>.</p>`;
  const ICON = {
    overview: '<path d="M4 19V9M10 19V5M16 19v-7M21 19H2"/>', clients: '<circle cx="9" cy="8" r="3.5"/><path d="M2.500 20c.6-4 3-6 6.500-6s5.900 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18.500 14.500c1.800.9 2.800 2.700 3 5.500"/>',
    production: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.500v5l4.500-2.500z"/>', campaigns: '<path d="M4 10v4l11 5V5zM15 9.500a3 3 0 0 1 0 5M7 15.500V20h3v-3"/>',
    budget: '<path d="M4 7h10M18 7h2M4 17h3M11 17h9"/><circle cx="16" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', ask: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
    report: '<path d="M6 3h8l4 4v14H6zM9 12h6M9 16h6"/>', data: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.700 3.100 3 7 3s7-1.300 7-3V6M5 12c0 1.700 3.100 3 7 3s7-1.300 7-3"/>',
    method: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 8v.1"/>', home: '<path d="M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z"/>' };
  const icon = k => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
  const pill = (k, t) => `<p class="pill">${icon(k)}${t}</p>`;
  /* A small filled line with a readout on hover. labels: one line of text per point. */
  let areaId = 0;
  function area(vals, color, labels = []) {
    if (!vals.length) vals = [0]; if (vals.length < 2) { vals = [vals[0], vals[0]]; labels = [labels[0], labels[0]]; }
    const lo = Math.min(0, ...vals), hi = Math.max(...vals, lo + 1e-9), id = 'a' + ++areaId, ys = vals.map(v => +(6 + (hi - v) / (hi - lo) * 90).toFixed(2)), pt = ys.map((y, i) => `${(i / (vals.length - 1) * 100).toFixed(2)} ${y}`);
    return `<span class="spark" style="--c:var(--${color})" data-spark="${esc(JSON.stringify({ ys, labels }))}"><svg class="area" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--${color})" stop-opacity=".55"/><stop offset="1" stop-color="var(--${color})" stop-opacity="0"/></linearGradient></defs><path d="M${pt.join('L')}L100 100L0 100Z" fill="url(#${id})"/><path d="M${pt.join('L')}" fill="none" stroke="var(--${color})" stroke-width="2.500" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><i hidden></i></span>`;
  }
  const learn = t => (t ? `<p class="learn">${icon('home')}<span>${esc(t)}</span></p>` : '');

  /* Calendar months from first to last, with empty months as zero. */
  function byMonth(rows, f) {
    const ms = rows.map(r => r.month).sort(); if (!ms.length) return [];
    const out = []; let m = E.shiftMonth(ms[ms.length - 1], -23); if (ms[0] > m) m = ms[0];
    for (; m <= ms[ms.length - 1]; m = E.shiftMonth(m, 1)) out.push({ m, v: rows.filter(r => r.month === m).reduce((t, r) => t + f(r), 0) });
    return out;
  }
  /* Latest half against the half before, up to 6 months each. */
  function trend(ser, upGood = true) {
    const n = Math.min(6, Math.floor(ser.length / 2)), add = a => a.reduce((t, x) => t + x.v, 0); if (!n) return '';
    const b = ser.slice(-n), a = ser.slice(-2 * n, -n), was = add(a), d = was > 0 ? Math.round((add(b) / was - 1) * 100) : null; if (d == null) return '';
    const span = q => (q.length > 1 ? mon(q[0].m).slice(0, 3) + '–' : '') + mon(q[q.length - 1].m);
    return `<p class="trend"><span class="${d === 0 ? 'flat' : upGood === null ? 'flat' : d > 0 === upGood ? 'up' : 'down'}"><i aria-hidden="true">${d > 0 ? '↑' : d < 0 ? '↓' : '='}</i>${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}%</span> <small>${span(b)} vs ${span(a)}</small></p>`;
  }
  const mini = (cls, name, value, note, art) => `<div class="mini ${cls}"><span>${name}</span><strong>${value}</strong>${note}${art}</div>`;

  function ticks(lo, hi, n = 4) {
    const raw = (hi - lo) / n || 1, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find(m => m * mag >= raw) * mag;
    const out = []; for (let v = Math.floor(lo / step) * step; v < hi + step * 0.999; v += step) out.push(+v.toFixed(6));
    return out;
  }

  function monthChart(el, ms, pick) {
    const W = el.clientWidth, H = 250, L = 62, R = 14, T = 14, B = 30;
    const vals = ms.flatMap(m => [m.revenue, m.profit]), tk = ticks(Math.min(0, ...vals), Math.max(...vals, 1));
    const lo = tk[0], hi = tk[tk.length - 1], x = i => L + (ms.length > 1 ? i * (W - L - R) / (ms.length - 1) : (W - L - R) / 2), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const every = Math.ceil(ms.length / Math.max(2, Math.floor((W - L) / 62)));
    const fill = (k, c) => ms.length < 2 ? '' : `<defs><linearGradient id="g-${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--${c})" stop-opacity=".38"/><stop offset="1" stop-color="var(--${c})" stop-opacity="0"/></linearGradient></defs><path d="${ms.map((m, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(m[k])).join('')}L${x(ms.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z" fill="url(#g-${k})"/>`;
    const line = (k, c) => fill(k, c) + `<path d="${ms.map((m, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(m[k])).join('')}" fill="none" stroke="var(--${c})" stroke-width="2" stroke-linejoin="round"/>` + ms.map((m, i) => `<circle cx="${x(i)}" cy="${y(m[k])}" r="4" fill="var(--${c})" stroke="var(--page)" stroke-width="2"/>`).join('');
    el.innerHTML = `<svg height="${H}" role="img" aria-label="Billed and profit by month; figures are in the table below">` +
      tk.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--${t === 0 ? 'rule' : 'grid'})"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${eur(t)}</text>`).join('') +
      ms.map((m, i) => i % every ? '' : `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${mon(m.name)}</text>`).join('') +
      `<line id="cross" y1="${T}" y2="${H - B}" stroke="var(--soft)" hidden/>` + line('revenue', 'free') + line('profit', 'kept') +
      `<rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" id="hit"/></svg>`;
    const hit = el.querySelector('#hit'), cross = el.querySelector('#cross');
    hit.addEventListener('pointermove', ev => {
      const px = ev.clientX - el.getBoundingClientRect().left;
      const i = ms.length > 1 ? Math.max(0, Math.min(ms.length - 1, Math.round((px - L) / (W - L - R) * (ms.length - 1)))) : 0;
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.removeAttribute('hidden');
      tip(`${mon(ms[i].name)}\nBilled ${eur(ms[i].revenue)}\nProfit ${eur(ms[i].profit)}`, ev);
    });
    hit.addEventListener('pointerleave', () => { cross.setAttribute('hidden', ''); tip(); });
    hit.style.cursor = 'pointer';
    hit.addEventListener('click', ev => { const px = ev.clientX - el.getBoundingClientRect().left; pick(ms[ms.length > 1 ? Math.max(0, Math.min(ms.length - 1, Math.round((px - L) / (W - L - R) * (ms.length - 1)))) : 0]); });
  }

  function revisionChart(el, ps) {
    const W = el.clientWidth, H = 280, L = 50, R = 14, T = 12, B = 46, rate = state.settings.rate;
    const pts = ps.filter(p => p.revenue > 0).map(p => ({ p, m: E.economics([p], rate).margin }));
    if (!pts.length) return;
    const tk = ticks(Math.min(0, ...pts.map(d => d.m)), Math.max(...pts.map(d => d.m), 0.1)), lo = tk[0], hi = tk[tk.length - 1], mx = Math.max(...ps.map(p => p.revisions), 1);
    const x = v => L + 12 + v / mx * (W - L - R - 24), y = v => T + (hi - v) / (hi - lo) * (H - T - B), step = Math.ceil(mx / 10);
    el.innerHTML = `<svg height="${H}" role="img" aria-label="Margin against revision rounds, one dot per project; figures are in the projects table">` +
      tk.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--${t === 0 ? 'rule' : 'grid'})"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${pct(t)}</text>`).join('') +
      Array.from({ length: Math.floor(mx / step) + 1 }, (_, i) => `<text x="${x(i * step)}" y="${H - 24}" text-anchor="middle">${i * step}</text>`).join('') +
      `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">Revision rounds</text>` +
      (() => { const f = E.fit(pts.map(d => ({ x: d.p.revisions, y: d.m }))); if (!f || f.n < 8) return ''; const x0 = Math.min(...pts.map(d => d.p.revisions)), x1v = Math.max(...pts.map(d => d.p.revisions)), Y = v => Math.min(hi, Math.max(lo, f.at0 + f.slope * v)); return `<line x1="${x(x0)}" y1="${y(Y(x0))}" x2="${x(x1v)}" y2="${y(Y(x1v))}" stroke="var(--soft)" stroke-width="1.500" stroke-dasharray="5 4"/>`; })() +
      pts.map(d => { /* overlapping dots share one tooltip, so no project is hidden */
        const near = pts.filter(o => o.p.revisions === d.p.revisions && Math.abs(y(o.m) - y(d.m)) < 14).sort((a, b) => b.m - a.m);
        const t = esc(`${d.p.revisions} revision rounds\n` + near.slice(0, 8).map(o => `${o.p.project}: ${pct(o.m)}`).join('\n') + (near.length > 8 ? `\nand ${near.length - 8} more` : '')); return `<g data-tip="${t}"><circle cx="${x(d.p.revisions)}" cy="${y(d.m)}" r="13" fill="transparent"/><circle cx="${x(d.p.revisions)}" cy="${y(d.m)}" r="5.5" fill="var(--kept)" stroke="var(--page)" stroke-width="2"/></g>`; }).join('') + '</svg>';
  }

  function clientChart(el, cs) {
    const data = cs.filter(c => c.revenue); if (!data.length) return;
    const W = el.clientWidth, H = 330, L = 50, R = 18, T = 16, B = 46, tg = state.settings.target, mh = Math.max(...data.map(c => c.hours), 1);
    const ty = ticks(Math.min(0, ...data.map(c => c.margin)), Math.max(tg, ...data.map(c => c.margin))), tx = ticks(0, Math.max(...data.map(c => c.revenue)), W < 520 ? 3 : 5), lo = ty[0], hi = ty[ty.length - 1], mx = tx[tx.length - 1];
    const x = v => L + v / mx * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B), rad = c => 6 + Math.sqrt(c.hours / mh) * 15, boxes = data.map(c => [x(c.revenue) - rad(c), y(c.margin) - rad(c), x(c.revenue) + rad(c), y(c.margin) + rad(c)]);
    /* put each name where it touches nothing else */
    const label = c => {
      const w = c.name.length * 7.2 + 4, cx = x(c.revenue), cy = y(c.margin), r = rad(c), spots = [[cx + r + 5, cy + 5, 'start'], [cx - r - 5, cy + 5, 'end'], [cx, cy - r - 7, 'middle'], [cx, cy + r + 16, 'middle'], [L + 4, cy + r + 16, 'start']];
      const box = ([a, b, t]) => { const x0 = t === 'start' ? a : t === 'end' ? a - w : a - w / 2; return [x0, b - 13, x0 + w, b + 4]; };
      const free = s => { const q = box(s); return q[0] >= L && q[2] <= W && q[1] >= 0 && q[3] <= H - B + 4 && !boxes.some(k => q[0] < k[2] && q[2] > k[0] && q[1] < k[3] && q[3] > k[1]); };
      const s = spots.find(free); if (!s) return ''; boxes.push(box(s)); return `<text class="v halo" x="${s[0]}" y="${s[1]}" text-anchor="${s[2]}" pointer-events="none">${esc(c.name)}</text>`;
    };
    el.innerHTML = `<svg height="${H}" role="img" aria-label="Client margin against billing; figures are in the table below">` +
      ty.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--${t === 0 ? 'rule' : 'grid'})"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${pct(t)}</text>`).join('') +
      tx.map(t => `<text x="${x(t)}" y="${H - 24}" text-anchor="middle">${eur(t)}</text>`).join('') + `<text x="${(L + W - R) / 2}" y="${H - 3}" text-anchor="middle">Billed</text>` +
      `<line x1="${L}" x2="${W - R}" y1="${y(tg)}" y2="${y(tg)}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="4 3"/><text x="${L + 6}" y="${y(tg) - 7}" class="halo">Target ${pct(tg)}</text>` +
      data.map(c => `<a href="#clients/${encodeURIComponent(c.name)}" aria-label="${esc(c.name)}, ${pct(c.margin)} margin" data-tip="${esc(`${c.name}\n${eur(c.revenue)} billed, ${pct(c.margin)} margin\n${c.hours} hours, ${eur(c.profit)} profit`)}"><circle cx="${x(c.revenue)}" cy="${y(c.margin)}" r="${rad(c)}" fill="var(--${c.margin >= tg ? 'kept' : 'free'})" fill-opacity=".8" stroke="var(--page)" stroke-width="2"/></a>`).join('') + data.map(label).join('') + '</svg>';
  }

  function budgetChart(el, cv, total) {
    const W = el.clientWidth, H = 280, L = 66, R = 18, T = 26, B = 46, P = cv.pts, all = P.flatMap(p => [p.best, p.past]), x0 = P[0].total, x9 = P[P.length - 1].total;
    /* the gap between the lines is the point, so this axis does not have to start at zero */
    const tk = ticks(Math.min(...all), Math.max(...all)), lo = tk[0], hi = tk[tk.length - 1], x = v => L + (v - x0) / (x9 - x0) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const path = k => P.map((p, i) => (i ? 'L' : 'M') + x(p.total).toFixed(1) + ' ' + y(p[k]).toFixed(1)).join(''), n = W < 520 ? 3 : 5;
    const mark = (v, t, dy) => `<line x1="${x(v)}" x2="${x(v)}" y1="${T - 6}" y2="${H - B}" stroke="var(--ink)" stroke-width="1.3" stroke-dasharray="4 3"/><text x="${x(v)}" y="${dy}" text-anchor="middle">${t}</text>`;
    const inside = total >= x0 && total <= x9 && Math.abs(total - cv.now) > (x9 - x0) * 0.02, near = inside && Math.abs(x(total) - x(cv.now)) < 120;
    el.innerHTML = `<svg height="${H}" role="img" aria-label="Expected profit at different budgets, for the suggested and the past split. ${esc(cv.text)}">` +
      tk.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)"/><text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${eur(t)}</text>`).join('') +
      Array.from({ length: n }, (_, i) => x0 + (x9 - x0) * i / (n - 1)).map((v, i) => `<text x="${x(v)}" y="${H - 24}" text-anchor="${i === n - 1 ? 'end' : i ? 'middle' : 'start'}">${eur(v)}</text>`).join('') + `<text x="${(L + W - R) / 2}" y="${H - 3}" text-anchor="middle">Total ad budget</text>` +
      mark(cv.now, near ? 'Past' : 'Past spend', 13) + (inside ? mark(total, near ? 'Yours' : 'Your budget', 13) : '') +
      `<path d="${path('past')}L${P.slice().reverse().map(p => x(p.total).toFixed(1) + ' ' + y(p.best).toFixed(1)).join('L')}Z" fill="var(--kept)" fill-opacity=".14"/><path d="${path('past')}" fill="none" stroke="var(--past)" stroke-width="2.500"/><path d="${path('best')}" fill="none" stroke="var(--kept)" stroke-width="2.500"/>` +
      `<line class="cx" y1="${T}" y2="${H - B}" stroke="var(--soft)" hidden/><rect x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent" id="hit5"/></svg>`;
    const hit = el.querySelector('#hit5'), cx = el.querySelector('.cx');
    const show = ev => { const px = ev.clientX - el.getBoundingClientRect().left, i = Math.max(0, Math.min(P.length - 1, Math.round((px - L) / (W - L - R) * (P.length - 1)))), p = P[i]; cx.setAttribute('x1', x(p.total)); cx.setAttribute('x2', x(p.total)); cx.removeAttribute('hidden'); tip(`${eur(p.total)} budget\nSuggested split ${eur(p.best)}\nPast split ${eur(p.past)}`, ev); };
    hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show); hit.addEventListener('pointerleave', () => { cx.setAttribute('hidden', ''); tip(); });
  }

  function channelChart(el, ch) {
    const W = el.clientWidth, L = Math.min(135, W * 0.36), R = 44, row = 46, T = 26, H = T + ch.length * row, be = ch[0].breakEven;
    const max = Math.max(...ch.map(c => c.fullRoas || 0), be) * 1.05, x = v => L + v / max * (W - L - R);
    const bar = (w, y) => { const r = Math.min(4, w); return `M${L} ${y}h${w - r}a${r} ${r} 0 0 1 ${r} ${r}v${20 - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - r)}z`; };
    el.innerHTML = `<svg height="${H}" role="img" aria-label="Return by channel against break-even; figures are in the table below">` +
      ch.map((c, i) => { const y = T + i * row + 10, w = x(c.fullRoas || 0) - L;
        return `<g class="pickable" data-focus="${esc(c.name)}" data-tip="${esc(`${c.name}\n${x1(c.fullRoas)} on ${eur(c.invested)} invested\n${eur(c.profit)} ${c.profit < 0 ? 'lost' : 'profit'}`)}"><rect x="0" y="${y - 10}" width="${W}" height="${row - 4}" fill="transparent"/><text x="0" y="${y + 15}" class="v">${esc(c.name.length > 17 ? c.name.slice(0, 16) + '…' : c.name)}</text>${w > 0 ? `<path d="${bar(w, y)}" fill="var(--kept)"/>` : ''}</g>`; }).join('') +
      `<line x1="${x(be)}" x2="${x(be)}" y1="${T - 6}" y2="${H}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="4 3"/><text x="${x(be)}" y="13" text-anchor="middle">Break-even ${x1(be)}</text>` + ch.map((c, i) => `<text class="v halo" pointer-events="none" x="${x(c.fullRoas || 0) + 8}" y="${T + i * row + 25}">${x1(c.fullRoas)}</text>`).join('') + '</svg>';
  }

  /* ---------- Views ---------- */
  const LEVEL = { bad: 'Fix', warn: 'Watch', good: 'Working', info: 'Note' };
  const views = {
    overview({ p, c, prev }) {
      const s = state.settings, f = E.findings(p, c, s);
      const list = f.length ? `<ul class="finds">${f.map(i => `<li><span class="tag ${i.level}">${LEVEL[i.level]}</span><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p><a href="#${i.client ? 'clients/' + encodeURIComponent(i.client) : i.view}">${i.client ? 'Test a fix' : 'See ' + i.view}</a></li>`).join('')}</ul>` : '<p class="note">Nothing stands out in this period.</p>';
      if (!p.length) return { html: empty('projects') + (c.length ? `<section><h2>What needs attention</h2>${list}</section>` : '') };
      const e = E.economics(p, s.rate), ms = E.monthly(p, s.rate), cs = E.group(p, 'client', s.rate).sort((a, b) => b.profit - a.profit), mx = Math.max(...cs.map(x => Math.abs(x.profit)), 1);
      const o = prev.length ? E.economics(prev, s.rate) : null;
      const delta = (now, was, pts) => { if (!o || was == null || now == null) return ''; const d = pts ? (now - was) * 100 : was > 0 ? (now / was - 1) * 100 : null; if (d == null) return ''; const r = Math.round(d); return `<span class="tag ${r > 0 ? 'good' : r < 0 ? 'bad' : 'info'}">${r > 0 ? 'Up' : r < 0 ? 'Down' : 'No change'}${r ? ' ' + Math.abs(r) + (pts ? ' points' : '%') : ''}</span>`; };
      const peak = f => ms.reduce((a, b) => (f(b) > f(a) ? b : a)), kpiNote = [`Best: ${mon(peak(m => m.revenue).name)}, ${eur(peak(m => m.revenue).revenue)}`, `Best: ${mon(peak(m => m.profit).name)}, ${eur(peak(m => m.profit).profit)}`,
        `${ms.filter(m => m.margin != null && m.margin >= s.target).length} of ${ms.length} months met ${pct(s.target)}`, e.earnedPerHour == null ? 'Add hours to see this' : `${eur(Math.abs(e.earnedPerHour - s.rate))} ${e.earnedPerHour >= s.rate ? 'above' : 'below'} your €${s.rate} rate`];
      const kpis = `<dl class="kpis">${[['Billed', eur(e.revenue), delta(e.revenue, o && o.revenue)], ['Profit', eur(e.profit), delta(e.profit, o && o.profit)], ['Margin', pct(e.margin), delta(e.margin, o && o.margin, true)], ['Earned per hour', e.earnedPerHour == null ? 'n/a' : eur(e.earnedPerHour), delta(e.earnedPerHour, o && o.earnedPerHour)]].map(([k, v, d], i) => `<div><dt>${k}</dt><dd>${v}</dd>${d}<small>${kpiNote[i]}</small>${area(ms.map(m => [m.revenue, m.profit, m.margin || 0, m.earnedPerHour || 0][i]), ['free', 'kept', 'fees', 'tools'][i], ms.map(m => mon(m.name) + '\n' + [eur(m.revenue) + ' billed', eur(m.profit) + ' profit', pct(m.margin) + ' margin', m.earnedPerHour == null ? 'No hours logged' : eur(m.earnedPerHour) + ' per hour'][i]))}</div>`).join('')}</dl><p class="note">${o ? `Compared with the ${state.period} months before.` : state.period === 'all' ? 'Choose 3 or 6 months above to compare with the period before.' : 'There are no projects in the period before to compare with.'}</p>`;
      return { html: `<h1>${e.profit >= 0 ? `You kept ${eur(e.profit)} of ${eur(e.revenue)} billed` : `You lost ${eur(-e.profit)} on ${eur(e.revenue)} billed`}</h1>
        <p class="lede">${e.n} projects, after paying freelancers, tools, platforms and yourself at €${s.rate} an hour.</p>
        ${kpis}<section><h2>Where each euro went</h2>${strip(e, true)}${legend()}${learn(E.insight.split(p, s))}</section>
        <div class="two"><section><h2>What needs attention</h2>${list}</section>
        <section><h2>Billed and kept by month</h2><ul class="legend"><li><i class="k-free"></i>Billed</li><li><i class="k-kept"></i>Profit</li></ul><div class="chart" id="c1"></div><div id="mDetail" aria-live="polite"><p class="note">Click a month to see its projects.</p></div>${learn(E.insight.months(p, s))}
        <details><summary>Show as a table</summary>${table(['Month', 'Billed', 'Profit', 'Margin'], ms.map(m => `<tr><td>${mon(m.name)}</td><td>${eur(m.revenue)}</td><td>${money(m.profit)}</td><td>${pct(m.margin)}</td></tr>`))}</details>
        <h2 class="gap2">Profit by client</h2><div class="bars">${cs.map(x => `<a href="#clients/${encodeURIComponent(x.name)}"><span>${esc(x.name)}</span><span class="track"><i class="${x.profit < 0 ? 'loss' : ''}" style="width:${Math.max(1, Math.abs(x.profit) / mx * 100)}%"></i></span><b>${eur(x.profit)}</b></a>`).join('')}</div>${learn(E.insight.share(p, s))}</section></div>`,
        draw: () => monthChart($('#c1'), ms, m => {
          $('#mDetail').innerHTML = `<h3>${mon(m.name)}: ${eur(m.profit)} from ${eur(m.revenue)}</h3><ul>${m.rows.map(r => ({ r, x: E.economics([r], s.rate) })).sort((a, b) => b.x.profit - a.x.profit).map(({ r, x }) => `<li><span>${esc(r.project)}, ${clientLink(r.client)}</span><b>${money(x.profit)}</b></li>`).join('')}</ul>`;
        }) };
    },
    clients({ p, c }, name) {
      if (name) return clientPage(p, c, name);
      if (!p.length) return { html: empty('projects') };
      const s = state.settings, cs = E.group(p, 'client', s.rate).sort((a, b) => b.profit - a.profit), top = cs[0], total = E.economics(p, s.rate);
      const under = cs.filter(c => c.revenue && c.margin < s.target);
      return { html: `<h1>${top.profit <= 0 ? 'No client is profitable yet' : total.profit <= 0 ? `${esc(top.name)} is your most profitable client` : `${esc(top.name)} brings in ${pct(top.profit / total.profit)} of your profit`}</h1>
        <p class="lede">${under.length ? `${under.length} of ${cs.length} clients fall short of your ${pct(s.target)} target margin.` : `Every client meets your ${pct(s.target)} target margin.`} Each bar splits what the client was billed; when costs exceed billing, there is no blue. Open a client to test new terms.</p>
        <section><h2>Big clients, good clients?</h2><p class="note">Each bubble is a client. Higher means a better margin, further right means more billing, and a larger bubble means more of your hours. Click one to open it.</p><div class="chart" id="c4"></div>${learn(E.insight.clients(p, s))}</section>
        <section>${legend()}${table(['Client', '<Where the money went', 'Billed', 'Profit', 'Margin', 'Earned per hour', 'Price change to hit target'], cs.map(c => {
          const need = E.priceFor(c.cost - c.fees, c.feeRate, s.target), up = need && c.revenue ? need / c.revenue - 1 : null;
          return `<tr><td>${clientLink(c.name)}</td><td class="strip-cell">${strip(c)}</td><td>${eur(c.revenue)}</td><td>${money(c.profit)}</td><td>${pct(c.margin)}</td><td>${c.earnedPerHour == null ? 'n/a' : eur(c.earnedPerHour)}</td><td>${up == null ? 'n/a' : up <= 0 ? 'On target' : '+' + Math.ceil(up * 100 - 1e-9) + '%'}</td></tr>`; }))}</section>
        <p class="note">“Earned per hour” is billing minus freelancers, tools and platform fees, divided by your hours.</p>`, draw: () => clientChart($('#c4'), cs) };
    },
    production({ p }) {
      if (!p.length) return { html: empty('projects') };
      const s = state.settings, ts = E.group(p, 'type', s.rate).sort((a, b) => (b.margin ?? -9) - (a.margin ?? -9));
      return { html: `<h1>${ts.length > 1 ? `${esc(ts[0].name)} work leaves the best margin` : 'What your work costs to make'}</h1>
        <p class="lede">Compare what each deliverable costs with what you charge, then price the next job from your own history.</p>
        <section><h2>What each deliverable costs</h2>${legend()}${table(['Deliverable', '<Where the money went', 'Projects', 'Units', 'Cost each', 'Price each', 'Earned per hour', 'Margin'], ts.map(t => `<tr><td>${esc(t.name)}</td><td class="strip-cell">${strip(t)}</td><td>${t.n}</td><td>${t.units}</td><td>${t.costPerUnit == null ? 'n/a' : eur(t.costPerUnit)}</td><td>${t.pricePerUnit == null ? 'n/a' : eur(t.pricePerUnit)}</td><td>${t.earnedPerHour == null ? 'n/a' : eur(t.earnedPerHour)}</td><td>${pct(t.margin)}</td></tr>`))}
        <p class="note" style="margin-top:12px">Cost includes your time but not platform fees, which depend on where the job was sold.</p>${learn(E.insight.types(p, s))}</section>
        <section><h2>Price the next job</h2><p class="note">Uses the average cost of similar projects in the selected period.</p>
        <div class="quote"><div class="fields">
          <label>Deliverable<select id="qType">${ts.map(t => `<option>${esc(t.name)}</option>`).join('')}</select></label>
          <label>Units<input id="qUnits" type="number" min="1" value="1"></label>
          <label>Revision rounds<input id="qRev" type="number" min="0" value="2"></label>
          <label>Hours per revision round<input id="qHrs" type="number" min="0" step="0.5" value="3"></label>
          <label>Platform fee, %<input id="qFee" type="number" min="0" max="90" value="0"></label></div>
          <div id="qOut" aria-live="polite"></div></div></section>
        <section><h2>Revisions and margin</h2><p class="note">Each dot is a project, and the line shows the overall direction. A pattern here is a reason to look closer, not proof that revisions alone cause it.</p><div class="chart" id="c2"></div>${learn(E.insight.revisions(p, s))}</section>
        <section><h2>Projects</h2>${table(['Project', '<Client', 'Month', 'Billed', 'Hours', 'Revisions', 'Profit', 'Margin'], p.map(r => ({ r, e: E.economics([r], s.rate) })).sort((a, b) => a.e.profit - b.e.profit).map(({ r, e }) => `<tr><td>${esc(r.project)}</td><td class="l">${esc(r.client)}</td><td>${mon(r.month)}</td><td>${eur(r.revenue)}</td><td>${r.hours}</td><td>${r.revisions}</td><td>${money(e.profit)}</td><td>${pct(e.margin)}</td></tr>`))}</section>`,
        draw: () => revisionChart($('#c2'), p),
        wire() {
          const num = id => Math.max(0, Number($(id).value) || 0);
          const run = () => {
            const q = E.quote(p, { type: $('#qType').value, units: num('#qUnits'), revisions: num('#qRev'), hoursPerRevision: num('#qHrs'), feeRate: num('#qFee') / 100, rate: s.rate, target: s.target });
            $('#qOut').innerHTML = q && q.price != null && Number.isFinite(q.price) ? `<h3>Charge at least</h3><p class="price">${eur(q.price)}</p><p>Expected cost ${eur(q.cost)}, plus fees and your ${pct(s.target)} margin. At your past prices this would be ${eur(q.pastPrice)}. Based on ${q.n} project${q.n > 1 ? 's' : ''} averaging ${q.avgRevisions.toFixed(1)} revision rounds.</p><button type="button" class="primary" id="mkQuote">Create a client quote</button>`
              : '<h3>No price works</h3><p>The platform fee and target margin together take the whole price. Lower one of them.</p>';
            if ($('#mkQuote')) $('#mkQuote').onclick = () => {
              const fee = num('#qFee') / 100, units = Math.max(1, num('#qUnits')), rev = num('#qRev');
              state.quote = { type: $('#qType').value, units, revisions: rev, cost: q.cost, fee, price: Math.ceil(q.price / 50) * 50, extra: Math.ceil((E.priceFor(num('#qHrs') * s.rate, fee, s.target) || 0) / 5) * 5, client: '', title: '', days: 14 };
              state.report.kind = 'quote'; location.hash = '#report';
            };
          };
          document.querySelectorAll('.quote input,.quote select').forEach(i => i.addEventListener('input', run)); run();
        } };
    },
    campaigns({ c }) {
      if (!c.length) return { html: empty('campaigns') };
      const g = state.settings.gross, all = E.campaign(c, g), by = state.by, what = by === 'client' ? 'Brand' : 'Channel', ch = E.campaignsBy(c, by, g).sort((a, b) => (b.fullRoas || 0) - (a.fullRoas || 0));
      const row = (x, name, extra = '') => `<tr><td>${esc(name)}</td>${extra}<td>${eur(x.spend)}</td><td>${eur(x.creative)}</td><td>${eur(x.revenue)}</td><td>${x1(x.roas)}</td><td>${x1(x.fullRoas)}</td><td>${money(x.profit)}</td><td>${pct(x.roi)}</td><td>${x.ctr == null ? 'n/a' : (x.ctr * 100).toFixed(1) + '%'}</td></tr>`;
      const heads = ['Ad spend', 'Creative', 'Sales', 'Return on ads', 'Return with creative', 'Profit', 'ROI', 'Click rate'];
      return { html: `<h1>${all.profit >= 0 ? `Campaigns made ${eur(all.profit)} after all costs` : `Campaigns lost ${eur(-all.profit)} after all costs`}</h1>
        <p class="lede">${c.length} campaigns, ${eur(all.invested)} invested in ads and creative, ${eur(all.revenue)} in sales. Profit assumes brands keep ${pct(g)} of each sale.</p>
        <section><div class="split"><h2>Sales per €1 invested, by ${what.toLowerCase()}</h2><div class="seg" role="group" aria-label="Compare by"><button type="button" data-by="channel" aria-pressed="${by === 'channel'}">Channels</button><button type="button" data-by="client" aria-pressed="${by === 'client'}">Brands</button></div></div><p class="note">Counts ad spend and creative cost. Bars that stop short of the line lose money. Click a bar to see only its campaigns.</p><div class="chart" id="c3"></div>${learn(E.insight.campaigns(c, by, state.settings))}</section>
        <section>${table([what, ...heads], ch.map(x => row(x, x.name).replace('<tr><td>' + esc(x.name) + '</td>', () => `<tr><td><button type="button" class="text" data-focus="${esc(x.name)}">${esc(x.name)}</button></td>`)))}</section>
        <section id="campList"><div class="split"><h2>Campaigns</h2><button type="button" id="showAll" hidden>Show all campaigns</button></div>${table(['Campaign', '<Brand', '<Channel', ...heads], c.map(r => ({ r, x: E.campaign([r], g) })).sort((a, b) => b.x.profit - a.x.profit).map(({ r, x }) => row(x, r.campaign, `<td class="l">${esc(r.client)}</td><td class="l">${esc(r.channel)}</td>`)))}</section>
        <p class="note">Sales are the figures reported for each campaign. Ad platforms can credit the same sale more than once.</p>`,
        draw: () => channelChart($('#c3'), ch),
        wire() {
          document.querySelectorAll('[data-by]').forEach(b => b.onclick = () => { state.by = b.dataset.by; render(); $(`[data-by="${state.by}"]`).focus(); });
          const only = name => {
            document.querySelectorAll('#campList tbody tr').forEach(r => { r.hidden = name != null && r.cells[by === 'client' ? 1 : 2].textContent !== name; });
            $('#campList h2').textContent = name == null ? 'Campaigns' : `${name} campaigns`; $('#showAll').hidden = name == null;
          };
          $('#c3').addEventListener('click', ev => { const g = ev.target.closest('[data-focus]'); if (g) { only(g.dataset.focus); $('#campList').scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } });
          document.querySelectorAll('button[data-focus]').forEach(b => b.onclick = () => only(b.dataset.focus));
          $('#showAll').onclick = () => only(null);
        } };
    },
    budget({ c }) {
      const g = state.settings.gross, P = state.plan;
      if (!c.length) return { html: empty('campaigns') };
      const spendOf = b => c.filter(x => x.client === b).reduce((t, x) => t + x.spend, 0), chOf = b => new Set(c.filter(x => x.client === b).map(x => x.channel)).size;
      const brands = [...new Set(c.map(x => x.client))].sort((a, b) => (chOf(b) > 1) - (chOf(a) > 1) || spendOf(b) - spendOf(a));
      if (!brands.includes(P.brand)) { P.brand = brands[0]; P.total = null; }
      c = c.filter(x => x.client === P.brand);
      const now = spendOf(P.brand), total = P.total == null ? now : P.total, single = chOf(P.brand) < 2;
      const pick = `<label>Brand<select id="pBrand">${brands.map(b => `<option${b === P.brand ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
      const wireBrand = () => { $('#pBrand').onchange = e => { P.brand = e.target.value; P.total = null; render(); $('#pBrand').focus(); }; };
      const r = E.plan(c, { gross: g, total, b: P.b, cap: P.cap });
      if (!r) return { html: `<h1>${esc(P.brand)} has no sales to plan from</h1><p class="lede">The planner needs at least one campaign with both spend and sales.</p><div class="fields">${pick}</div>`, wire: wireBrand };
      const curve = E.budgetCurve(c, { gross: g, b: P.b, cap: P.cap });
      const gain = r.after - r.before, others = [0.5, 0.7, 0.85].map(r.gainIf), lo = Math.min(...others), hi = Math.max(...others);
      const rows = r.channels.slice().sort((a, b) => (b.next - b.now) - (a.next - a.now));
      const topS = Math.max(...r.channels.flatMap(x => [x.now, x.next]), 1);
      const excluded = new Set(c.map(x => x.channel)).size - r.channels.length;
      return { html: `<h1>${gain > 1 ? `${esc(P.brand)} could gain about ${eur(gain)} in profit` : gain < -1 ? `This budget would lower ${esc(P.brand)}’s profit by ${eur(-gain)}` : `${esc(P.brand)}’s budget is already well placed`}</h1>
        <p class="lede">Based on ${eur(r.now)} of the brand’s past ad spend${single ? ' on one channel, so the plan can only change how much to spend, not where' : ''}. Brands are planned one at a time, because each pays for its own ads. It is an estimate for planning, so test a shift with a small budget before moving everything.</p>
        <div class="quote planner"><div class="fields">${pick}
          <label>Total ad budget, €<input id="pTotal" type="number" min="0" step="100" value="${Math.round(total)}"></label>
          <label>Largest change per channel<select id="pCap">${[[0.2, '20%'], [0.4, '40%'], [0.6, '60%']].map(([v, t]) => `<option value="${v}"${v === P.cap ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
          <label>How fast returns fall<select id="pB">${[[0.85, 'Slowly'], [0.7, 'Moderately'], [0.5, 'Quickly']].map(([v, t]) => `<option value="${v}"${v === P.b ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
          <div><h3>Estimated campaign profit</h3><p class="price">${eur(r.after)}</p><p>${eur(r.before)} with the past split and spend. If returns fall faster or slower than you chose, this plan changes profit by ${eur(lo)} to ${eur(hi)}.</p></div></div>
        ${r.capped ? `<p class="note gap">Your budget is higher than the change limit allows, so ${eur(r.unspent)} is not placed. Raise the limit to use it.</p>` : r.unspent > 1 ? `<p class="note gap">${eur(r.unspent)} is left unspent, because spending it is expected to lose money.</p>` : ''}
        <section><h2>How profit changes with budget</h2><ul class="legend"><li><i class="k-kept"></i>Suggested split</li><li><i class="k-past"></i>Past split</li></ul><div class="chart" id="c5"></div>${learn(curve.text)}</section>
        <section><h2>Suggested split</h2>${table(['Channel', '<Old and new', 'Spent', 'Suggested', 'Change', 'Expected sales', 'Earned from the next €1'], rows.map(x => `<tr><td>${esc(x.name)}</td><td class="split-cell"><div class="split-bars" data-tip="${esc(`${x.name}\nSpent ${eur(x.now)}\nSuggested ${eur(x.next)}`)}"><i style="width:${x.now / topS * 100}%"></i><i class="next" style="width:${x.next / topS * 100}%"></i></div></td><td>${eur(x.now)}</td><td>${eur(x.next)}</td><td>${x.next - x.now > 0.5 ? '+' : ''}${eur(x.next - x.now)}</td><td>${eur(x.sales)}</td><td>€${x.nextEuro.toFixed(2)}</td></tr>`))}
        <p class="note">The last column is sales after product costs. Below €1.00, extra spend on that channel loses money.${excluded ? ` ${excluded} channel${excluded > 1 ? 's' : ''} without both spend and sales left out.` : ''}</p></section>`,
        draw: () => budgetChart($('#c5'), curve, total),
        wire() {
          wireBrand();
          const upd = id => { P.total = $('#pTotal').value === '' ? null : within(+$('#pTotal').value, 0, 1e9, now); P.cap = +$('#pCap').value; P.b = +$('#pB').value; render(); $(id).focus(); };
          ['#pTotal', '#pCap', '#pB'].forEach(id => $(id).onchange = () => upd(id));
        } };
    },
    report({ p, c }) {
      const s = state.settings, R = state.report, brands = [...new Set(c.map(x => x.client))].sort();
      if (!brands.includes(R.client)) R.client = brands[0] || '';
      const used = [...new Set([...p, ...c].map(r => r.month))].sort(), span = used.length ? (used.length > 1 ? `${mon(used[0])} to ${mon(used[used.length - 1])}` : mon(used[0])) : '';
      const demo = isOwn() ? '' : '<p class="note"><b>Sample report. The clients and results are invented.</b></p>';
      let body;
      if (R.kind === 'studio') {
        if (!p.length) body = '<p>No projects in this period.</p>';
        else {
          const e = E.economics(p, s.rate), cs = E.group(p, 'client', s.rate).sort((a, b) => b.profit - a.profit), f = E.findings(p, c, s);
          body = `<h1>${e.profit >= 0 ? `${eur(e.profit)} kept of ${eur(e.revenue)} billed` : `${eur(-e.profit)} lost on ${eur(e.revenue)} billed`}</h1><p class="lede">Studio results, ${span}. ${e.n} projects, ${pct(e.margin)} margin against a ${pct(s.target)} target.</p>${demo}${strip(e, true)}${legend()}${learn(E.insight.split(p, s))}
            <section><h2>Clients</h2>${table(['Client', 'Projects', 'Billed', 'Profit', 'Margin', 'Earned per hour'], cs.map(x => `<tr><td>${esc(x.name)}</td><td>${x.n}</td><td>${eur(x.revenue)}</td><td>${money(x.profit)}</td><td>${pct(x.margin)}</td><td>${x.earnedPerHour == null ? 'n/a' : eur(x.earnedPerHour)}</td></tr>`))}</section>
            ${learn(E.insight.clients(p, s))}<section><h2>Findings</h2>${f.length ? `<ul class="finds">${f.map(i => `<li><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p></li>`).join('')}</ul>` : '<p>Nothing stands out in this period.</p>'}</section>
            <p class="note">Profit is after freelancers, tools, platform fees and the owner’s time at €${s.rate} an hour.</p>`;
        }
      } else if (R.kind === 'quote') {
        body = state.quote ? '<div id="qDoc"></div>' : '<h1>No quote yet</h1><p class="lede">Price a job under <a href="#production">Production</a>, then choose “Create a client quote”.</p>';
      } else {
        const rs = c.filter(x => x.client === R.client);
        if (!rs.length) body = '<p>No campaigns in this period.</p>';
        else {
          const x = E.campaign(rs, s.gross), ms = [...new Set(rs.map(r => r.month))].sort();
          body = `<h1>${esc(R.client)}: ${eur(x.revenue)} in sales from ${eur(x.invested)} invested</h1><p class="lede">Campaign results, ${ms.length > 1 ? `${mon(ms[0])} to ${mon(ms[ms.length - 1])}` : mon(ms[0])}.</p>${demo}
            ${table(['Campaign', '<Channel', 'Month', 'Ad spend', 'Creative', 'Sales', 'Return with creative', 'Click rate'], rs.map(r => ({ r, y: E.campaign([r], s.gross) })).map(({ r, y }) => `<tr><td>${esc(r.campaign)}</td><td class="l">${esc(r.channel)}</td><td>${mon(r.month)}</td><td>${eur(y.spend)}</td><td>${eur(y.creative)}</td><td>${eur(y.revenue)}</td><td>${x1(y.fullRoas)}</td><td>${y.ctr == null ? 'n/a' : (y.ctr * 100).toFixed(1) + '%'}</td></tr>`))}
            <section><p>At a ${pct(s.gross)} product margin, campaigns break even at ${x1(x.breakEven)}. Together these returned ${x1(x.fullRoas)}, ${x.profit >= 0 ? `an estimated profit of ${eur(x.profit)}` : `an estimated loss of ${eur(-x.profit)}`} after ads and creative.</p>
            <p class="note">Sales are as reported for each campaign. Ad platforms can credit the same sale more than once.</p></section>`;
        }
      }
      return { html: `<div class="tools noprint"><label>Report <select id="rKind"><option value="studio"${R.kind === 'studio' ? ' selected' : ''}>Studio results (private)</option><option value="client"${R.kind === 'client' ? ' selected' : ''}>Campaign results for a client</option><option value="quote"${R.kind === 'quote' ? ' selected' : ''}>Quote for a client</option></select></label>
        ${R.kind === 'client' && brands.length ? `<label>Client <select id="rClient">${brands.map(b => `<option${b === R.client ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>` : ''}
        ${R.kind === 'quote' && state.quote ? `<label>Client <input id="uClient" maxlength="80" value="${esc(state.quote.client)}"></label><label>Project <input id="uTitle" maxlength="80" value="${esc(state.quote.title)}"></label><label>Price, € <input id="uPrice" type="number" min="0" step="10" value="${state.quote.price}"></label><label>Valid for, days <input id="uDays" type="number" min="1" max="365" value="${state.quote.days}"></label>` : ''}
        <button type="button" class="primary" id="print"${R.kind === 'quote' && !state.quote ? ' disabled' : ''}>Print or save as PDF</button><p id="toolNote">${R.kind === 'quote' ? '' : R.kind === 'client' ? 'Safe to share: it leaves out your costs, hours and other clients.' : 'Contains your margins. Keep it inside the studio.'}</p></div><article class="report">${body}</article>`,
        wire() {
          $('#rKind').onchange = e => { R.kind = e.target.value; render(); $('#rKind').focus(); };
          if ($('#rClient')) $('#rClient').onchange = e => { R.client = e.target.value; render(); $('#rClient').focus(); };
          $('#print').onclick = () => window.print();
          const q = state.quote;
          if (R.kind === 'quote' && q) {
            const draw = () => {
              q.client = $('#uClient').value.trim(); q.title = $('#uTitle').value.trim(); q.price = Math.max(0, +$('#uPrice').value || 0); q.days = Math.min(365, Math.max(1, Math.round(+$('#uDays').value) || 14));
              const until = new Date(Date.now() + q.days * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), m = q.price ? 1 - q.fee - q.cost / q.price : null;
              $('#toolNote').textContent = m == null ? 'Enter a price.' : `Only you see this: at ${eur(q.price)} you keep ${pct(m)}, ${m >= s.target - 0.0005 ? 'which meets' : 'which is below'} your ${pct(s.target)} target.`;
              $('#qDoc').innerHTML = `<h1>Quote${q.title ? ': ' + esc(q.title) : ''}</h1><p class="lede">${q.client ? 'For ' + esc(q.client) + '. ' : ''}Valid until ${until}.</p>
                <div class="scroll"><table><thead><tr><th scope="col">Deliverable</th><th scope="col">Quantity</th><th scope="col">Price</th></tr></thead><tbody><tr><td>${esc(q.type)}</td><td>${q.units}</td><td>${eur(q.price)}</td></tr></tbody></table></div>
                <section><h2>Included</h2><p>${q.revisions} revision round${q.revisions === 1 ? '' : 's'}. ${q.extra ? `Each extra round is ${eur(q.extra)}.` : ''}</p></section><p class="note">Price in euros, excluding VAT.</p>`;
            };
            ['uClient', 'uTitle', 'uPrice', 'uDays'].forEach(id => $('#' + id).oninput = draw); draw();
          }
        } };
    },
    data() {
      const own = isOwn();
      const block = (kind, title, cols) => { const rs = state[kind];
        return `<section><div class="split"><h2>${title} <span class="count">${rs.length}</span></h2><div class="controls"><button type="button" data-add="${kind}" class="primary">Add ${kind.slice(0, -1)}</button><button type="button" data-export="${kind}"${rs.length ? '' : ' disabled'}>Export CSV</button><button type="button" data-template="${kind}">CSV template</button></div></div>
          ${rs.length ? table([...cols.map(c => c[0]), ...(own ? ['Edit'] : [])], rs.map((r, i) => ({ r, i })).sort((a, b) => b.r.month.localeCompare(a.r.month)).map(({ r, i }) => `<tr>${cols.map(([h, f]) => `<td${h[0] === '<' ? ' class="l"' : ''}>${f(r)}</td>`).join('')}${own ? `<td><button type="button" data-edit="${kind}" data-i="${i}" aria-label="Edit ${esc(r[kind.slice(0, -1)])}">Edit</button></td>` : ''}</tr>`)) : `<p class="note">No ${kind} yet.</p>`}</section>`; };
      return { html: `<h1>${own ? 'Your data' : 'Start with your own numbers'}</h1>
        <p class="lede">${own ? 'Add, edit or import records here. Every other page updates straight away.' : 'You are looking at sample data. It disappears as soon as you add a project or campaign, or import a CSV file.'}</p>
        <label class="drop">Import CSV files<small>Projects, campaigns or both. Importing replaces the records of that kind.</small><input type="file" id="files" accept=".csv,text/csv" multiple></label><div id="importMsg" role="alert"></div>
        ${state.projects.length + state.campaigns.length > 8 ? '<label class="find">Find a record<input type="search" id="find"></label>' : ''}
        ${block('projects', 'Projects', [['Project', r => esc(r.project)], ['<Client', r => esc(r.client)], ['<Type', r => esc(r.type)], ['Month', r => mon(r.month)], ['Billed', r => eur(r.revenue)], ['Hours', r => r.hours]])}
        ${block('campaigns', 'Campaigns', [['Campaign', r => esc(r.campaign)], ['<Brand', r => esc(r.client)], ['<Channel', r => esc(r.channel)], ['Month', r => mon(r.month)], ['Ad spend', r => eur(r.spend)], ['Sales', r => eur(r.revenue)]])}
        ${own ? '<section><h2>Start over</h2><p class="note">Removes every project and campaign, then shows the sample data again. Export first if you want a copy.</p><button type="button" id="reset" class="danger">Delete all my records</button></section>' : ''}`,
        wire: wireData };
    },
    method() {
      const s = state.settings;
      return { html: `<h1>How Market Muse works</h1><p class="lede">Every figure comes from fixed formulas you can check by hand. AI is used only for questions you write on the Ask page; the quick answers there are calculated.</p><div class="prose">
        <section><h2>Project profit</h2><p class="formula">Billed − freelancers − tools − platform fees − (your hours × €${s.rate})</p><p>Your own time counts as a cost. Without it, a job that takes 40 hours looks as good as one that takes 10.</p></section>
        <section><h2>Price to reach a target margin</h2><p class="formula">Costs before platform fees ÷ (1 − platform fee % − target margin %)</p><p>Platform fees rise with the price, so adding a margin on top of costs is not enough.</p></section>
        <section><h2>Campaign profit</h2><p class="formula">Sales × product margin − ad spend − creative cost</p><p>Break-even return is 1 ÷ product margin. At ${pct(s.gross)}, a campaign needs ${x1(1 / s.gross)} to pay back.</p></section>
        <section><h2>Testing new terms</h2><p>Open a client to replay its projects with a new price, fewer revision rounds or no platform fee. Hours saved are the rounds above your limit × hours per round. It assumes the client still buys the same work, which a real price rise can change.</p></section>
        <section><h2>Budget planner</h2><p class="formula">Expected sales = past sales × (new spend ÷ past spend)<sup>b</sup></p><p>With b below 1, each extra euro brings in less than the last. The planner moves money until the next euro earns the same everywhere, within your change limit. The value of b is an assumption (0.85, 0.7 or 0.5), not something measured from your campaigns. Only a controlled test can measure it. Each brand is planned alone, because one client’s money cannot pay for another’s ads.</p></section>
        <section><h2>Your data</h2><p>Without an account, records stay in this browser. If you sign in, they are also saved to your account on servers in Frankfurt, and only you can load them. The AI receives totals when you press Ask, never project or campaign names.</p></section>
        <section><h2>What it cannot tell you</h2><p>It shows patterns, not causes. Campaign sales are only as reliable as the ad platform that reported them, and results from a handful of projects can change with the next one.</p></section></div>` };
    },
    ask({ p, c }) {
      const qs = [['price', 'Which client should I raise prices for first?'], ['budget', 'Which ad budget should move, and where?'], ['margin', 'What is hurting my margin most?']];
      return { html: `<h1>Ask about your numbers</h1><p class="lede">Quick answers are calculated from your records. For anything else, write your own question for the AI.</p>
        <section class="ask"><h2>Quick answers</h2><div class="chips">${qs.map(([k, q]) => `<button type="button" data-q="${k}">${q}</button>`).join('')}</div>
        <form id="askForm"><label for="q"><b>Ask the AI</b></label><textarea id="q" maxlength="500" required placeholder="For example: how did product renders do compared with 3D films?"></textarea><button class="primary" id="askBtn">Ask</button>
        <p class="note">The AI gets client, deliverable, month, brand and channel totals for the selected period, never project or campaign names${state.settings.hide ? '. Client names are hidden' : '. To hide client names too, turn that on under Assumptions'}.</p></form><div id="log" aria-live="polite"></div></section>`,
        wire() {
          const draw = () => {
            $('#log').replaceChildren(...state.log.map(m => {
              const d = document.createElement('article'), h = document.createElement('h3'), t = document.createElement('p'), f = document.createElement('small');
              h.textContent = m.q; t.textContent = m.a; f.textContent = m.by; d.append(h, t, f);
              if (m.link) { const a = document.createElement('a'); a.href = m.link[0]; a.textContent = m.link[1]; if (m.brand) a.onclick = () => { state.plan.brand = m.brand; state.plan.total = null; }; d.append(a); }
              return d;
            }));
          };
          const add = m => { state.log.unshift(m); state.log.length = Math.min(state.log.length, 12); if ($('#log')) draw(); };
          document.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
            const r = E.answer(b.dataset.q, p, c, state.settings);
            add({ q: b.textContent, a: r.text, by: 'Calculated from your records', brand: r.budget, link: r.client ? ['#clients/' + encodeURIComponent(r.client), 'Test new terms for ' + r.client] : r.budget ? ['#budget', 'Open the plan for ' + r.budget] : null });
          });
          $('#askForm').onsubmit = async ev => {
            ev.preventDefault();
            const btn = $('#askBtn'), question = $('#q').value.trim(); if (!question) return;
            btn.disabled = true; btn.textContent = 'Asking…';
            let a, by = 'Written by AI. Check figures against the tables before acting.';
            try {
              const r = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question, summary: E.summary(p, c, state.settings) }) });
              const j = await r.json().catch(() => ({}));
              if (r.ok && j.answer) a = j.answer;
              else { by = 'Not answered'; a = r.status === 429 ? 'Too many questions in a short time. Wait a minute, then ask again.' : j.error; }
            } catch { by = 'Not answered'; }
            add({ q: question, a: a || 'The AI is not available on this copy of the site. The quick answers above still work.', by });
            if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Ask'; if (by !== 'Not answered') $('#q').value = ''; }
          };
          draw();
        } };
    },
    home({ p, c }) {
      const s = state.settings, f = E.findings(p, c, s).filter(i => i.level !== 'info').slice(0, 3), e = E.economics(p, s.rate), k = E.campaign(c, s.gross);
      const T = [['billed', 'Billed to the client', 0, 10000, 100, 3000, '€'], ['free', 'Freelancers', 0, 6000, 50, 1000, '€'], ['fee', 'Platform fee', 0, 30, 1, 20, '%'], ['hours', 'Your hours', 0, 120, 1, 35, 'h']];
      const prof = r => E.economics([r], s.rate).profit, sp = byMonth(p, prof), sb = byMonth(p, r => r.revenue), sf = byMonth(p, r => r.freelancers), sh = byMonth(p, r => r.hours), ss = byMonth(c, r => r.revenue), sa = byMonth(c, r => r.spend);
      const best = E.answer('budget', p, c, s).budget, bc = best ? c.filter(x => x.client === best) : [], spent = bc.reduce((t, x) => t + x.spend, 0), at = t => E.plan(bc, { gross: s.gross, total: t, b: 0.7, cap: 0.4 }), pl = best && at(spent), art = (q, col, f) => area(q.map(x => x.v), col, q.map(x => mon(x.m) + '\n' + f(x.v)));
      const top = pl ? Math.max(...pl.channels.flatMap(x => [x.now, x.next])) : 1;
      const bcv = pl && E.budgetCurve(bc, { gross: s.gross, b: 0.7, cap: 0.4 });
      const said = { clients: p.length ? E.insight.share(p, s) : '', production: p.length ? E.insight.types(p, s) : '', campaigns: c.length ? E.insight.campaigns(c, 'channel', s).split('. ')[0] + '.' : '', budget: bcv ? bcv.text.split('. ')[0] + '.' : '' };
      const cards = [
        ['clients', 'Know which clients pay', 'See what is left from each one, then test a price rise, fewer revisions or a direct contract.', p.length && mini('big', 'Profit', eur(e.profit), trend(sp), art(sp, 'kept', v => eur(v) + ' profit')) + mini('small', 'Your hours', e.hours.toLocaleString('en-GB'), trend(sh, null), art(sh, 'time', v => v + ' hours'))],
        ['production', 'Price the next job', 'Turn your past costs into a price that holds your margin, and send it as a quote.', p.length && mini('big', 'Billed', eur(e.revenue), trend(sb), art(sb, 'free', v => eur(v) + ' billed')) + mini('small', 'Freelancers', eur(e.freelancers), trend(sf, null), art(sf, 'tools', v => eur(v) + ' paid'))],
        ['campaigns', 'Judge campaigns fairly', 'Sales after ad spend and creative cost, by channel and brand, against break-even.', c.length && mini('big', 'Campaign sales', eur(k.revenue), trend(ss), art(ss, 'fees', v => eur(v) + ' in sales')) + mini('small', 'Ad spend', eur(k.spend), trend(sa, null), art(sa, 'kept', v => eur(v) + ' spent'))],
        ['budget', 'Move budget to where it earns', 'A suggested split for each brand, with a range that shows how sure the estimate is.', pl && mini('big', `Expected profit, ${esc(best)}`, eur(pl.after), `<p class="trend"><span class="up"><i aria-hidden="true">↑</i>+${eur(pl.after - pl.before)}</span> <small>vs the past split</small></p>`, area(bcv.pts.map(x => x.best), 'tools', bcv.pts.map(x => `${eur(x.total)} budget\n${eur(x.best)} profit`))) + mini('small', 'Old vs new split', '', '', `<div class="split-bars">${pl.channels.map(x => `<div><small>${esc(x.name)}</small><i style="width:${x.now / top * 100}%"></i><i class="next" style="width:${x.next / top * 100}%"></i></div>`).join('')}</div>`)]];
      return { html: `<h1>See what your studio really <em>keeps</em></h1><p class="lede">Market Muse shows what is left from each client, video and campaign once everyone is paid, including you.</p>
        <div class="cta"><a class="btn" href="#overview">${isOwn() ? 'Open my studio' : 'Explore the demo studio'}</a><a class="btn ghost" href="#data">Add my own data</a></div>
        <div class="cards">${cards.map(([v, t, d, fig]) => `<a class="feature" href="#${v}">${fig ? `<div class="viz">${fig}</div>` : ''}<h2>${icon(v)}${t}</h2><p>${d}</p>${learn(said[v])}</a>`).join('')}</div>${isOwn() ? '' : '<p class="note mid">These figures come from the demo studio. Its clients and results are invented.</p>'}
        <section class="job"><h2>That <span id="hJob">€3,000</span> job. How much did you keep?</h2><p class="note">Move the sliders to match a job of your own.</p>
        <div id="hStrip" class="strip tall">${[['kept', 'You keep'], ['free', 'Freelancers'], ['fees', 'Platform'], ['time', 'Your time']].map(([k2, n]) => `<div class="clip k-${k2}"><b></b><em>${n}</em></div>`).join('')}</div>
        <p id="hOut" aria-live="polite"></p>
        <div class="sliders">${T.map(([id, n, lo, hi, st, v, u]) => `<label><span>${n}<output id="o-${id}"></output></span><input type="range" id="h-${id}" min="${lo}" max="${hi}" step="${st}" value="${v}" data-u="${u}"></label>`).join('')}</div></section>
        ${p.length && f.length ? `<section><h2>${isOwn() ? 'What your numbers show' : 'What it found in the demo studio'}</h2>${isOwn() ? '' : '<p class="note">Sample data. The clients and results are invented.</p>'}<ul class="finds">${f.map(i => `<li><h3>${esc(i.title)}</h3><p>${esc(i.text)}</p><a href="#${i.client ? 'clients/' + encodeURIComponent(i.client) : i.view}">${i.client ? 'Test a fix' : 'See ' + i.view}</a></li>`).join('')}</ul></section>` : ''}
        <section><h2>Figures you can check</h2><p>Every number comes from a formula shown on the <a href="#method">How it works</a> page. AI only answers the questions you write, and it receives totals, not project names.</p></section>`,
        wire() {
          const run = () => {
            const v = Object.fromEntries(T.map(([id, , , , , , u]) => { const n = +$('#h-' + id).value; $('#o-' + id).textContent = u === '€' ? eur(n) : u === '%' ? n + '%' : n + ' h'; return [id, n]; }));
            const r = E.economics([{ revenue: v.billed, freelancers: v.free, tools: 0, platform_fee: v.billed * v.fee / 100, hours: v.hours, units: 1 }], s.rate), whole = Math.max(r.revenue, r.cost) || 1;
            [r.profit, r.freelancers, r.fees, r.time].forEach((x, i) => { const el = $('#hStrip').children[i], sh = Math.max(0, x) / whole; el.style.flexGrow = sh; el.classList.toggle('none', sh < 0.004); el.firstChild.textContent = eur(x); });
            $('#hJob').textContent = eur(v.billed);
            const need = E.priceFor(r.cost - r.fees, v.fee / 100, s.target);
            $('#hOut').textContent = `${r.profit >= 0 ? `You keep ${eur(r.profit)}${r.revenue ? `, or ${pct(r.margin)}` : ''}` : `You lose ${eur(-r.profit)}`}, after paying yourself €${s.rate} an hour. ` + (need == null ? '' : need > r.revenue ? `To keep ${pct(s.target)}, charge ${eur(need)}.` : `That meets a ${pct(s.target)} target.`);
          };
          T.forEach(([id]) => $('#h-' + id).oninput = run); run();
        } };
    }
  };

  /* ---------- One client, with a test bench for new terms ---------- */
  function clientPage(p, c, name) {
    const s = state.settings, ps = p.filter(r => r.client === name), cs = c.filter(r => r.client === name), back = '<p class="back"><a href="#clients">All clients</a></p>';
    if (!ps.length && !cs.length) return { html: `${back}<h1>No records for this client</h1><p class="lede">Choose a longer period, or go back to all clients.</p>` };
    const e = E.economics(ps, s.rate), k = cs.length ? E.campaign(cs, s.gross) : null, w = state.whatIf[name] || (state.whatIf[name] = { price: 0, rounds: 10, hours: 3, direct: false });
    const most = Math.max(0, ...ps.map(r => r.revisions)); if (w.rounds > most) w.rounds = most;
    return { html: `${back}<h1>${esc(name)}${ps.length ? (e.profit >= 0 ? `: ${eur(e.profit)} kept` : `: ${eur(-e.profit)} lost`) : ''}</h1>
      ${ps.length ? `<p class="lede">${eur(e.revenue)} billed across ${e.n} project${e.n > 1 ? 's' : ''}, a ${pct(e.margin)} margin against your ${pct(s.target)} target. You earned ${e.earnedPerHour == null ? 'n/a' : eur(e.earnedPerHour)} per hour.</p><section>${strip(e, true)}${legend()}</section>
      <section><h2>Test new terms</h2><p class="note">Replays these projects with different terms. It assumes the client still buys the same work.</p><div class="quote"><div class="sliders">
        <label><span>Price change<output id="oP"></output></span><input type="range" id="wP" min="-20" max="100" value="${Math.round(w.price * 100)}"></label>
        <label><span>Revision rounds allowed<output id="oR"></output></span><input type="range" id="wR" min="0" max="${most}" value="${w.rounds}"${most ? '' : ' disabled'}></label>
        <label><span>Hours per revision round<output id="oH"></output></span><input type="range" id="wH" min="0" max="8" step="0.5" value="${w.hours}"></label>
        ${e.fees > 0 ? `<label class="check"><input type="checkbox" id="wD"${w.direct ? ' checked' : ''}> Work directly, without the platform fee<small>Check the platform’s rules first. Many do not allow moving a client off the platform.</small></label>` : ''}</div>
        <div><h3>Margin on new terms</h3><p class="price" id="wOut"></p><p id="wText" aria-live="polite"></p><div id="wStrip"></div><button type="button" id="wFit">Find the price that hits ${pct(s.target)}</button></div></div></section>
      <section><h2>Projects</h2>${table(['Project', '<Type', 'Month', 'Billed', 'Hours', 'Revisions', 'Profit', 'Margin'], ps.map(r => ({ r, e: E.economics([r], s.rate) })).sort((a, b) => b.r.month.localeCompare(a.r.month)).map(({ r, e }) => `<tr><td>${esc(r.project)}</td><td class="l">${esc(r.type)}</td><td>${mon(r.month)}</td><td>${eur(r.revenue)}</td><td>${r.hours}</td><td>${r.revisions}</td><td>${money(e.profit)}</td><td>${pct(e.margin)}</td></tr>`))}</section>` : '<p class="lede">No projects in this period.</p>'}
      ${k ? `<section><h2>Campaigns</h2><p class="note">${eur(k.revenue)} in sales from ${eur(k.invested)} invested, a ${x1(k.fullRoas)} return. Break-even is ${x1(k.breakEven)}.</p>${table(['Campaign', '<Channel', 'Month', 'Ad spend', 'Sales', 'Return with creative', 'Profit'], cs.map(r => ({ r, y: E.campaign([r], s.gross) })).map(({ r, y }) => `<tr><td>${esc(r.campaign)}</td><td class="l">${esc(r.channel)}</td><td>${mon(r.month)}</td><td>${eur(y.spend)}</td><td>${eur(y.revenue)}</td><td>${x1(y.fullRoas)}</td><td>${money(y.profit)}</td></tr>`))}
      <p class="controls gap"><button type="button" id="toBudget">Plan this budget</button><button type="button" id="toReport">Create client report</button></p></section>` : ''}`,
      wire() {
        if (k) {
          $('#toBudget').onclick = () => { state.plan.brand = name; state.plan.total = null; location.hash = '#budget'; };
          $('#toReport').onclick = () => { state.report = { kind: 'client', client: name }; location.hash = '#report'; };
        }
        if (!ps.length) return;
        const calc = () => E.whatIf(ps, { price: w.price, maxRounds: w.rounds, hoursPerRound: w.hours, direct: w.direct, rate: s.rate });
        const run = () => {
          w.price = +$('#wP').value / 100; w.rounds = +$('#wR').value; w.hours = +$('#wH').value; w.direct = !!($('#wD') && $('#wD').checked);
          $('#oP').textContent = (w.price > 0 ? '+' : '') + pct(w.price); $('#oR').textContent = w.rounds >= most ? 'As now' : 'Up to ' + w.rounds; $('#oH').textContent = w.hours;
          const n = calc(), d = n.profit - e.profit;
          $('#wOut').textContent = pct(n.margin); $('#wText').textContent = `Profit would be ${eur(n.profit)}, ${Math.abs(d) < 0.5 ? 'the same as now' : `${eur(Math.abs(d))} ${d > 0 ? 'more' : 'less'} than now`}. ${n.margin != null && n.margin >= s.target - 0.0005 ? 'That meets your target.' : 'That is still below your target.'}`;
          $('#wStrip').innerHTML = strip(n);
        };
        ['#wP', '#wR', '#wH', '#wD'].forEach(id => { if ($(id)) $(id).oninput = run; });
        $('#wFit').onclick = () => {
          const b = E.whatIf(ps, { price: 0, maxRounds: w.rounds, hoursPerRound: w.hours, direct: w.direct, rate: s.rate }), need = E.priceFor(b.cost - b.fees, b.feeRate, s.target);
          const up = need && b.revenue ? Math.ceil((need / b.revenue - 1) * 100 - 1e-9) : null;
          if (up == null || up > 100) { $('#wText').textContent = 'Even doubling the price does not reach the target. Reduce the work or the fee as well.'; return; }
          $('#wP').value = up; run();
        };
        run();
      } };
  }

  /* ---------- Shell ---------- */
  let current;
  function render(focus) {
    const [route, arg] = location.hash.slice(1).split('/'); let sub; try { sub = arg && decodeURIComponent(arg); } catch { /* damaged link: show the list */ }
    const name = Object.hasOwn(views, route) ? route : 'home', d = rows();
    
    status();
    const opts = [['all', 'All months'], ['6', 'Last 6 months'], ['3', 'Last 3 months']];
    $('#period').innerHTML = opts.map(([v, t]) => `<option value="${v}"${v === state.period ? ' selected' : ''}>${t}</option>`).join('');
    document.querySelectorAll('#nav a').forEach(a => a.hash === '#' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    tip(); current = views[name](d, sub); $('#view').className = 'v-' + name; $('#view').innerHTML = (name === 'report' ? '' : pill(name, { home: 'For creative studios', method: 'How it works' }[name] || name[0].toUpperCase() + name.slice(1))) + current.html;
    const tab = $('#nav [aria-current]'); if (tab) tab.parentElement.scrollLeft = tab.offsetLeft - 60;
    if (current.draw) current.draw(); if (current.wire) current.wire();
    document.title = (name === 'home' ? 'Know what you keep' : name === 'method' ? 'How it works' : name[0].toUpperCase() + name.slice(1)) + ', Market Muse';
    $('.controls.global').hidden = name === 'data' || name === 'method'; $('.bar').hidden = name === 'home';
    if (focus) { $('#view').focus({ preventScroll: true }); scrollTo(0, 0); }
  }
  function status() {
    const c = window.Cloud && Cloud.text();
    $('#source').textContent = !isOwn() ? 'Showing sample data. The clients and results are invented.' : c || 'Showing your data, stored only in this browser.';
  }
  function tip(text, ev) {
    const t = $('#tip'); if (!text) { t.hidden = true; return; }
    t.textContent = text; t.hidden = false;
    t.style.left = Math.max(8, Math.min(innerWidth - t.offsetWidth - 8, ev.clientX + 14)) + 'px';
    t.style.top = (ev.clientY + t.offsetHeight + 24 > innerHeight ? ev.clientY - t.offsetHeight - 12 : ev.clientY + 16) + 'px';
  }
  let lit = null;
  const hover = ev => {
    if (/^hit/.test(ev.target.id)) return;
    const near = q => ev.target.closest && ev.target.closest(q), sp = near('[data-spark]'), m = near('[data-tip]');
    if (lit && lit !== sp) { lit.lastElementChild.hidden = true; lit = null; }
    if (sp) {
      const d = sp.data || (sp.data = JSON.parse(sp.dataset.spark)), b = sp.getBoundingClientRect(), n = d.ys.length - 1, i = Math.max(0, Math.min(n, Math.round((ev.clientX - b.left) / b.width * n))), dot = sp.lastElementChild;
      if (d.labels[i]) { dot.style.left = i / n * 100 + '%'; dot.style.top = d.ys[i] + '%'; dot.hidden = false; lit = sp; return tip(d.labels[i], ev); }
    }
    tip(m && m.dataset.tip, ev);
  };
  document.addEventListener('pointermove', hover); document.addEventListener('pointerdown', hover);
  addEventListener('hashchange', () => render(true));
  /* Any table sorts by its column headings. */
  document.addEventListener('click', ev => {
    const b = ev.target.closest('button.sort'); if (!b) return;
    const th = b.parentElement, i = th.cellIndex, body = th.closest('table').tBodies[0], first = i === 0 || th.classList.contains('l');
    const dir = th.getAttribute('aria-sort') === (first ? 'ascending' : 'descending') ? (first ? -1 : 1) : (first ? 1 : -1);
    const val = r => { const t = r.cells[i].textContent.trim(), m = t.match(/^([A-Z][a-z]{2}) (\d\d)$/); if (m && MONTHS.includes(m[1])) return +m[2] * 12 + MONTHS.indexOf(m[1]); const n = parseFloat(t.replace(/−/g, '-').replace(/[€,%+x\s]/g, '')); return Number.isNaN(n) || first ? null : n; };
    const rs = [...body.rows].map(r => ({ r, v: val(r), t: r.cells[i].textContent }));
    rs.sort((a, b) => (a.v == null && b.v == null ? dir * a.t.localeCompare(b.t) : a.v == null ? 1 : b.v == null ? -1 : dir * (a.v - b.v)));
    body.append(...rs.map(x => x.r)); th.parentElement.querySelectorAll('[aria-sort]').forEach(x => x.removeAttribute('aria-sort')); th.setAttribute('aria-sort', dir > 0 ? 'ascending' : 'descending');
  });
  let width = innerWidth, timer;
  addEventListener('resize', () => { if (innerWidth === width) return; width = innerWidth; clearTimeout(timer); timer = setTimeout(() => current.draw && current.draw(), 120); });
  $('#period').onchange = e => { state.period = e.target.value; render(); };

  $('#openSettings').onclick = () => {
    const s = state.settings; $('#sRate').value = s.rate; $('#sTarget').value = Math.round(s.target * 100); $('#sGross').value = Math.round(s.gross * 100); $('#sHide').checked = s.hide;
    $('#settings').returnValue = ''; $('#settings').showModal();
  };
  $('#settings').addEventListener('close', () => {
    if ($('#settings').returnValue !== 'save') return;
    state.settings = { rate: +$('#sRate').value, target: +$('#sTarget').value / 100, gross: +$('#sGross').value / 100, hide: $('#sHide').checked };
    save(); render();
  });
  const say = (t, err) => { const m = $('#importMsg'); if (m) { m.textContent = t; m.className = err ? 'err' : ''; } };
  const NOSAVE = 'This browser could not store the change, so it may be gone when you close the page.';
  function download(name, text) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function importFiles(files) {
    const lines = []; let bad = false;
    for (const f of files) {
      if (f.size > 3e6) { bad = true; lines.push(`${f.name}: too large. The limit is 3 MB.`); continue; }
      const r = E.parse(await f.text());
      if (r.errors.length) { bad = true; lines.push(`${f.name} was not imported.\n` + r.errors.slice(0, 5).join('\n') + (r.errors.length > 5 ? `\nand ${r.errors.length - 5} more` : '')); continue; }
      if (state.own[r.kind] && state[r.kind].length && !confirm(`Replace your ${state[r.kind].length} ${r.kind} with the ${r.rows.length} in ${f.name}?`)) { lines.push(`${f.name}: skipped.`); continue; }
      if (!change(r.kind, r.rows)) { bad = true; lines.push(NOSAVE); }
      state.period = 'all'; lines.push(`${f.name}: ${r.rows.length} ${r.kind} imported.`);
    }
    render(); say(lines.join('\n'), bad);
  }
  function wireData() {
    if ($('#find')) $('#find').oninput = e => { const q = e.target.value.trim().toLowerCase(); document.querySelectorAll('main tbody tr').forEach(r => { r.hidden = !r.textContent.toLowerCase().includes(q); }); };
    $('#files').onchange = e => importFiles([...e.target.files]);
    document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => edit(b.dataset.add, -1));
    document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => edit(b.dataset.edit, +b.dataset.i));
    document.querySelectorAll('[data-export]').forEach(b => b.onclick = () => download(`market-muse-${b.dataset.export}.csv`, E.toCsv(b.dataset.export, state[b.dataset.export])));
    document.querySelectorAll('[data-template]').forEach(b => b.onclick = () => download(`market-muse-${b.dataset.template}-template.csv`, E.toCsv(b.dataset.template, Sample[b.dataset.template].slice(0, 2))));
    if ($('#reset')) $('#reset').onclick = () => {
      if (!confirm('Delete all your projects and campaigns? This cannot be undone.')) return;
      apply({ settings: state.settings }); save(); render(true);
    };
  }

  /* ---------- Add and edit ---------- */
  const LABELS = { project: 'Project name', campaign: 'Campaign name', client: 'Client', month: 'Month', type: 'Deliverable', channel: 'Channel', units: 'Units delivered', revenue: 'Billed, €', freelancers: 'Freelancers, €', tools: 'Tools, €', platform_fee: 'Platform fee, €', hours: 'Your hours', revisions: 'Revision rounds', spend: 'Ad spend, €', creative_cost: 'Creative cost, €', impressions: 'Impressions', clicks: 'Clicks' };
  let editing = null;
  function edit(kind, i) {
    const cols = kind === 'projects' ? E.PROJECT_COLS : E.CAMPAIGN_COLS, r = i < 0 ? null : state[kind][i], one = kind.slice(0, -1);
    const label = c => (kind === 'campaigns' && c === 'client' ? 'Brand' : kind === 'campaigns' && c === 'revenue' ? 'Sales, €' : LABELS[c]);
    const sugg = c => [...new Set([...state.projects, ...state.campaigns, ...(c === 'client' ? [] : [...Sample.projects, ...Sample.campaigns])].map(x => x[c]).filter(Boolean))].sort();
    editing = { kind, i };
    $('#recTitle').textContent = (r ? 'Edit ' : 'Add ') + one; $('#recSave').textContent = r ? 'Save changes' : `Add ${one}`; $('#recDelete').hidden = !r; $('#recErr').textContent = '';
    $('#recFields').innerHTML = cols.map(c => {
      const v = r ? r[c] : c === 'units' ? 1 : c === 'month' ? new Date().toISOString().slice(0, 7) : E.TEXT.has(c) ? '' : 0;
      const attr = c === 'month' ? 'type="month" pattern="\\d{4}-\\d{2}" placeholder="YYYY-MM"' : E.TEXT.has(c) ? 'type="text" maxlength="200"' + (['client', 'type', 'channel'].includes(c) ? ` list="l-${c}"` : '') : 'type="number" min="0" step="any"';
      return `<label>${label(c)}<input name="${c}" ${attr} value="${esc(v)}" required></label>` + (['client', 'type', 'channel'].includes(c) ? `<datalist id="l-${c}">${(isOwn() || c !== 'client' ? sugg(c) : []).map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : '');
    }).join('');
    $('#record').showModal();
  }
  $('#recForm').onsubmit = ev => {
    ev.preventDefault();
    const { kind, i } = editing, raw = Object.fromEntries(new FormData(ev.target)), num = {};
    for (const [k, v] of Object.entries(raw)) num[k] = E.TEXT.has(k) ? v : v === '' ? NaN : Number(v);
    const { row, errors } = E.readRow(kind, num);
    if (kind === 'campaigns' && row.clicks > row.impressions) errors.push('Clicks cannot be higher than impressions.');
    if (errors.length) { $('#recErr').textContent = errors.join('\n'); return; }
    const rows = i < 0 ? (isOwn() ? [...state[kind], row] : [row]) : state[kind].map((r, n) => (n === i ? row : r));
    const ok = change(kind, rows); $('#record').close(); render(); say(ok ? (i < 0 ? 'Added ' : 'Saved ') + row[kind.slice(0, -1)] + '.' : NOSAVE, !ok);
  };
  $('#recCancel').onclick = () => $('#record').close();
  $('#recDelete').onclick = () => {
    const { kind, i } = editing, name = state[kind][i][kind.slice(0, -1)];
    if (!confirm(`Delete “${name}”? This cannot be undone.`)) return;
    change(kind, state[kind].filter((_, n) => n !== i)); $('#record').close(); render(); say(`Deleted ${name}.`);
  };
  /* Used by cloud.js */
  window.App = { state, snapshot, apply, store, isOwn, render, status };
  render();
})();
