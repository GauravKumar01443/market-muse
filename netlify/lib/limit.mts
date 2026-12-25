// A daily allowance for AI questions, counted on the server so a browser cannot reset it.
import type { Store } from './workspace.mts';

export interface Limits {
  total: number;
  visitor: number;
}
interface Count {
  day: string;
  total: number;
  by: Record<string, number>;
}
export type Outcome = 'ok' | 'total' | 'visitor';

const KEY = 'today';
const TRIES = 6;

/* The AI costs credits, so it needs ASK_AI=on as well as a key. */
export const aiOn = (get: (name: string) => string | undefined): boolean =>
  get('ASK_AI')?.trim().toLowerCase() === 'on' && !!get('ANTHROPIC_API_KEY');

/* Limits come from the site's settings. A missing or damaged value falls back, never to "no limit". */
export function limits(get: (name: string) => string | undefined): Limits {
  const read = (name: string, fallback: number) => {
    const raw = get(name)?.trim();
    const n = Number(raw);
    return raw && Number.isInteger(n) && n >= 0 ? n : fallback;
  };
  return { total: read('ASK_DAILY_LIMIT', 10), visitor: read('ASK_DAILY_LIMIT_PER_VISITOR', 5) };
}

/* Addresses are stored only as a hash that changes every day. */
export async function visitorId(ip: string, day: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${day} ${ip}`));
  return Array.from(new Uint8Array(bytes).slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
}

/* Counts the question before it is sent. Each write needs the version it read, so questions that
   arrive together cannot slip past. If counting keeps failing it throws, and nothing is sent. */
export async function take(store: Store, ip: string, max: Limits, now: Date): Promise<Outcome> {
  const day = now.toISOString().slice(0, 10);
  const who = await visitorId(ip, day);
  for (let i = 0; i < TRIES; i++) {
    const hit = await store.getWithMetadata(KEY, { type: 'json', consistency: 'strong' });
    const saved = hit?.data as Count | undefined;
    const today: Count = saved?.day === day ? saved : { day, total: 0, by: {} };
    const mine = today.by[who] ?? 0;
    if (today.total >= max.total) return 'total';
    if (mine >= max.visitor) return 'visitor';
    const next: Count = { day, total: today.total + 1, by: { ...today.by, [who]: mine + 1 } };
    const res = await store.setJSON(
      KEY,
      next,
      hit?.etag ? { onlyIfMatch: hit.etag } : { onlyIfNew: true },
    );
    if (res.modified) return 'ok';
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 60 * (i + 1)));
  }
  throw new Error('The daily count could not be updated.');
}
