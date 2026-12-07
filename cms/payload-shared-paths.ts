export const sharedEditorPath = '/payload-dev/admin/contenido-compartido';
export const sharedEditorApi = '/payload-dev/api/v1/shared-cms/';
export const sharedEditorGrant = '/payload-dev/api/v1/shared-editor-grant';
export const sharedEditorPilot = 'https://cms-dev-pilot.pueblo-magico-web-2pw.pages.dev';
export const layoutEditorPath = '/payload-dev/admin/constructor';
export const layoutPreviewPath = '/payload-dev/admin/constructor-preview/';
export const layoutMediaPath = '/payload-dev/admin/constructor-medios/';
export const layoutStaffApi = '/payload-dev/api/v1/layout/editorial/';

export function isLayoutPath(path: string) {
  return path === layoutEditorPath || path.startsWith(layoutPreviewPath) || path.startsWith(layoutMediaPath)
    || path.startsWith(sharedEditorApi + 'layout-');
}
