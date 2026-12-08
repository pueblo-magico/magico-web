import type { UIFieldServerProps } from 'payload';
import { layoutEditorPath } from '../../cms/payload-shared-paths.ts';
import { editorRoles } from './access.ts';

export default function BuilderLink({ id, req, kind }: UIFieldServerProps & { kind: 'event' | 'proposal' }) {
  const user = req.user;
  if (process.env.CMS_PAYLOAD_BUILDER_ENABLED !== 'true' || id == null
    || !user?.active || !editorRoles.some(role => role === user.role)) return null;
  return <p><a href={`${layoutEditorPath}?pagina=${kind}-${encodeURIComponent(String(id))}`}>Abrir diseño en Constructor</a></p>;
}
