'use client';

import { useEffect, useRef } from 'react';
import { mountLayoutBuilder } from '../../public/cms-layout-editor.v1.js';
import { focusedLayoutPath, layoutBrowserApi } from '../../cms/payload-shared-paths.ts';
import '../../public/cms-layout-admin.v1.css';
import '../../public/cms-rich-text.v1.css';

export default function BuilderWorkspace({ page }: { page: string }) {
  const container = useRef<HTMLElement>(null);
  useEffect(() => {
    if (container.current) return mountLayoutBuilder(container.current);
  }, [page]);
  return <section ref={container} className="pm-layout-admin pm-layout-admin--embedded" data-api={layoutBrowserApi}
    data-page={page} aria-label="Constructor de la página">
    <header className="pm-builder-toolbar">
      <a className="pm-builder-action" href={focusedLayoutPath(page)} target="_blank" rel="noopener">Abrir editor en pantalla completa</a>
      <div id="layout-toolbar" />
    </header>
    <p id="layout-status" role="status" aria-live="polite" />
    <div className="pm-preview-split">
      <div className="pm-builder-workspace" id="layout-editor" aria-label="Editor de diseño"><p>Cargando diseño…</p></div>
      <aside id="layout-preview-pane" className="pm-preview-pane" aria-label="Vista previa guardada" hidden />
    </div>
    <dialog id="layout-dialog" className="pm-builder-dialog" />
  </section>;
}
