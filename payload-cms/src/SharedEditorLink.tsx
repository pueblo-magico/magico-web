import type { ServerProps } from 'payload';
import { layoutEditorPath, sharedEditorPath } from '../../cms/payload-shared-paths.ts';

export default function SharedEditorLink({ user }: Pick<ServerProps, 'user'>) {
  if (process.env.CMS_PAYLOAD_SHARED_EDITOR_ENABLED !== 'true' || !user?.active || user.role === 'reader') return null;
  return <><a className="nav__link" href={sharedEditorPath}>Contenido compartido</a>
    {process.env.CMS_PAYLOAD_BUILDER_ENABLED === 'true' && <a className="nav__link" href={layoutEditorPath}>Constructor</a>}
  </>;
}
