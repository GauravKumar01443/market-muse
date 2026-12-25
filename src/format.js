export const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export const eur = (n) =>
  (n < -0.5 ? '−' : '') + '€' + Math.abs(Math.round(n)).toLocaleString('en-GB');

export const pct = (n) =>
  n == null ? 'n/a' : (Math.round(n * 100) < 0 ? '−' : '') + Math.abs(Math.round(n * 100)) + '%';

export const x1 = (n) => (n == null ? 'n/a' : n.toFixed(1) + 'x');

export const money = (n) => `<span${n < -0.5 ? ' class="neg"' : ''}>${eur(n)}</span>`;

export const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const mon = (m) => MONTHS[+m.slice(5) - 1] + ' ' + m.slice(2, 4);

export const LABELS = {
  project: 'Project name',
  campaign: 'Campaign name',
  client: 'Client',
  month: 'Month',
  type: 'Deliverable',
  channel: 'Channel',
  units: 'Units delivered',
  revenue: 'Billed, €',
  freelancers: 'Freelancers, €',
  tools: 'Tools, €',
  platform_fee: 'Platform fee, €',
  paid: 'Received so far, € (optional)',
  hours: 'Your hours',
  revisions: 'Revision rounds',
  spend: 'Ad spend, €',
  creative_cost: 'Creative cost, €',
  impressions: 'Impressions',
  clicks: 'Clicks',
};
