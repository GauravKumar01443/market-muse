// Everything that happens to a question before and after the AI, kept apart so it can be tested.
import { take, type Limits } from './limit.mts';
import type { Store } from './workspace.mts';

export interface Tools {
  ip: string;
  ready: boolean;
  limits: Limits;
  store: () => Store;
  send: (summary: object, question: string) => Promise<string>;
  now?: Date;
}
const no = (status: number, error?: string) => Response.json(error ? { error } : {}, { status });

/* Only this site's own pages may ask. JSON makes a browser check first for other sites. */
function sameSite(req: Request): boolean {
  const from = req.headers.get('origin');
  if (from) {
    try {
      return new URL(from).host === new URL(req.url).host;
    } catch {
      return false;
    }
  }
  const fetchSite = req.headers.get('sec-fetch-site');
  return !fetchSite || fetchSite === 'same-origin';
}

export async function handleAsk(req: Request, t: Tools): Promise<Response> {
  if (!sameSite(req)) return no(403, 'Questions can only be asked from Market Muse itself.');
  if (!req.headers.get('content-type')?.includes('application/json')) return no(415, 'Send JSON.');

  const raw = await req.text();
  if (raw.length > 60_000)
    return no(413, 'There is too much data for one question. Choose a shorter period.');
  let body: { question?: unknown; summary?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return no(400, 'The question could not be read. Try again.');
  }
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > 500 || !body.summary || typeof body.summary !== 'object')
    return no(400, 'Enter a question of up to 500 characters.');

  // The AI is switched off or has no key. The page then points to its built-in answers.
  if (!t.ready) return no(503);

  try {
    const outcome = await take(t.store(), t.ip, t.limits, t.now ?? new Date());
    if (outcome !== 'ok')
      return no(
        429,
        outcome === 'visitor'
          ? 'You have used today’s AI questions. They reset at midnight UTC. The quick answers above still work.'
          : 'The AI questions for today are used up. They reset at midnight UTC. The quick answers above still work.',
      );
  } catch (e) {
    // No count, no question: an uncounted request could cost money.
    console.error('Daily limit unavailable', e instanceof Error ? e.message : e);
    return no(503);
  }

  try {
    const answer = await t.send(body.summary, question);
    return answer ? Response.json({ answer }) : no(502);
  } catch (e) {
    console.error('AI request failed', e instanceof Error ? e.message : e);
    return no(502);
  }
}
