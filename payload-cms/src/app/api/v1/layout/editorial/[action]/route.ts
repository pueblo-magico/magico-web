import config from '@payload-config';
import { getPayload } from 'payload';
import { builderAction, builderContext, builderError } from '@/builder';
import { requireStaffEditor } from '@/staff-drafts';
import { verifyStaffEnvelope } from '@/staff-proof';

const conversation = /^[a-f0-9]{8}-[a-f0-9]{4}-8c76-[a-f0-9]{4}-[a-f0-9]{12}$/u;

export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  try {
    const { action } = await params;
    const { env } = builderContext();
    const { body, identity } = await verifyStaffEnvelope(request, action, '/api/v1/layout/editorial/',
      action === 'prepare_draft' || action === 'save_draft' ? 768_000 : 192_000, conversation);
    const payload = await getPayload({ config });
    const user = await requireStaffEditor(payload, identity);
    return await builderAction(payload, user, env, identity, action, body);
  } catch (error) { return builderError(error); }
}
