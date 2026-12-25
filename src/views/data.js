import { esc, eur, mon } from '../format.js';
import { isOwn, state } from '../state.js';
import { table } from '../components.js';
import { wireData } from '../records.js';

export function data() {
  const own = isOwn();
  const block = (kind, title, cols) => {
    const rs = state[kind];
    return `<section><div class="split"><h2>${title} <span class="count">${rs.length}</span></h2><div class="controls"><button type="button" data-add="${kind}" class="primary">Add ${kind.slice(0, -1)}</button><button type="button" data-export="${kind}"${rs.length ? '' : ' disabled'}>Export CSV</button><button type="button" data-template="${kind}">CSV template</button></div></div>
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
      <label class="drop"
        >Import CSV files<small
          >Projects, campaigns or both. Importing replaces the records of that kind.</small
        ><input type="file" id="files" accept=".csv,text/csv" multiple
      /></label>
      <div id="importMsg" role="alert"></div>
      ${state.projects.length + state.campaigns.length > 8 ? '<label class="find">Find a record<input type="search" id="find"></label>' : ''}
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
      ${own ? '<section><h2>Start over</h2><p class="note">Removes every project and campaign, then shows the sample data again. Export first if you want a copy.</p><button type="button" id="reset" class="danger">Delete all my records</button></section>' : ''}`,
    wire: wireData,
  };
}
