import config from '@payload-config';
import { getPayload } from 'payload';
import { canPublish } from '@/access';
import { builderPublication } from '@/builder-publication';
import { CmsError } from '../../../../../../../../cms/content.ts';
import { editHuellaLayout, huellaBlocks, huellaImages, huellaPilotSlug, normalizeHuellaLayout } from '@/huella';
import { payloadPath } from '@/paths';
import { installation, persistence, pilotOrigin, privateHeaders } from '@/runtime';
import { draftRevision, openStaffDraft, publishedRevision, requireStaffEditor, saveStaffDraft } from '@/staff-drafts';
import { invalid, missing, positive, StaffEditorialError, stale, verifyStaffEnvelope } from '@/staff-proof';

const operations = new Set(['access', 'documentation', 'list', 'open', 'media', 'amend', 'save', 'preview', 'publish', 'publication']);
const prefix = '/api/v1/native-huella/editorial/';
const conversation = /^[a-f0-9]{8}-[a-f0-9]{4}-8c77-[a-f0-9]{4}-[a-f0-9]{12}$/;
const operation = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const respond = (data: object) => Response.json({ version: 1, installation, ...data }, { headers: privateHeaders });

export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await context.params;
    if (!operations.has(action)) throw missing();
    const { body, identity } = await verifyStaffEnvelope(request, action, prefix, 160_000, conversation);
    if (body.slug !== undefined && body.slug !== huellaPilotSlug || body.kind !== undefined && body.kind !== 'event') throw missing();
    if (body.id !== undefined && (typeof body.id !== 'string' || !/^[1-9]\d{0,15}$/.test(body.id) || !positive(Number(body.id)))) throw invalid();
    const id = body.id as string | undefined;
    const payload = await getPayload({ config });
    const { D1 } = await persistence();
    const user = await requireStaffEditor(payload, identity);
    const existing = await openStaffDraft(payload, D1, user, { id, slug: huellaPilotSlug });
    if (action === 'publish' || action === 'publication') {
      if (!id || Number(id) !== existing.row.parent_id) throw missing();
      return respond({ publication: await builderPublication(payload, D1, user, identity, action, { kind: 'event', id: Number(id) }, body, id) });
    }
    const nativeLayout = normalizeHuellaLayout(existing.doc.layoutSections);
    const entry = { id: String(existing.row.parent_id), kind: 'event', slug: huellaPilotSlug, title: existing.doc.title,
      revision: draftRevision(existing.row), lastOperationId: existing.row.operation_id, hasLayout: true, canPublish: canPublish(user), isPublished: existing.row.published_at !== null };
    if (action === 'access') return respond({ canEditDraft: true });
    if (action === 'documentation') return respond({ template: 'huella-sonora', fields: huellaBlocks,
      operations: ['set', 'move'], note: 'Native Payload Huella Sonora draft. A move reorders a component within the same parent.' });
    if (action === 'list') return respond({ entries: [entry], total: 1 });
    if (action === 'media') {
      const query = typeof body.query === 'string' ? body.query.toLowerCase().slice(0, 160) : '';
      return respond({ images: huellaImages.filter(asset => asset.src.toLowerCase().includes(query)).map(({ src }) => ({ src, name: src.split('/').at(-1) })), nextOffset: null });
    }
    if (action === 'open') return respond({ entry: { ...entry, layout: nativeLayout } });
    if (body.revision !== entry.revision && action !== 'save') throw stale();
    if (action === 'preview') return respond({ entry,
      preview: { provider: 'payload-native-layout', url: pilotOrigin + payloadPath(`/vista-previa/experiences/${entry.id}?revision=${entry.revision}`) } });
    if (action === 'amend') {
      try { const { layout, changes } = editHuellaLayout(nativeLayout, body.operations); return respond({ entry, candidate: { layout }, changes }); }
      catch { throw invalid(); }
    }
    if (action !== 'save' || id !== entry.id || !positive(body.revision) || typeof body.operationId !== 'string' || !operation.test(body.operationId)) throw invalid();
    let layout;
    try { layout = normalizeHuellaLayout(body.layout); } catch { throw invalid(); }
    const saved = await saveStaffDraft(payload, D1, user, { ...identity, action: 'save', id, slug: huellaPilotSlug,
      expectedRevision: body.revision, expectedPublishedRevision: publishedRevision(existing.row), operationId: body.operationId, patch: { field: 'layoutSections', value: layout } });
    return respond({ entry: { ...entry, revision: saved.revision, lastOperationId: saved.lastOperationId } });
  } catch (error) {
    if (error instanceof CmsError) return Response.json({ error: error.code ?? 'invalid_layout', message: error.message }, { status: error.status, headers: privateHeaders });
    const known = error instanceof StaffEditorialError;
    return Response.json({ error: known ? error.code : 'payload_editorial_unavailable' }, { status: known ? error.status : 503, headers: privateHeaders });
  }
}
