'use client';

import React from 'react';
import { JSONField, useField, useFormFields } from '@payloadcms/ui';
import type { JSONFieldClientComponent } from 'payload';
import { huellaBlocks, huellaImages, huellaPilotSlug, initialHuellaLayout, isHuellaLayout, type HuellaLayout, type HuellaNode } from '../../src/huella-sonora/layout';

function Editor({ path, readOnly }: { path: string; readOnly?: boolean }) {
  const { value, setValue } = useField<HuellaLayout>({ path });
  const layout = isHuellaLayout(value) ? value : undefined;
  const [selected, setSelected] = React.useState('hero');
  if (!layout) return <section><h3>Diseño · Huella Sonora</h3><button className="btn btn--style-secondary" type="button" disabled={readOnly}
    onClick={() => setValue(initialHuellaLayout())}>Cargar plantilla de Huella Sonora</button></section>;

  const flatten = (nodes: HuellaNode[], level = 0): { node: HuellaNode; level: number; index: number; length: number }[] =>
    nodes.flatMap((node, index) => [{ node, level, index, length: nodes.length }, ...flatten(node.children ?? [], level + 1)]);
  const items = flatten(layout.sections);
  const active = items.find(({ node }) => node.id === selected) ?? items[0];
  if (!active) return null;
  const schema = huellaBlocks[active.node.id];
  const reshape = (nodes: HuellaNode[], update: (list: HuellaNode[], index: number) => HuellaNode[]): HuellaNode[] => {
    const index = nodes.findIndex(node => node.id === active.node.id);
    if (index !== -1) return update(nodes, index);
    return nodes.map(node => node.children ? { ...node, children: reshape(node.children, update) } : node);
  };
  function move(offset: number) {
    if (!layout || readOnly) return;
    const sections = reshape(layout.sections, (list, index) => {
      const target = index + offset;
      if (target < 0 || target >= list.length) return list;
      const copy = [...list];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
    setValue({ ...layout, sections });
  }

  function write(key: string, value: string) {
    if (!layout || readOnly) return;
    setValue({ ...layout, sections: reshape(layout.sections, (list,index) =>
      list.map((node,i) => i === index ? { ...node, props: { ...node.props, [key]: value } } : node)) });
  }

  return <fieldset style={{ display: 'grid', gap: '1rem', border: '1px solid var(--theme-elevation-150)', padding: '1rem', marginBottom: 'var(--base)' }}>
    <legend>Diseño · Huella Sonora</legend>
    <label htmlFor="huella-component">Sección o componente</label>
    <select id="huella-component" value={active.node.id} onChange={event => setSelected(event.target.value)}>
      {items.map(({ node, level }) => <option key={node.id} value={node.id}>
        {'  '.repeat(level)}{huellaBlocks[node.id].title}{node.props.title || node.props.q ? ` · ${node.props.title || node.props.q}` : ''}
      </option>)}
    </select>
    <div style={{ display: 'flex', gap: '0.5rem' }}>
      <button className="btn btn--style-secondary" type="button" disabled={readOnly || active.index === 0} onClick={() => move(-1)}>Subir</button>
      <button className="btn btn--style-secondary" type="button" disabled={readOnly || active.index === active.length - 1} onClick={() => move(1)}>Bajar</button>
    </div>
    {Object.entries(schema.fields).map(([key, field]) => {
      const id = `huella-${active.node.id}-${key}`;
      const value = active.node.props[key] ?? '';
      return <div className="field-type text" key={id}>
        <label className="field-label" htmlFor={id}>{field.label}</label>
        {field.kind === 'image' ? <>
          <select id={id} value={value} disabled={readOnly} onChange={event => write(key, event.target.value)}>
            {huellaImages.map(({ src }) => <option key={src} value={src}>{src.split('/').at(-1)}</option>)}
          </select>
          {value && <img alt="Imagen seleccionada" src={value} style={{ display: 'block', maxHeight: '10rem', maxWidth: '100%', marginTop: '0.5rem' }} />}
        </> : field.kind === 'lines' || field.initial.length > 110 || ['text', 'intro', 'a', 'bio'].includes(key)
          ? <textarea id={id} rows={field.kind === 'lines' ? 5 : 3} value={value} readOnly={readOnly} onChange={event => write(key, event.target.value)} />
          : <input id={id} type="text" value={value} readOnly={readOnly} onChange={event => write(key, event.target.value)} />}
      </div>;
    })}
  </fieldset>;
}

const HuellaLayoutField: JSONFieldClientComponent = props => {
  const slug = useFormFields(([fields]) => fields.slug?.value);
  return slug === huellaPilotSlug ? <Editor key={props.path} path={props.path} readOnly={props.readOnly} /> : <JSONField {...props} />;
};

export default HuellaLayoutField;
