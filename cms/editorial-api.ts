import { CmsError } from './content.ts';
import { page } from './html.ts';
import { adminAction, json, loadEntry, type Actor, type Db, type Env } from './store.ts';

export async function editorialAction(
  action: string, env: Env, db: Db, who: Actor, input: Record<string, unknown>,
): Promise<Response> {
  if (action === 'preview') {
    const entry = await loadEntry(db, input.id);
    if (!entry) throw new CmsError(404, 'No encontramos esa página.');
    return json({ markup: await page(JSON.parse(entry.draft)).text() });
  }
  return adminAction(action, env, db, who, input);
}
