import config from '@payload-config';
import { getPayload } from 'payload';
import { layoutEditorShell } from '../../../../../../../../cms/page-layout-editor.ts';
import { layoutEditorPath, layoutMediaPath, layoutBrowserApi } from '../../../../../../../../cms/payload-shared-paths.ts';
import { browserEditor, builderAction, builderContext, builderError, legacyImage, uploadBuilderImage } from '@/builder';
import { denied, invalid, isRecord, missing, parseJson, readSmallBody } from '@/staff-proof';

type Params = { params: Promise<{ action: string }> };

export async function GET(request: Request, { params }: Params) {
  try {
    const { action } = await params;
    const { url, env } = builderContext();
    const shell = action === 'shell' && url.pathname === layoutEditorPath;
    const oldMedia = action === 'legacy-media' && url.pathname.startsWith(layoutMediaPath);
    if (!shell && !oldMedia) throw missing();
    await browserEditor(await getPayload({ config }), request);
    return shell ? layoutEditorShell() : await legacyImage(url.pathname, env);
  } catch (error) { return builderError(error); }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { action } = await params;
    const { env, url } = builderContext();
    if (url.pathname !== layoutBrowserApi + action || url.search) throw missing();
    if (request.headers.get('Origin') !== url.origin) throw denied();
    const payload = await getPayload({ config });
    const user = await browserEditor(payload, request);
    if (action === 'upload') return await uploadBuilderImage(payload, user, request);
    const input = parseJson(await readSmallBody(request, 192_000));
    if (!isRecord(input)) throw invalid();
    return await builderAction(payload, user, env, {
      issuer: user.oidcIssuer, subject: user.oidcSubject, actor: String(user.id), conversation: 'browser',
    }, action, input, true);
  } catch (error) { return builderError(error); }
}
