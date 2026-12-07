import config from '@payload-config';
import { getPayload } from 'payload';
import { installation, persistence, privateHeaders } from '@/runtime';
import { draftRevision, openStaffDraft, requireStaffEditor, saveStaffDraft, staffEntry } from '@/staff-drafts';
import { StaffEditorialError, stale, verifyStaffRequest } from '@/staff-proof';
import { createStaffPreview } from '@/staff-preview';

export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  try {
    const input = await verifyStaffRequest(request, (await context.params).action);
    const payload = await getPayload({ config });
    const { D1 } = await persistence();
    const user = await requireStaffEditor(payload, input);
    const data = { version: 1, installation };
    if (input.action === 'save') {
      return Response.json({ ...data, entry: await saveStaffDraft(payload, D1, user, input) }, { headers: privateHeaders });
    }
    const draft = await openStaffDraft(payload, D1, user, input);
    if (input.action === 'access') return Response.json({ ...data, canEditDraft: true }, { headers: privateHeaders });
    if (input.action === 'preview') {
      if (draftRevision(draft.row) !== input.revision) throw stale();
      return Response.json({ ...data, revision: input.revision, preview: await createStaffPreview(input) }, { headers: privateHeaders });
    }
    return Response.json({ ...data, entry: staffEntry(draft) }, { headers: privateHeaders });
  } catch (error) {
    const known = error instanceof StaffEditorialError;
    return Response.json({ error: known ? error.code : 'payload_editorial_unavailable' },
      { status: known ? error.status : 503, headers: privateHeaders });
  }
}
