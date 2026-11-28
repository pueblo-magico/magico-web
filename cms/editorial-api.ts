import { proposalContract } from './proposal-schema.ts';
import { CmsError } from './content.ts';
import { eventLayoutContract } from './event-layout-schema.ts';
import { eventDocument } from './event-document.ts';
import { page } from './html.ts';
import { adminAction, json, loadEntry, type Actor, type Db, type Env } from './store.ts';

export async function editorialAction(
  action: string, env: Env, db: Db, who: Actor, input: Record<string, unknown>, requestUrl: string,
): Promise<Response> {
  if (action === 'proposal-schema') return json(proposalContract);
  if (action === 'event-layout-schema') return json(eventLayoutContract);
  if (action === 'preview') {
    const entry = await loadEntry(db, input.id);
    if (!entry) throw new CmsError(404, 'No encontramos esa página.');
    const content = JSON.parse(entry.draft);
    const preview = entry.kind === 'event' ? await eventDocument(content, env, requestUrl, true) : page(content);
    return json({ markup: await preview.text(), interactive: entry.kind === 'event' && !!env.ASSETS });
  }
  return adminAction(action, env, db, who, input);
}
