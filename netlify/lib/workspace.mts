// Storage rules for one person's saved data, kept apart from Netlify so they can be tested.
export interface Store {
  getWithMetadata(
    key: string,
    o: { type: 'json'; consistency: 'strong' },
  ): Promise<{ data: unknown; etag?: string } | null>;
  setJSON(
    key: string,
    v: unknown,
    o: { onlyIfMatch: string } | { onlyIfNew: true },
  ): Promise<{ modified: boolean; etag?: string }>;
  delete(key: string): Promise<unknown>;
}
const MAX = 4_000_000;
const no = (status: number, error: string) => Response.json({ error }, { status });

export async function handle(
  req: Request,
  userId: string | undefined,
  store: Store,
): Promise<Response> {
  if (!userId) return no(401, 'Sign in to use saved data.');
  const key = `user/${userId}`; // from the verified session, never from the request

  if (req.method === 'GET') {
    const hit = await store.getWithMetadata(key, { type: 'json', consistency: 'strong' });
    return Response.json(
      { data: hit?.data ?? null, etag: hit?.etag ?? null },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
  if (req.method === 'DELETE') {
    await store.delete(key);
    return Response.json({ ok: true });
  }
  if (req.method !== 'PUT') return no(405, 'Method not allowed.');
  if (!req.headers.get('content-type')?.includes('application/json')) return no(415, 'Send JSON.');

  const raw = await req.text();
  if (raw.length > MAX) return no(413, 'There is too much data to save. The limit is 4 MB.');
  let body: any;
  try {
    body = JSON.parse(raw);
  } catch {
    return no(400, 'The data could not be read.');
  }
  const d = body?.data;
  if (
    !d ||
    !Array.isArray(d.projects) ||
    !Array.isArray(d.campaigns) ||
    typeof d.settings !== 'object' ||
    !d.settings
  )
    return no(400, 'The data is not in the expected format.');

  // A save only succeeds on top of the version this device last saw, so two devices cannot overwrite each other silently.
  const clean = {
    projects: d.projects,
    campaigns: d.campaigns,
    settings: d.settings,
    own: { projects: !!d.own?.projects, campaigns: !!d.own?.campaigns },
  };
  const res = await store.setJSON(
    key,
    clean,
    typeof body.etag === 'string' ? { onlyIfMatch: body.etag } : { onlyIfNew: true },
  );
  return res.modified
    ? Response.json({ etag: res.etag ?? null })
    : no(409, 'Your data was changed on another device.');
}
