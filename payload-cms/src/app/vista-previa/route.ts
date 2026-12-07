import config from '@payload-config';
import { getPayload } from 'payload';
import { getIdentity } from '@/access';
import { renderEditorialPreview } from '@/editorial-preview';
import { payloadPath } from '@/paths';
import { persistence, pilotOrigin, privateHeaders } from '@/runtime';
import { draftRevision, openStaffDraft, requireStaffEditor } from '@/staff-drafts';
import { parseJson, readSmallBody, staffRouteContext } from '@/staff-proof';
import { previewShell, readStaffPreview } from '@/staff-preview';

const respond = (status: number) => new Response('Vista previa no disponible.', { status, headers: privateHeaders });

function matchesPath(request: Request) {
  const context = staffRouteContext(request);
  return context?.url.pathname === payloadPath('/vista-previa') && !context.url.search;
}

export function GET(request: Request) {
  return matchesPath(request) ? previewShell() : respond(404);
}

export async function POST(request: Request) {
  if (!matchesPath(request) || request.headers.get('Origin') !== pilotOrigin) return respond(404);
  try {
    const identity = await getIdentity(request.headers);
    if (!identity) return respond(401);
    const token = await readStaffPreview(parseJson(await readSmallBody(request, 2200)));
    if (token.issuer !== identity.issuer || token.subject !== identity.subject) return respond(404);
    const payload = await getPayload({ config });
    const { D1 } = await persistence();
    const user = await requireStaffEditor(payload, identity);
    const draft = await openStaffDraft(payload, D1, user, token, 1);
    if (draftRevision(draft.row) !== token.revision) return respond(404);
    return renderEditorialPreview('experiences', draft.doc);
  } catch {
    return respond(404);
  }
}
