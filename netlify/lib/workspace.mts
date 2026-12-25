// Storage rules for one agency's saved data, kept apart from Netlify so they can be tested.
import { newId, readAgency } from '../../src/model.js';

export interface Store {
  getWithMetadata(
    key: string,
    o: { type: 'json'; consistency: 'strong' },
  ): Promise<{ data: unknown; etag?: string } | null>;
  setJSON(
    key: string,
    v: unknown,
    o?: { onlyIfMatch: string } | { onlyIfNew: true },
  ): Promise<{ modified: boolean; etag?: string }>;
  delete(key: string): Promise<unknown>;
}
interface Member {
  agency_id: string;
  role: 'owner' | 'member' | 'viewer';
  created_at: string;
}
const MAX = 4_000_000;
const COPIES = 5;
const no = (status: number, error: string) => Response.json({ error }, { status });
const strong = { type: 'json', consistency: 'strong' } as const;

const memberKey = (userId: string) => `member/${userId}`;
const dataKey = (agency: string) => `agency/${agency}/data`;
const copyKey = (agency: string, n: number) => `agency/${agency}/copy/${n}`;
const oldKey = (userId: string) => `user/${userId}`; // where data was kept before agencies

/* The agency comes from the signed-in user's own membership, never from the request. A person's
   first visit creates their agency. */
async function membership(store: Store, userId: string): Promise<Member> {
  const hit = await store.getWithMetadata(memberKey(userId), strong);
  if (hit) return hit.data as Member;
  const mine: Member = { agency_id: newId(), role: 'owner', created_at: new Date().toISOString() };
  const res = await store.setJSON(memberKey(userId), mine, { onlyIfNew: true });
  if (res.modified) return mine;
  const other = await store.getWithMetadata(memberKey(userId), strong); // a second request was first
  if (!other) throw new Error('The membership could not be created.');
  return other.data as Member;
}

/* Data saved before agencies existed moves over once. The old copy goes only after the new one is in. */
async function current(store: Store, userId: string, m: Member) {
  const hit = await store.getWithMetadata(dataKey(m.agency_id), strong);
  if (hit || m.role !== 'owner') return hit;
  const old = await store.getWithMetadata(oldKey(userId), strong);
  if (!old) return null;
  await store.setJSON(dataKey(m.agency_id), old.data, { onlyIfNew: true });
  const moved = await store.getWithMetadata(dataKey(m.agency_id), strong);
  if (moved) await store.delete(oldKey(userId));
  return moved;
}

export async function handle(
  req: Request,
  userId: string | undefined,
  store: Store,
): Promise<Response> {
  if (!userId) return no(401, 'Sign in to use saved data.');
  const m = await membership(store, userId);
  const key = dataKey(m.agency_id);

  if (req.method === 'GET') {
    const hit = await current(store, userId, m);
    return Response.json(
      { data: hit?.data ?? null, etag: hit?.etag ?? null, agency_id: m.agency_id },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (req.method === 'DELETE') {
    if (m.role !== 'owner') return no(403, 'Only the owner can delete the agency’s data.');
    // Copies first: if something fails halfway, the data is still listed and can be deleted again.
    for (let i = 0; i < COPIES; i++) await store.delete(copyKey(m.agency_id, i));
    await store.delete(oldKey(userId));
    await store.delete(key);
    return Response.json({ ok: true });
  }
  if (req.method !== 'PUT') return no(405, 'Method not allowed.');
  if (m.role === 'viewer') return no(403, 'You can view this agency’s data but not change it.');
  if (!req.headers.get('content-type')?.includes('application/json')) return no(415, 'Send JSON.');

  const raw = await req.text();
  if (raw.length > MAX) return no(413, 'There is too much data to save. The limit is 4 MB.');
  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return no(400, 'The data could not be read.');
  }
  // A browser that still holds another agency's records must not write them here.
  if (body?.agency_id && body.agency_id !== m.agency_id)
    return no(403, 'These records belong to another agency.');
  const d = body?.data;
  if (
    !d ||
    !Array.isArray(d.projects) ||
    !Array.isArray(d.campaigns) ||
    typeof d.settings !== 'object' ||
    !d.settings
  )
    return no(400, 'The data is not in the expected format.');
  const { data, dropped } = readAgency(d);
  if (dropped.length)
    return no(
      422,
      `Nothing was saved, because ${dropped.length} record${dropped.length > 1 ? 's are' : ' is'} not valid. ${dropped[0].errors[0]}`,
    );

  // A save only succeeds on top of the version this device last saw, so two devices cannot overwrite each other silently.
  const before = await current(store, userId, m);
  const now = new Date();
  const res = await store.setJSON(
    key,
    { ...data, saved_at: now.toISOString(), saved_by: userId },
    typeof body.etag === 'string' ? { onlyIfMatch: body.etag } : { onlyIfNew: true },
  );
  if (!res.modified) return no(409, 'Your data was changed on another device.');
  // One copy a day, for the last five days on which something was saved.
  if (before) {
    const saved = (before.data as { saved_at?: string }).saved_at;
    const today = now.toISOString().slice(0, 10);
    if (saved?.slice(0, 10) !== today) {
      const slot = Math.floor(now.getTime() / 864e5) % COPIES;
      await store
        .setJSON(copyKey(m.agency_id, slot), before.data)
        .catch((e) => console.error('The daily copy failed', e instanceof Error ? e.message : e));
    }
  }
  return Response.json({ etag: res.etag ?? null, agency_id: m.agency_id });
}
