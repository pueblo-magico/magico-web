'use client';

import { Button, CheckboxInput, FieldLabel, ReactSelect, TextInput, TextareaInput } from '@payloadcms/ui';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { createRichTextEditor } from '../../public/cms-rich-text.v1.js';
import '../../public/cms-rich-text.v1.css';
import { builderRequest, type FieldSpec, type Media, type Value } from './native-builder-client';

export function DesignSelect({ name, label, options, value, onChange }: {
  name: string; label: string; options: { label: string; value: string }[]; value?: string;
  onChange(value: string): void;
}) {
  return <div className="field-type select">
    <FieldLabel htmlFor={name} label={label} />
    <ReactSelect inputId={name} isClearable={false} options={options} value={options.find(option => option.value === value) ?? []}
      onChange={option => { if (option && 'value' in option && typeof option.value === 'string') onChange(option.value); }} />
  </div>;
}

export function PropertyInput({ name, field, value, onChange, images }: {
  name: string; field: FieldSpec; value: Value; onChange(value: Value): void; images?: string[];
}) {
  const [showMedia, setShowMedia] = useState(false);
  if (field.kind === 'flag') return <CheckboxInput id={name} name={name} label={field.label}
    checked={value === true} onToggle={event => onChange(event.target.checked)} />;
  const options = field.kind === 'image' ? images : field.options;
  if (options) return <DesignSelect name={name} label={field.label} value={String(value)} onChange={onChange}
    options={options.map(option => ({ value: option, label: images && field.kind === 'image' ? option.split('/').at(-1)! : option }))} />;
  if (field.kind === 'rich') return <RichTextInput name={name} label={field.label} value={String(value)} onChange={onChange} />;
  if (field.kind === 'lines') return <TextareaInput path={name} label={field.label} rows={4}
    value={String(value)} onChange={event => onChange(event.target.value)} />;
  if (field.kind === 'number') return <div className="native-builder-number">
    <label htmlFor={name}>{field.label}</label>
    <input id={name} type="number" value={Number(value)} onChange={event => onChange(event.target.valueAsNumber || 0)} />
  </div>;
  return <div>
    <TextInput path={name} label={field.label} value={String(value)} onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }} />
    {field.kind === 'image' && <>
      <Button type="button" size="small" buttonStyle="secondary" margin={false}
        onClick={() => setShowMedia(!showMedia)}>{showMedia ? 'Cerrar biblioteca' : 'Elegir imagen'}</Button>
      {showMedia && <MediaPicker name={name} onChoose={src => { onChange(src); setShowMedia(false); }} />}
    </>}
  </div>;
}

function RichTextInput({ name, label, value, onChange }: { name: string; label: string; value: string; onChange(value: string): void }) {
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<ReturnType<typeof createRichTextEditor>>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);
  useEffect(() => {
    const control = createRichTextEditor(name, label, '', value => onChangeRef.current(value));
    editor.current = control;
    container.current?.append(control.element);
    return () => control.element.remove();
  }, [name, label]);
  useEffect(() => { editor.current?.setValue(value); }, [name, label, value]);
  return <div className="field-type"><FieldLabel htmlFor={name} label={label} /><div ref={container} /></div>;
}

function MediaPicker({ name, onChoose }: { name: string; onChoose(src: string): void }) {
  const [search, setSearch] = useState('');
  const [images, setImages] = useState<Media[]>([]);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function find(offset = 0) {
    setBusy(true);
    setStatus('');
    try {
      const result = await builderRequest<{ images: Media[]; nextOffset: number | null }>('media', { query: search, offset });
      setImages(current => offset ? [...current, ...result.images] : result.images);
      setNextOffset(result.nextOffset);
      if (!result.images.length) setStatus('No encontramos imágenes.');
    } catch (error) { setStatus((error as Error).message); }
    finally { setBusy(false); }
  }

  async function upload(file: File) {
    setBusy(true);
    setStatus('');
    try { onChoose((await builderRequest<{ src: string }>('upload', {}, { file })).src); }
    catch (error) { setStatus((error as Error).message); }
    finally { setBusy(false); }
  }

  return <div className="native-builder-media">
    <TextInput path={name + '-search'} label="Buscar en la biblioteca" value={search} onChange={(event: ChangeEvent<HTMLInputElement>) => setSearch(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (!busy) void find(); } }} />
    <Button type="button" buttonStyle="secondary" size="small" disabled={busy} onClick={() => void find()}>Buscar</Button>
    <label htmlFor={name + '-upload'}>Subir imagen</label>
    <input id={name + '-upload'} type="file" accept="image/avif,image/gif,image/jpeg,image/png,image/webp" disabled={busy}
      onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
    {status && <p role="status">{status}</p>}
    <div className="native-builder-thumbnails">
      {images.map(image => <Button key={image.src} type="button" size="small" buttonStyle="secondary" margin={false}
        disabled={busy} onClick={() => onChoose(image.src)}><img src={image.src} alt="" loading="lazy" />{image.name}</Button>)}
    </div>
    {nextOffset !== null && <Button type="button" size="small" disabled={busy} onClick={() => void find(nextOffset)}>Más imágenes</Button>}
  </div>;
}
