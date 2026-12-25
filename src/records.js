import * as E from './engine.js';
import * as Sample from './sample.js';
import { $ } from './dom.js';
import { LABELS, esc } from './format.js';
import { clearAll, importRows, isOwn, putRow, removeRow, save, state } from './state.js';
import { render } from './app.js';

const say = (t, err) => {
  const m = $('#importMsg');
  if (m) {
    m.textContent = t;
    m.className = err ? 'err' : '';
  }
};

const NOSAVE =
  'This browser could not store the change, so it may be gone when you close the page.';

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importFiles(files) {
  const lines = [];
  let bad = false;
  for (const f of files) {
    if (f.size > 3e6) {
      bad = true;
      lines.push(`${f.name}: too large. The limit is 3 MB.`);
      continue;
    }
    const r = E.parse(await f.text());
    if (r.errors.length) {
      bad = true;
      lines.push(
        `${f.name} was not imported.\n` +
          r.errors.slice(0, 5).join('\n') +
          (r.errors.length > 5 ? `\nand ${r.errors.length - 5} more` : ''),
      );
      continue;
    }
    if (
      state.own[r.kind] &&
      state[r.kind].length &&
      !confirm(
        `Replace your ${state[r.kind].length} ${r.kind} with the ${r.rows.length} in ${f.name}?`,
      )
    ) {
      lines.push(`${f.name}: skipped.`);
      continue;
    }
    state.period = 'all';
    if (importRows(r.kind, r.rows))
      lines.push(`${f.name}: ${r.rows.length} ${r.kind} imported.`, ...r.notes);
    else {
      bad = true;
      lines.push(`${f.name}: ${NOSAVE}`);
    }
  }
  render();
  say(lines.join('\n'), bad);
}

export function wireData() {
  if ($('#find'))
    $('#find').oninput = (e) => {
      const q = e.target.value.trim().toLowerCase();
      document.querySelectorAll('main tbody tr').forEach((r) => {
        r.hidden = !r.textContent.toLowerCase().includes(q);
      });
    };
  $('#files').onchange = (e) => importFiles([...e.target.files]);
  document
    .querySelectorAll('[data-add]')
    .forEach((b) => (b.onclick = () => edit(b.dataset.add, -1)));
  document
    .querySelectorAll('[data-edit]')
    .forEach((b) => (b.onclick = () => edit(b.dataset.edit, +b.dataset.i)));
  document
    .querySelectorAll('[data-export]')
    .forEach(
      (b) =>
        (b.onclick = () =>
          download(
            `market-muse-${b.dataset.export}.csv`,
            E.toCsv(b.dataset.export, state[b.dataset.export]),
          )),
    );
  document
    .querySelectorAll('[data-template]')
    .forEach(
      (b) =>
        (b.onclick = () =>
          download(
            `market-muse-${b.dataset.template}-template.csv`,
            E.toCsv(b.dataset.template, Sample[b.dataset.template].slice(0, 2)),
          )),
    );
  if ($('#reset'))
    $('#reset').onclick = () => {
      if (!confirm('Delete all your projects and campaigns? This cannot be undone.')) return;
      clearAll(state.settings);
      const ok = save(true);
      render(true);
      if (!ok) say(NOSAVE, true);
    };
}

let editing = null;

function edit(kind, i) {
  const cols = kind === 'projects' ? [...E.PROJECT_COLS, 'paid'] : E.CAMPAIGN_COLS;
  const r = i < 0 ? null : state[kind][i];
  const one = kind.slice(0, -1);
  const label = (c) =>
    kind === 'campaigns' && c === 'client'
      ? 'Brand'
      : kind === 'campaigns' && c === 'revenue'
        ? 'Sales, €'
        : LABELS[c];
  const sugg = (c) =>
    [
      ...new Set(
        [
          ...state.projects,
          ...state.campaigns,
          ...(c === 'client' ? [] : [...Sample.projects, ...Sample.campaigns]),
        ]
          .map((x) => x[c])
          .filter(Boolean),
      ),
    ].sort();
  editing = { kind, id: r && r.id };
  $('#recTitle').textContent = (r ? 'Edit ' : 'Add ') + one;
  $('#recSave').textContent = r ? 'Save changes' : `Add ${one}`;
  $('#recDelete').hidden = !r;
  $('#recErr').textContent = '';
  $('#recFields').innerHTML = cols
    .map((c) => {
      const v = r
        ? (r[c] ?? '')
        : c === 'paid'
          ? ''
          : c === 'units'
            ? 1
            : c === 'month'
              ? new Date().toISOString().slice(0, 7)
              : E.TEXT.has(c)
                ? ''
                : 0;
      const attr =
        c === 'month'
          ? 'type="month" pattern="\\d{4}-\\d{2}" placeholder="YYYY-MM"'
          : E.TEXT.has(c)
            ? 'type="text" maxlength="200"' +
              (['client', 'type', 'channel'].includes(c) ? ` list="l-${c}"` : '')
            : 'type="number" min="0" step="any"';
      return (
        `<label>${label(c)}<input name="${c}" ${attr} value="${esc(v)}"${c === 'paid' ? '' : ' required'}></label>` +
        (['client', 'type', 'channel'].includes(c)
          ? `<datalist id="l-${c}">${(isOwn() || c !== 'client' ? sugg(c) : []).map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`
          : '')
      );
    })
    .join('');
  $('#record').showModal();
}

$('#recForm').onsubmit = (ev) => {
  ev.preventDefault();
  const { kind, id } = editing;
  const raw = Object.fromEntries(new FormData(ev.target));
  const num = {};
  for (const [k, v] of Object.entries(raw))
    if (k !== 'paid' || v !== '') num[k] = E.TEXT.has(k) ? v : v === '' ? NaN : Number(v);
  const old = state[kind].find((r) => id && r.id === id) || {};
  for (const c of ['source_currency', 'source_rate']) if (old[c] != null) num[c] = old[c];
  const { row, errors } = E.readRow(kind, num);
  errors.push(...E.check(kind, row));
  if (kind === 'campaigns' && row.clicks > row.impressions)
    errors.push('Clicks cannot be higher than impressions.');
  if (errors.length) {
    $('#recErr').textContent = errors.join('\n');
    return;
  }
  const ok = putRow(kind, row, id);
  $('#record').close();
  render();
  say(ok ? (id ? 'Saved ' : 'Added ') + row[kind.slice(0, -1)] + '.' : NOSAVE, !ok);
};

$('#recCancel').onclick = () => $('#record').close();

$('#recDelete').onclick = () => {
  const { kind, id } = editing;
  const old = state[kind].find((r) => r.id === id);
  const name = old ? old[kind.slice(0, -1)] : 'the record';
  if (!confirm(`Delete “${name}”? This cannot be undone.`)) return;
  const ok = removeRow(kind, id);
  $('#record').close();
  render();
  say(ok ? `Deleted ${name}.` : NOSAVE, !ok);
};
