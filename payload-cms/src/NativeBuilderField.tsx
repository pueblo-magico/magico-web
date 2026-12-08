import type { JSONFieldServerProps, UIFieldServerProps } from 'payload';
import { huellaPilotSlug } from '../../src/huella-sonora/layout.ts';
import { canUseBuilder } from './access.ts';
import HuellaLayoutField from './HuellaLayoutField';
import NativeBuilder from './NativeBuilder';

export default function NativeBuilderField({ id, req, collectionSlug }: UIFieldServerProps) {
  if (!canUseBuilder(req.user) || id == null || (collectionSlug !== 'experiences' && collectionSlug !== 'proposals')) return null;
  const page = `${collectionSlug === 'experiences' ? 'event' : 'proposal'}-${id}`;
  return <NativeBuilder key={page} page={page} />;
}

export function AdvancedEventLayoutField({ id, req, siblingData, clientField, path, readOnly }: JSONFieldServerProps) {
  if (id != null && siblingData?.slug === huellaPilotSlug && canUseBuilder(req.user)) return null;
  return <HuellaLayoutField field={clientField} path={path} readOnly={readOnly} />;
}
