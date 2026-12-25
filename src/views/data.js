import { esc, eur, mon } from '../format.js';
import { isOwn, state } from '../state.js';
import { heading, table } from '../components.js';
import { wireData } from '../records.js';

export function data() {
  const own = isOwn();
  const block = (kind, title, cols) => {
    const rs = state[kind];
    return `<section><div class="split">${heading(kind === 'projects' ? 'production' : 'campaigns', `${title} <span class="count">${rs.length}</span>`)}<div class="controls"><button type="button" data-add="${kind}" class="primary">Add ${kind.slice(0, -1)}</button><button type="button" data-export="${kind}"${rs.length ? '' : ' disabled'}>Export CSV</button><button type="button" data-template="${kind}">CSV template</button></div></div>
          ${
            rs.length
              ? table(
                  [...cols.map((c) => c[0]), ...(own ? ['Edit'] : [])],
                  rs
                    .map((r, i) => ({ r, i }))
                    .sort((a, b) => b.r.month.localeCompare(a.r.month))
                    .map(
                      ({ r, i }) =>
                        `<tr>${cols.map(([h, f]) => `<td${h[0] === '<' ? ' class="l"' : ''}>${f(r)}</td>`).join('')}${own ? `<td><button type="button" data-edit="${kind}" data-i="${i}" aria-label="Edit ${esc(r[kind.slice(0, -1)])}">Edit</button></td>` : ''}</tr>`,
                    ),
                )
              : `<p class="note">No ${kind} yet.</p>`
          }</section>`;
  };
  return {
    html: /* HTML */ `<h1>${own ? 'Your data' : 'Start with your own numbers'}</h1>
      <p class="lede">
        ${own ? 'Add, edit or import records here. Every other page updates straight away.' : 'You are looking at sample data. It disappears as soon as you add a project or campaign, or import a CSV file.'}
      </p>
      <div class="cards">
        <div class="panel">
          ${heading('data', '<label for="files">Import CSV files</label>')}
          <p>
            Projects, campaigns or both. Importing replaces the records of that kind. Amounts are in
            euros; for USD or GBP, add the columns currency and exchange_rate.
          </p>
          <input type="file" id="files" accept=".csv,text/csv" multiple />
          <div id="importMsg" role="alert"></div>
        </div>
        <div class="panel">
          ${heading('find', '<label for="find">Find a record</label>')}
          <p>Filters both tables below by any word, such as a client or a month.</p>
          <input type="search" id="find" />
        </div>
      </div>
      ${block('projects', 'Projects', [
        ['Project', (r) => esc(r.project)],
        ['<Client', (r) => esc(r.client)],
        ['<Type', (r) => esc(r.type)],
        ['Month', (r) => mon(r.month)],
        ['Billed', (r) => eur(r.revenue)],
        ['Hours', (r) => r.hours],
      ])}
      ${block('campaigns', 'Campaigns', [
        ['Campaign', (r) => esc(r.campaign)],
        ['<Brand', (r) => esc(r.client)],
        ['<Channel', (r) => esc(r.channel)],
        ['Month', (r) => mon(r.month)],
        ['Ad spend', (r) => eur(r.spend)],
        ['Sales', (r) => eur(r.revenue)],
      ])}
      ${own ? `<section>${heading('method', 'Start over')}<p class="note">Removes every project and campaign, then shows the sample data again. Export first if you want a copy.</p><button type="button" id="reset" class="danger">Delete all my records</button></section>` : ''}`,
    wire: wireData,
  };
}
