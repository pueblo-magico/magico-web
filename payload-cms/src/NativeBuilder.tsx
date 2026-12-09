'use client';

import { defaultPageNavigation, navigationChoices, type NavigationStyle } from '../../cms/page-layout-navigation.ts';
import { focusedLayoutPath } from '../../cms/payload-shared-paths.ts';
import { previewPaneUrl } from '../../public/cms-layout-editor.v1.js';
import '../../public/cms-layout-admin.v1.css';

import { Banner, Button, Collapsible, useDocumentInfo, useFormModified, useFormProcessing } from '@payloadcms/ui';
import { useEffect, useId, useRef, useState } from 'react';
import { DesignSelect, PropertyInput } from './NativeBuilderInputs';
import { builderRequest, layoutRows, type Catalog, type Entry, type Layout, type Node } from './native-builder-client';
import './native-builder.css';
import { payloadPath } from './paths.ts';

type DraftState = { entry: Entry; layout: Layout };
const editable = (node: Node) => node.type !== 'decoration' && (node.type !== 'fragment' || String(node.props.text ?? '').trim());

export default function NativeBuilder({ page }: { page: string }) {
  const prefix = useId();
  const { lastUpdateTime } = useDocumentInfo();
  const formModified = useFormModified();
  const formSaving = useFormProcessing();
  const [draft, setDraft] = useState<DraftState>();
  const [catalog, setCatalog] = useState<Catalog>();
  const [collapsed, setCollapsed] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const [selected, setSelected] = useState('');
  const [insertType, setInsertType] = useState('');
  const [recipeId, setRecipeId] = useState('');
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const dirty = !!draft && draft.layout !== draft.entry.layout;
  const shouldLoad = !collapsed || previewOpen;

  useEffect(() => {
    if (!shouldLoad) return;
    const request = new AbortController();
    Promise.all([
      builderRequest<Catalog>('documentation', {}, { signal: request.signal }),
      builderRequest<{ entry: Entry }>('open', { id: page }, { signal: request.signal }),
    ]).then(([schema, { entry }]) => {
      if (request.signal.aborted) return;
      setCatalog(schema);
      setDraft(previous => {
        if (!previous || previous.layout === previous.entry.layout) return { entry, layout: entry.layout };
        if (JSON.stringify(previous.entry.layout) === JSON.stringify(entry.layout)) return { entry, layout: previous.layout };
        return previous;
      });
    }).catch(error => { if (!request.signal.aborted) setNotice({ text: (error as Error).message, error: true }); });
    return () => request.abort();
  }, [shouldLoad, lastUpdateTime, page]);

  useEffect(() => {
    if (!dirty) return;
    const request = new AbortController();
    window.addEventListener('beforeunload', event => { event.preventDefault(); event.returnValue = ''; }, { signal: request.signal });
    document.addEventListener('click', event => {
      if (event.button !== 0 || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element && event.target.closest('a[href]');
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self')
        || link.origin !== location.origin || link.pathname === location.pathname) return;
      if (!window.confirm('¿Salir sin guardar los cambios del diseño?')) { event.preventDefault(); event.stopPropagation(); }
    }, { capture: true, signal: request.signal });
    return () => request.abort();
  }, [dirty]);

  const layout = draft?.layout;
  const fixed = layout?.template === 'huella-sonora';
  const rows = layoutRows(layout?.sections ?? []);
  const active = rows.find(row => row.node.id === selected) ?? rows.find(row => editable(row.node));
  const label = (node: Node) => {
    const title = node.props.title || node.props.label || node.props.name || node.props.text || node.props.q;
    const type = (fixed ? catalog?.huella.fields[node.id]?.title : catalog?.components[node.type]?.label) ?? node.type;
    return title ? `${type} · ${String(title).slice(0, 72)}` : type;
  };
  const fields = active && (fixed ? catalog?.huella.fields[active.node.id]?.fields : catalog?.components[active.node.type]?.fields);
  const container = !!active && !!catalog?.components[active.node.type]?.container;
  const insertOptions = Object.entries(catalog?.components ?? {})
    .filter(([type, spec]) => !spec.internal && (container || type === 'section'))
    .map(([value, spec]) => ({ value, label: spec.label }));
  const recipes = (catalog?.recipes ?? []).filter(recipe => page.startsWith(recipe.kind + '-'));
  const navigationDefault = defaultPageNavigation(page.startsWith('proposal-') ? 'proposal' : 'event');
  const navigationOptions = [{ value: 'default', label: `Por defecto (${navigationChoices.find(choice => choice.value === navigationDefault)!.label})` },
    ...navigationChoices];

  function change(update: (layout: Layout, selection: ReturnType<typeof layoutRows>[number] | undefined) => void) {
    if (!draft || working) return;
    const copy = structuredClone(draft.layout);
    update(copy, layoutRows(copy.sections).find(row => row.node.id === active?.node.id));
    setDraft({ ...draft, layout: copy });
    setNotice(undefined);
  }

  function move(offset: number) {
    change((_layout, row) => {
      if (!row || row.index + offset < 0 || row.index + offset >= row.branch.length) return;
      row.branch.splice(row.index, 1);
      row.branch.splice(row.index + offset, 0, row.node);
    });
  }

  function moveInto(parentId: string) {
    change((copy, row) => {
      if (!row) return;
      const parent = layoutRows(copy.sections).find(item => item.node.id === parentId)?.node;
      const destination = parent ? (parent.children ??= []) : copy.sections;
      row.branch.splice(row.index, 1);
      destination.push(row.node);
    });
  }

  function add(type: string, inside: boolean) {
    const spec = catalog?.components[type];
    if (!spec || spec.internal || (!inside && type !== 'section')) return;
    const id = crypto.randomUUID();
    change((copy, row) => {
      const branch = inside && row ? (row.node.children ??= []) : copy.sections;
      branch.push({ id, type, props: Object.fromEntries(Object.entries(spec.fields).map(([key, field]) => [key, field.initial])) });
    });
    setSelected(id);
    setInsertType('');
  }

  function remove() {
    if (!active || !window.confirm(`¿Eliminar «${label(active.node)}» y sus componentes?`)) return;
    change((_layout, row) => { if (row) row.branch.splice(row.index, 1); });
    setSelected(active.parent?.id ?? '');
  }

  async function reload() {
    if (dirty && !window.confirm('¿Descartar los cambios del diseño y abrir la última versión?')) return;
    setWorking(true);
    try {
      const [schema, { entry }] = await Promise.all([builderRequest<Catalog>('documentation'), builderRequest<{ entry: Entry }>('open', { id: page })]);
      setCatalog(schema);
      setDraft({ entry, layout: entry.layout });
      setNotice({ text: 'Diseño actualizado.' });
    } catch (error) { setNotice({ text: (error as Error).message, error: true }); }
    finally { setWorking(false); }
  }

  async function save() {
    if (!draft || working || formModified || formSaving) return;
    setWorking(true);
    setNotice(undefined);
    try {
      const { entry } = await builderRequest<{ entry: Entry }>('save', { id: page, revision: draft.entry.revision, layout: draft.layout });
      setDraft({ entry, layout: entry.layout });
      setNotice({ text: 'Diseño guardado como borrador.' });
    } catch (error) { setNotice({ text: (error as Error).message, error: true }); }
    finally { setWorking(false); }
  }

  async function applyRecipe() {
    const recipe = recipes.find(item => item.id === recipeId);
    if (!recipe || !draft || !window.confirm(`¿Reemplazar el diseño de este borrador por «${recipe.title}»?`)) return;
    setWorking(true);
    try {
      const { template } = await builderRequest<{ template: { layout: Layout } }>('open', { recipe: recipe.id });
      setDraft({ ...draft, layout: { ...template.layout, navigation: draft.layout.navigation } });
      setSelected('');
      setInsertType('');
      setRecipeId('');
      setNotice(undefined);
    } catch (error) { setNotice({ text: (error as Error).message, error: true }); }
    finally { setWorking(false); }
  }

  const excluded = new Set(active ? [active.node.id, ...layoutRows(active.node.children ?? []).map(row => row.node.id)] : []);
  const destinations = rows.filter(row => !excluded.has(row.node.id) && row.node !== active?.parent
    && editable(row.node) && catalog?.components[row.node.type]?.container);
  const moveOptions = [
    ...(active?.node.type === 'section' && active.parent ? [{ value: '$root', label: 'Nivel principal' }] : []),
    ...destinations.map(row => ({ value: row.node.id, label: label(row.node) })),
  ];

  return <div className="native-builder" data-native-builder={page}>
    <div className="native-builder-actions">
      <Button el="anchor" url={payloadPath('/admin/collections/' + (page.startsWith('event-') ? 'experiences/' : 'proposals/') + page.split('-').at(-1) + '/diseno')}
        size="small" buttonStyle="secondary" margin={false}>Editar página completa</Button>
      <Button el="anchor" newTab url={focusedLayoutPath(page)} size="small" margin={false}>Abrir editor en pantalla completa</Button>
      <Button type="button" size="small" buttonStyle="secondary" margin={false}
        aria-controls={prefix + '-preview'} aria-expanded={previewOpen}
        onClick={() => { if (!previewOpen) setCollapsed(false); setPreviewOpen(!previewOpen); }}>
        {previewOpen ? 'Ocultar vista previa' : 'Mostrar vista previa'}
      </Button>
    </div>
    <div className="pm-preview-split">
    <Collapsible header="Constructor de página" isCollapsed={collapsed} onToggle={setCollapsed}>
      {!collapsed && <>
        <div className="native-builder-actions">
          <Button type="button" size="small" margin={false} disabled={working || !draft || formModified || formSaving || (!dirty && draft.entry.hasLayout)}
            onClick={() => void save()}>{working ? 'Procesando…' : 'Guardar diseño'}</Button>
          <Button type="button" size="small" buttonStyle="secondary" margin={false} disabled={working} onClick={() => void reload()}>Actualizar</Button>
          {draft?.entry.publishedUrl && <Button el="anchor" newTab url={draft.entry.publishedUrl} size="small" buttonStyle="secondary" margin={false}>Abrir página publicada</Button>}
        </div>
        {formModified && <Banner type="info">Guardá primero los cambios del formulario para actualizar la versión del borrador.</Banner>}
        {dirty && !notice && <p role="status">Hay cambios del diseño sin guardar.</p>}
        {notice && <div role={notice.error ? 'alert' : 'status'}><Banner type={notice.error ? 'error' : 'success'}>{notice.text}</Banner></div>}
        {!draft && !notice && <p role="status">Cargando diseño…</p>}
        {draft && <fieldset className="native-builder-navigation" disabled={working}>
          <legend>Navegación de la página</legend>
          {(['header', 'footer'] as const).map((key) => <DesignSelect key={key} name={prefix + '-' + key}
            label={key === 'header' ? 'Encabezado' : 'Pie de página'} value={layout?.navigation?.[key] ?? 'default'}
            options={navigationOptions} onChange={value => change(copy => {
              const navigation = { ...copy.navigation };
              if (value === 'default') delete navigation[key];
              else navigation[key] = value as NavigationStyle;
              copy.navigation = Object.keys(navigation).length ? navigation : undefined;
            })} />)}
        </fieldset>}
        {draft && catalog && <fieldset className="native-builder-body" disabled={working} aria-label="Componentes de la página">
          <div>
            {rows.some(row => editable(row.node)) && <DesignSelect name={prefix + '-section'} label="Sección o componente"
              value={active?.node.id} onChange={id => { setSelected(id); setInsertType(''); }}
              options={rows.filter(row => editable(row.node)).map(row => ({
                value: row.node.id, label: '  '.repeat(row.depth) + label(row.node),
              }))} />}
            {!fixed && <>
              <Button type="button" size="small" buttonStyle="secondary" margin={false} onClick={() => add('section', false)}>Agregar sección</Button>
              {container && <div className="native-builder-move">
                <DesignSelect name={prefix + '-insert'} label="Componente nuevo" options={insertOptions} value={insertType} onChange={setInsertType} />
                <Button type="button" size="small" buttonStyle="secondary" margin={false} disabled={!insertType}
                  onClick={() => add(insertType, true)}>Agregar dentro</Button>
              </div>}
              {recipes.length > 0 && <div className="native-builder-move">
                <DesignSelect name={prefix + '-recipe'} label="Plantilla" value={recipeId} onChange={setRecipeId}
                  options={recipes.map(recipe => ({ value: recipe.id, label: recipe.title }))} />
                <Button type="button" size="small" buttonStyle="secondary" margin={false} disabled={!recipeId}
                  onClick={() => void applyRecipe()}>Aplicar plantilla</Button>
              </div>}
            </>}
          </div>
          {active && <div>
            <h4>{label(active.node)}</h4>
            <div className="native-builder-actions">
              <Button type="button" size="small" buttonStyle="secondary" margin={false} disabled={active.index === 0} onClick={() => move(-1)}>Subir</Button>
              <Button type="button" size="small" buttonStyle="secondary" margin={false} disabled={active.index === active.branch.length - 1} onClick={() => move(1)}>Bajar</Button>
              {!fixed && <Button type="button" size="small" buttonStyle="secondary" margin={false} onClick={remove}>Eliminar</Button>}
            </div>
            {!fixed && moveOptions.length > 0 && <DesignSelect name={prefix + '-move'} label="Mover a otra sección"
              options={moveOptions} onChange={moveInto} />}
            {Object.entries(fields ?? {}).map(([key, field]) => <PropertyInput key={active.node.id + ':' + key}
              name={prefix + '-' + active.node.id + '-' + key} field={field} value={active.node.props[key] ?? field.initial}
              images={fixed ? catalog.huella.images : undefined}
              onChange={value => change((_layout, row) => { if (row) row.node.props[key] = value; })} />)}
          </div>}
        </fieldset>}
      </>}
    </Collapsible>
    <aside id={prefix + '-preview'} className="pm-preview-pane" aria-label="Vista previa guardada" hidden={!previewOpen}>
      {previewOpen && <div className="pm-preview-controls">
        <strong>Vista previa guardada</strong>
        {draft && <>
          <a href={draft.entry.previewUrl} target="_blank" rel="noopener noreferrer">Abrir en otra pestaña</a>
          <Button type="button" size="small" buttonStyle="secondary" margin={false}
            onClick={() => { if (previewFrame.current) previewFrame.current.src = previewFrame.current.src; }}>Recargar vista previa</Button>
        </>}
      </div>}
      {previewOpen && draft && <iframe ref={previewFrame} title="Vista previa del borrador" src={previewPaneUrl(draft.entry.previewUrl)} />}
    </aside>
    </div>
  </div>;
}
