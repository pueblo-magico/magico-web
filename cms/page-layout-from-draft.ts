import type { Content } from './content.ts';
import type { Action, EventSection, PageComponent, Photo } from './event-layout.ts';
import { layoutImage, layoutLink, type LayoutNode, type PageLayout } from './page-layout.ts';

const node = (type: LayoutNode['type'], props: LayoutNode['props'] = {}, children: LayoutNode[] = []): LayoutNode =>
  ({ id: crypto.randomUUID(), type, props, ...(children.length ? { children } : {}) });
const photo = (value?: Partial<Photo> | null) => layoutImage((value?.src ?? '')
  .replace(/^https:\/\/(?:www\.)?experienciamagico\.com(?=\/)/i, '').replaceAll(' ', '%20'));
const image = (value?: Photo | null) => photo(value) ? [node('image', { src: photo(value), alt: value!.alt, caption: value!.caption })] : [];
const action = (value: Action | null) => value && layoutLink(value.href) ? [node('button', { label: value.label, href: value.href })] : [];
const text = (value: string) => value ? [node('richText', { text: value })] : [];
const markdownList = (values?: string[]) => (values ?? []).join('\n');
const money = (minor: number | null, currency: 'ARS' | 'USD') => minor === null ? '' : new Intl.NumberFormat('es-AR', {
  maximumFractionDigits: 2, minimumFractionDigits: 0, style: 'decimal', currency,
}).format(minor / 100);

function block(item: PageComponent): LayoutNode[] {
  switch (item.type) {
    case 'heading': return [node('heading', { level: '3', text: item.title })];
    case 'text': return text(item.text);
    case 'image': return image(item.image);
    case 'button': return action(item.action);
    case 'card': return [node('card', { title: item.title, description: item.text, src: photo(item.image), alt: item.image?.alt ?? '' }, item.actions.flatMap(action))];
  }
}

function section(value: EventSection) {
  const base = { title: value.title, anchor: value.id, navLabel: value.navLabel, showInNav: value.showInNav };
  const lead = [...text(value.subtitle), ...text(value.body)];
  const wrap = (...children: LayoutNode[]) => node('section', base, [...lead, ...children]);
  switch (value.type) {
    case 'text': return wrap(...image(value.image));
    case 'cta': return wrap(...image(value.image), ...value.actions.flatMap(action));
    case 'composition': return wrap(node('grid', { columns: value.layout === 'three-columns' ? '3' : value.layout === 'two-columns' ? '2' : '1' }, value.blocks.flatMap(block)));
    case 'list': return wrap(node(value.layout === 'numbered' ? 'list' : 'grid', value.layout === 'numbered' ? { ordered: true } : { columns: '3' },
      value.items.map(item => value.layout === 'numbered'
        ? node('listItem', { text: item.title, icon: item.icon }, [...text(item.text), ...image(item.image)])
        : node('card', { title: item.title, description: item.text, src: photo(item.image), alt: item.image?.alt ?? '' }))));
    case 'team': return wrap(node('grid', { columns: '3' }, value.items.map(item => node('profile', {
      name: item.name, role: item.role, description: item.text, src: photo(item.image), alt: item.image?.alt ?? '', href: layoutLink(item.link),
    }))));
    case 'testimonials': return wrap(node('grid', { columns: '3' }, value.items.map(item => node('testimonial', {
      author: item.name, quote: item.text, src: photo(item.image), alt: item.image?.alt ?? '',
      video: /^[\w-]{11}$/.test(item.videoId) ? 'https://www.youtube-nocookie.com/embed/' + item.videoId : '',
    }))));
    case 'faq': return wrap(node('faq', { title: '', single: true }, value.items.map(item => node('panel', { label: item.question }, text(item.answer)))));
    case 'gallery': return wrap(node('gallery', { layout: value.layout }, value.items.flatMap(image)));
    case 'pricing': return wrap(value.source === 'reservas'
      ? node('prices', { title: '', source: 'reservas', bookingUrl: layoutLink(value.bookingUrl),
        placement: value.paymentPlansLayout === 'summary' ? 'summary' : value.paymentPlansLayout === 'below' ? 'below' : 'individual',
        showPaymentPlans: !!value.showPaymentPlans })
      : node('prices', { title: '', source: 'manual', placement: 'individual' }, value.items.map(item => node('offer', {
        title: item.title, currency: item.currency, amount: money(item.amountMinor, item.currency), unit: item.unit,
        description: item.text, featured: item.highlighted, includes: markdownList(item.features),
      }, [...(item.badge ? [node('badge', { label: item.badge, tone: 'accent' })] : []), ...action(item.action)]))));
  }
}

