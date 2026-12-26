import { getAccountContext } from '../../../lib/account';
import { getPluginCatalog } from '../../../lib/plugins/registry';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const account = await getAccountContext(request);
  if (!account) return Response.json({ error: 'Please sign in to view plugins.' }, { status: 401 });
  return Response.json({ plugins: getPluginCatalog() }, { headers: { 'Cache-Control': 'private, no-store' } });
}
