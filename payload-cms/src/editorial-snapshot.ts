import { CmsError } from '../../cms/content.ts';
import { normalizeLayout } from '../../cms/page-layout.ts';
import { layoutAppearances } from '../../cms/page-layout-references.ts';
import { bookingFor, verifyBookingOnPublish } from '../../cms/reservas-editorial.ts';
import { huellaPilotSlug, isHuellaLayout, normalizeHuellaLayout } from '../../src/huella-sonora/layout.ts';
import { eventContent, proposalContent, rehearsalSlug } from './content.ts';

export async function validateEditorialSnapshot(kind: 'event' | 'proposal', candidate: Record<string, unknown>,
  published: Record<string, unknown> | null, publishing: boolean) {
  if (!rehearsalSlug(candidate.slug)) throw new CmsError(400, 'Revisá la ruta de esta página de prueba.');
  if (published && candidate.slug !== published.slug) throw new CmsError(409, 'Retirá la publicación antes de cambiar la ruta.');
  if (publishing && (typeof candidate.title !== 'string' || !candidate.title.trim() || candidate.title.length > 110)) {
    throw new CmsError(400, 'Revisá el título de la página antes de publicar.');
  }
  const layout = candidate.pageLayout == null ? null : normalizeLayout(candidate.pageLayout, layoutAppearances.length);
  const huella = kind === 'event' && candidate.slug === huellaPilotSlug;
  if (layout && candidate.slug === huellaPilotSlug) throw new CmsError(400, 'Huella Sonora usa su propio diseño en Payload.');
  if (publishing && layout && !layout.sections.some(section => section.children?.length || section.props.title)) {
    throw new CmsError(400, 'Agregá contenido al diseño antes de publicar.');
  }
  let native: ReturnType<typeof normalizeHuellaLayout> | undefined;
  if (kind === 'event') {
    if (huella) {
      native = normalizeHuellaLayout(candidate.layoutSections);
      if (publishing && !native.sections.find(section => section.id === 'hero')?.props.title?.trim()) {
        throw new CmsError(400, 'Escribí el título de la portada antes de publicar.');
      }
    } else if (isHuellaLayout(candidate.layoutSections)) throw new CmsError(400, 'Este diseño corresponde al borrador de prueba de Huella Sonora.');
    // Huella supplies its own calls to action. Calendar metadata applies to the standard event renderer.
    const content = eventContent(huella && candidate.showInAgenda !== true ? { ...candidate, category: 'landing' } : candidate,
      { publishing: publishing && (!layout || (candidate.category !== 'landing' && candidate.showInAgenda !== false)) });
    const env = { RESERVAS_PUBLIC_ORIGIN: process.env.RESERVAS_PUBLIC_ORIGIN };
    if (publishing) await verifyBookingOnPublish(content, env, published ? eventContent(published) : undefined);
    else bookingFor(content, env);
  } else proposalContent(candidate, publishing && !layout);
  return { layout, native };
}