export function pageLayoutFromDraft(draft: Content): PageLayout {
  const event = draft.kind === 'event' ? draft : null;
  const proposal = draft.kind === 'proposal' ? draft : null;
  const contact = event ? event.hero?.actions.flatMap(action) ?? action({ label: event.ctaLabel, href: event.ctaUrl })
    : action(proposal?.composer?.contact ?? null);
  const hero = node('hero', {
    title: proposal?.composer?.heroTitle || draft.title, description: event?.hero?.description || draft.intro,
    eyebrow: event?.hero?.subtitle || proposal?.composer?.heroNote || '', src: photo({ src: draft.image }), alt: draft.alt, layout: 'screen',
  }, [...(event?.hero?.tagsAbove ?? []).map(label => node('badge', { label })), ...contact,
    ...(event?.hero?.tagsBelow ?? []).map(label => node('badge', { label }))]);
  const sections = [node('section', {}, [hero])];
  if (proposal) {
    const facts = [['Cliente', proposal.client], ['Fecha prevista', proposal.dates], ['Grupo estimado', proposal.guests]].filter(([, value]) => value);
    if (facts.length) sections.push(node('section', {}, [node('facts', {}, facts.map(([label, value]) => node('fact', { label, value })))]));
    if (proposal.composer?.options.length) sections.push(node('section', { title: 'Inversión' }, [node('prices', { title: '', source: 'manual',
      placement: proposal.composer.servicesLayout === 'below_offers' ? 'below' : 'individual' }, proposal.composer.options.map(option => node('offer', {
      title: option.title, currency: proposal.currency, amount: money(option.pricing.amountMinor, proposal.currency),
      deposit: money(option.pricing.advanceMinor, proposal.currency), unit: option.pricing.mode === 'per_person' ? 'por persona' : '',
      includes: markdownList(option.scope.included), excludes: markdownList(option.scope.excluded),
      description: [option.duration, option.description].filter(Boolean).join('\n'), featured: option.recommended,
    }, option.itinerary.length ? [node('itinerary', { title: 'Itinerario' }, option.itinerary.map(day => node('day', { title: day.title, description: day.text })))] : [])))]));
    else if (proposal.lines.length) sections.push(node('section', { title: 'Presupuesto' }, [node('prices', { source: 'manual', placement: 'individual' }, proposal.lines.map(line => node('offer', {
      title: line.label, currency: proposal.currency, amount: money(line.amountMinor, proposal.currency), unit: '× ' + line.quantity,
    })))]));
    if (proposal.validThrough || proposal.terms) sections.push(node('section', {}, [node('validity', {
      title: 'Vigencia', text: [proposal.validThrough, proposal.terms].filter(Boolean).join('\n'),
    })]));
    if (proposal.includes) sections.push(node('section', { title: 'Incluye' }, text(proposal.includes)));
    sections.push(...(proposal.composer?.blocks.map(section) ?? []));
  }
  for (const item of draft.sections) sections.push('type' in item ? section(item) : node('section', { title: item.title }, [
    ...image({ src: item.image, alt: item.alt, caption: '' }), ...text(item.text),
  ]));
  return { version: 1, theme: 'magico', sections };
}
