import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/functions';
import { getUser } from '@netlify/identity';
import { handle, type Store } from '../lib/workspace.mts';

export default async (req: Request, context: Context) => {
  try {
    const user = await getUser();
    // Previews get their own store so tests never touch real accounts. Data is kept in Frankfurt.
    const name = context.deploy?.context === 'production' ? 'workspaces' : 'workspaces-preview';
    return await handle(
      req,
      user?.id,
      getStore({ name, region: 'eu-central-1' }) as unknown as Store,
    );
  } catch (e) {
    console.error('Workspace request failed', e);
    return Response.json({ error: 'Saved data is not available right now.' }, { status: 500 });
  }
};

export const config: Config = {
  path: '/api/workspace',
  method: ['GET', 'PUT', 'DELETE'],
  rateLimit: {
    action: 'rate_limit',
    aggregateBy: ['ip', 'domain'],
    windowSize: 60,
    windowLimit: 60,
  },
};
