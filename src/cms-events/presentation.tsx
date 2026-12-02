import React from 'react';
import { marked, type Token } from 'marked';
import { Accordion } from '@pueblo-magico/react-ui';
import { Backpack, BedDouble, CalendarDays, Check, ChevronDown, Clock3, Flame, Heart, HelpCircle, Info, Leaf, MapPin, MessageCircle, Mountain, Users, Utensils } from 'lucide-react';
import { Header } from '../../components/Header';
import { Footer } from '../../components/Footer';
import { PageSectionNav } from '../../components/PageSectionNav';
import { HorizontalCardRail } from '../../components/HorizontalCardRail';
import { useLanguage } from '../../contexts/LanguageContext';
import { eventDateLabel, type EventContent } from '../../cms/content';
import { eventLayoutContract, pricingAccents, pricingBackgrounds, teamCardBackgrounds, type faqIcons } from '../../cms/event-layout-schema';
import { safeEventLink, type Action, type EventSection, type EventHero, type Photo, type PriceItem, type PricingSection } from '../../cms/event-layout';
import type { ReservasEventOffer } from '../../cms/reservas-event-pricing';

const icons = { mountain: Mountain, calendar: CalendarDays, pin: MapPin, bed: BedDouble, food: Utensils,
  fire: Flame, users: Users, leaf: Leaf, heart: Heart, check: Check };
const questionIcons: Record<keyof typeof faqIcons, typeof Mountain> = {
  backpack: Backpack, help: HelpCircle, messages: MessageCircle, clock: Clock3, info: Info,
  mountain: Mountain, calendar: CalendarDays, pin: MapPin, bed: BedDouble, food: Utensils,
  flame: Flame, users: Users, leaf: Leaf, heart: Heart, check: Check,
};

function markdown(tokens: Token[]): React.ReactNode {
  return tokens.map((t, i) => {
    const token = t as { type: string; tokens?: Token[]; text?: string; href?: string; ordered?: boolean; items?: { tokens: Token[] }[] };
    const children = () => token.tokens ? markdown(token.tokens) : (token.text || '');
    if (t.type === 'paragraph') return <p key={i}>{children()}</p>;
    if (t.type === 'strong') return <strong key={i}>{children()}</strong>;
    if (t.type === 'em') return <em key={i}>{children()}</em>;
    if (t.type === 'del') return <del key={i}>{children()}</del>;
    if (t.type === 'br') return <br key={i} />;
    if (t.type === 'codespan') return <code key={i}>{token.text}</code>;
    if (t.type === 'blockquote') return <blockquote key={i}>{children()}</blockquote>;
    if (t.type === 'heading') return <p key={i}><strong>{children()}</strong></p>;
    if (t.type === 'list') {
      const items = token.items?.map((item, index) => <li key={index}>{markdown(item.tokens)}</li>);
      return token.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>;
    }
    if (t.type === 'link') {
      const href = safeEventLink(token.href ?? '');
      return href ? <a key={i} href={href} rel="noreferrer">{children()}</a> : <React.Fragment key={i}>{children()}</React.Fragment>;
    }
    if (t.type === 'text' || t.type === 'escape' || t.type === 'image') return <React.Fragment key={i}>{children()}</React.Fragment>;
    // Arbitrary HTML is not part of the editorial format. React never inserts it.
    return null;
  });
}
export function RichText({ value }: { value?: string }) {
  if (!value) return null;
  return <div className="event-rich">{markdown(marked.lexer(value))}</div>;
}
function PhotoView({ image, variant }: { image?: Photo | null; variant?: string }) {
  if (!image?.src) return null;
  return <figure className={'event-photo ' + (variant ?? '')}>
    <img src={image.src} alt={image.alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
    {image.caption && <figcaption>{image.caption}</figcaption>}
  </figure>;
}
function Buttons({ actions }: { actions: Action[] }) {
  const valid = actions.filter(action => action.label && action.href && safeEventLink(action.href));
  if (!valid.length) return null;
  return <div className="event-actions">{valid.map((action, i) =>
    <a key={i} className={'event-action ' + (i ? 'event-action-secondary' : '')} href={action.href} rel="noreferrer">{action.label}</a>
  )}</div>;
}
function SectionIntro({ section }: { section: EventSection }) {
  return <div className="event-section-intro">
    {section.title && <h2>{section.title}</h2>}
    {section.subtitle && <p className="event-subtitle">{section.subtitle}</p>}
    <RichText value={section.body} />
  </div>;
}
function Composition({ section }: { section: Extract<EventSection, { type: 'composition' }> }) {
  return <div className={'cms-composition cms-composition-' + section.layout}>
    {section.blocks.map((part, i) => {
      switch (part.type) {
        case 'heading': return <h3 key={i}>{part.title}</h3>;
        case 'text': return <RichText key={i} value={part.text} />;
        case 'image': return <PhotoView key={i} image={part.image} />;
        case 'button': return <Buttons key={i} actions={[part.action]} />;
        case 'card': {
          const Icon = part.icon && part.icon !== 'none' && Object.hasOwn(cardIconComponents, part.icon) ? cardIconComponents[part.icon] : null;
          return <article className="event-card" key={i}>
            <PhotoView image={part.image} />{Icon && <Icon size={20} aria-hidden="true" />}<h3>{part.title}</h3>
            <RichText value={part.text} /><Buttons actions={part.actions} />
          </article>;
        }
      }
    })}
  </div>;
}
function ListBlock({ section }: { section: Extract<EventSection, { type: 'list' }> }) {
  const Container = section.layout === 'numbered' ? 'ol' : 'ul';
  return <Container className={'event-list event-grid event-list-' + section.layout}>{section.items.map((item, i) => {
    const Icon = icons[item.icon as keyof typeof icons];
    return <li className="event-card" key={i}>
      {section.layout === 'numbered' && <span className="event-icon" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>}
      {section.layout === 'icons' && Icon && <span className="event-icon"><Icon size={22} aria-hidden="true" /></span>}
      <PhotoView image={item.image} variant={section.layout === 'logos' ? 'event-logo' : undefined} />
      <h3>{item.title}</h3><RichText value={item.text} />
    </li>;
  })}</Container>;
}
function priceStyle(item: Pick<PriceItem, 'highlighted' | 'colors'>): React.CSSProperties {
  const defaults = eventLayoutContract.pricing.defaultColors[item.highlighted ? 'highlighted' : 'standard'];
  const colors = item.colors;
  const surface = pricingBackgrounds[colors?.background ?? defaults.background];
  const accent = pricingAccents[colors?.accent ?? defaults.accent];
  const button = pricingAccents[colors?.button ?? defaults.button];
  return {
    '--event-price-background': surface.color,
    '--event-price-accent': accent.color,
    '--event-price-accent-ink': accent.ink,
    '--event-price-on-accent': accent.foreground,
    '--event-price-button': button.color,
    '--event-price-on-button': button.foreground,
  } as React.CSSProperties;
}

function PriceValue({ value }: { value: string }) {
  return <p className="event-price-value" style={{ '--event-price-length': value.length } as React.CSSProperties}>{value}</p>;
}

function Pricing({ section }: { section: Exclude<PricingSection, { source: 'reservas' }> }) {
  return <div className="event-grid event-price-grid">{section.items.map((item, i) => {
    const features = item.features?.filter(Boolean) ?? [];
    const styled = Boolean(item.colors || item.badge || features.length);
    const badge = item.badge || (item.highlighted ? 'Opción destacada' : '');
    const classes = ['event-card', 'event-price', item.highlighted && 'event-highlight',
      styled && 'event-price--styled', styled && badge && 'event-price--badged'].filter(Boolean).join(' ');
    return <article key={i} className={classes} style={styled ? priceStyle(item) : undefined}>
      {badge && <span className="event-tag event-price-badge">{badge}</span>}
      <h3>{item.title}</h3>
      <PriceValue value={item.amountMinor === null ? 'Consultar'
        : new Intl.NumberFormat('es-AR', { style: 'currency', currency: item.currency, currencyDisplay: 'code',
          minimumFractionDigits: styled ? 0 : undefined, maximumFractionDigits: 2 }).format(item.amountMinor / 100)} />
      {item.unit && <p className="event-subtitle">{item.unit}</p>}
      <RichText value={item.text} />
      {features.length ? <ul className="event-price-features">{features.map((feature, index) =>
        <li key={index}>{feature}</li>)}</ul> : null}
      {item.action && <Buttons actions={[item.action]} />}
    </article>;
  })}</div>;
}
type ReservasPlan = NonNullable<ReservasEventOffer['opciones_precio'][number]['planes_pago_por_cupo']>[number];

function PlanAmounts({ plan, money }: { plan: ReservasPlan; money: (minor: number) => string }) {
  return <>
    Total {money(plan.total_centavos)}
    {plan.montos_centavos.length > 1 ? (
      <span>Primer pago {money(plan.montos_centavos[0])} · Saldo {money(plan.saldo_despues_del_pago_centavos)}</span>
    ) : null}
    {plan.montos_centavos.length > 2 ? (
      <span>Pagos restantes: {plan.montos_centavos.slice(1).map(money).join(' + ')}</span>
    ) : null}
  </>;
}

function PlanSummary({ entries, money }: {
  entries: { plan: ReservasPlan; ticketPrice: number }[]; money: (minor: number) => string;
}) {
  const plans = entries.map(({ plan }) => plan);
  const first = plans[0];
  const count = first.montos_centavos.length;
  const sameCount = plans.every(plan => plan.montos_centavos.length === count);
  const sameDeposit = plans.every(plan => plan.montos_centavos[0] === first.montos_centavos[0]);
  const surcharge = first.recargo_bps;
  const sameSurcharge = surcharge !== undefined && plans.every(plan => plan.recargo_bps === surcharge);
  if (!sameCount) return <p>Consultá las condiciones para tu entrada al reservar.</p>;
  if (count === 1) return <p>{entries.every(({ plan, ticketPrice }) => plan.total_centavos === ticketPrice)
    ? 'Pagá el precio publicado en un solo pago.' : 'Pagá en un solo pago. Consultá el total al reservar.'}</p>;
  return <p>
    {count === 2 ? (sameDeposit
      ? <>Reservá con <strong>{money(first.montos_centavos[0])} por persona</strong> y completá el saldo después.</>
      : 'Reservá con un primer pago según tu entrada y completá el saldo después.') : `Pagá en ${count} cuotas.`}
    {sameSurcharge && surcharge > 0 ? <> Recargo: <strong>{new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 2 }).format(surcharge / 10_000)}</strong> sobre el precio publicado.</> : null}
  </p>;
}

function ReservasPricing({ section, offer, preview }: {
  section: Extract<PricingSection, { source: 'reservas' }>; offer?: ReservasEventOffer | null; preview: boolean;
}) {
  if (!offer?.opciones_precio.length) return <p className="event-price-status">Inscripción no disponible.</p>;
  const currency = new Intl.NumberFormat('es-AR', { style: 'currency', currency: offer.moneda, currencyDisplay: 'code',
    minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const money = (minor: number) => currency.format(minor / 100);
  const recommended = offer.opciones_precio.find(option => option.sugerida)?.codigo;
  const summarized = section.paymentPlansLayout === 'summary';
  const below = section.showPaymentPlans && (section.paymentPlansLayout === 'below' || summarized);
  const groups = new Map<string, { plan: ReservasPlan; ticket: string; code: string; ticketPrice: number }[]>();
  if (below) {
    for (const option of offer.opciones_precio) {
      for (const plan of option.planes_pago_por_cupo ?? []) {
        const entry = { plan, ticket: option.nombre, code: option.codigo, ticketPrice: option.precio_centavos };
        const existing = groups.get(plan.codigo);
        if (existing) existing.push(entry);
        else groups.set(plan.codigo, [entry]);
      }
    }
  }
  return <><div className="event-grid event-price-grid">{offer.opciones_precio.map(option => {
    const highlighted = option.codigo === recommended;
    return <article key={option.codigo} className={'event-card event-price event-price--styled' +
      (highlighted ? ' event-highlight event-price--badged' : '')}
      style={priceStyle({ highlighted, colors: section.optionColors?.[option.codigo] })}>
      {highlighted && <span className="event-tag event-price-badge">{option.etiqueta_destacada || 'Recomendada'}</span>}
      <h3>{option.nombre}</h3>
      <PriceValue value={money(option.precio_centavos)} />
      <p className="event-subtitle">Por persona</p>
      {option.descripcion.map((block, i) => {
        if (block.tipo === 'parrafo') return <p key={i}>{block.texto}</p>;
        const List = block.tipo === 'lista_numerada' ? 'ol' : 'ul';
        return <List key={i} className="event-price-features">
          {block.items.map((item, index) => <li key={index}>{item}</li>)}
        </List>;
      })}
      {section.showPaymentPlans && !below && option.planes_pago_por_cupo?.length ? (
        <ul className="event-price-features event-payment-plans" aria-label="Planes de pago por persona">
          {option.planes_pago_por_cupo.map(plan => (
            <li key={plan.codigo}>
              <strong>{plan.nombre}</strong> · <PlanAmounts plan={plan} money={money} />
            </li>
          ))}
        </ul>
      ) : null}
      {option.cupos_disponibles > 0
        ? <div className="event-actions"><a className="event-action" href={option.checkout_url}
            target={preview ? '_blank' : undefined} rel="noopener noreferrer">Reservar mi lugar</a></div>
        : <p className="event-price-status">Agotado</p>}
    </article>;
  })}</div>
    {groups.size ? (
      <section className="event-card event-payment-summary" aria-label="Planes de pago">
        <h3>{summarized ? 'Formas de pago' : 'Planes de pago'}</h3>
        <p>Importes por persona.</p>
        <div className="event-grid">{Array.from(groups, ([code, entries]) => (
          <div key={code} className={summarized ? 'event-card' : undefined}>
            <h4>{entries[0].plan.nombre}</h4>
            {summarized ? <PlanSummary entries={entries} money={money} /> :
            <ul className="event-price-features event-payment-plans">{entries.map(({ plan, ticket, code }) => (
              <li key={code}><strong>{ticket}</strong> · <PlanAmounts plan={plan} money={money} /></li>
            ))}</ul>}
          </div>
        ))}</div>
      </section>
    ) : null}
  </>;
}
function Team({ section }: { section: Extract<EventSection, { type: 'team' }> }) {
  const layout = section.layout ? ' event-team--centered event-team--' + section.layout : '';
  return <div className={'event-grid' + layout}>{section.items.map((item, i) =>
    <article key={i} className="event-card event-member"
      style={item.background ? { backgroundColor: teamCardBackgrounds[item.background].color } : undefined}>
      <PhotoView image={item.image} variant="event-avatar" />
      <h3>{item.name}</h3>
      {item.role && <p className="event-subtitle">{item.role}</p>}
      <RichText value={item.text} />
      {item.link && safeEventLink(item.link) && <a className="event-profile" href={item.link} rel="noreferrer">Ver perfil</a>}
    </article>
  )}</div>;
}
function Testimonials({ section }: { section: Extract<EventSection, { type: 'testimonials' }> }) {
  return <HorizontalCardRail previousLabel="Testimonio anterior" nextLabel="Testimonio siguiente" desktopGridClassName="md:grid-cols-3">
    {section.items.map((item, i) => <figure className="event-card" key={i}>
      <PhotoView image={item.image} variant="event-avatar" />
      {/^[a-zA-Z0-9_-]{11}$/.test(item.videoId) && <a className="event-video" rel="noreferrer" target="_blank"
        href={'https://www.youtube.com/watch?v=' + item.videoId}>Ver video en YouTube</a>}
      {item.text && <blockquote><RichText value={item.text} /></blockquote>}
      <figcaption>{item.name}</figcaption>
    </figure>)}
  </HorizontalCardRail>;
}
function Faq({ section, staticFaq }: { section: Extract<EventSection, { type: 'faq' }>; staticFaq: boolean }) {
  const items = section.items.map((item, i) => {
    const Icon = item.icon && questionIcons[item.icon];
    return {
      id: section.id + '-pregunta-' + (i + 1),
      header: <span className="event-question">{Icon && <Icon size={20} aria-hidden="true" />}{item.question}</span>,
      content: <RichText value={item.answer} />,
    };
  });
  if (!staticFaq) return <Accordion className="event-faq" headingLevel={3} items={items} />;
  return <div className="pm-accordion event-faq event-faq--static">{items.map(item =>
    <details key={item.id} name={section.id} className="pm-accordion__item">
      <summary className="pm-accordion__trigger">
        <span className="pm-accordion__header">{item.header}</span>
        <span className="pm-accordion__state-icon" aria-hidden="true">
          <ChevronDown className="pm-accordion__chevron" />
        </span>
      </summary>
      <div className="pm-accordion__panel"><div className="pm-accordion__panel-content">{item.content}</div></div>
    </details>
  )}</div>;
}
function Gallery({ section }: { section: Extract<EventSection, { type: 'gallery' }> }) {
  const photos = section.items.map((image, i) => <PhotoView key={i} image={image} variant="event-gallery-photo" />);
  return section.layout === 'rail'
    ? <HorizontalCardRail previousLabel="Imagen anterior" nextLabel="Imagen siguiente" desktopGridClassName="md:grid-cols-3">{photos}</HorizontalCardRail>
    : <div className="event-grid">{photos}</div>;
}
function EventBlock({ section, staticFaq, reservasOffer, preview }: {
  section: EventSection; staticFaq: boolean; reservasOffer?: ReservasEventOffer | null; preview: boolean;
}) {
  const image = section.type === 'text' ? section.image : null;
  const split = section.type === 'text' && image?.src ? ' event-photo-' + section.imagePosition : '';
  return <section id={section.id || undefined} className={'event-section event-section-' + section.type}>
    {section.type === 'cta' && section.image?.src && <img className="event-backdrop" src={section.image.src} alt={section.image.alt}
      loading="lazy" referrerPolicy="no-referrer" />}
    <div className={'event-wrap' + split}>
      <SectionIntro section={section} />
      {section.type === 'text' && <PhotoView image={image} />}
      {section.type === 'list' && <ListBlock section={section} />}
      {section.type === 'pricing' && (section.source === 'reservas'
        ? <ReservasPricing section={section} offer={reservasOffer} preview={preview} /> : <Pricing section={section} />)}
      {section.type === 'team' && <Team section={section} />}
      {section.type === 'testimonials' && <Testimonials section={section} />}
      {section.type === 'faq' && <Faq section={section} staticFaq={staticFaq} />}
      {section.type === 'gallery' && <Gallery section={section} />}
      {section.type === 'cta' && <Buttons actions={section.actions} />}
      {section.type === 'composition' && <Composition section={section} />}
    </div>
  </section>;
}
export function displaySections(data: EventContent): EventSection[] {
  const used = new Set(data.sections.flatMap(s => 'type' in s && s.id ? [s.id] : []));
  return data.sections.map((s, i) => {
    if ('type' in s) return s;
    let id = 'seccion-' + (i + 1);
    while (used.has(id)) id += '-texto';
    used.add(id);
    return { id, type: 'text', title: s.title, subtitle: '', body: s.text, navLabel: '', showInNav: true,
      image: s.image ? { src: s.image, alt: s.alt, caption: '' } : null, imagePosition: 'right' };
  });
}
export function EventPage({ data, staticFaq = false, reservasOffer, preview = false }: {
  data: EventContent;
  staticFaq?: boolean;
  reservasOffer?: ReservasEventOffer | null;
  preview?: boolean;
}) {
  const sections = displaySections(data);
  const { language } = useLanguage();
  const nav = sections.filter(s => s.showInNav && s.id && (s.navLabel || s.title))
    .map(s => ({ id: s.id, label: s.navLabel || s.title }));
  const hero: EventHero = data.hero ?? { subtitle: '', description: '', tagsAbove: [], tagsBelow: [], actions:
    data.ctaLabel && data.ctaUrl ? [{ label: data.ctaLabel, href: data.ctaUrl }] : [] };
  const tags = (items: string[]) => items.length ? <ul className="event-tags">{items.filter(Boolean).map((tag, i) =>
    <li className="event-tag" key={i}>{tag}</li>)}</ul> : null;
  return <>
    <Header alwaysSolid autoSubNavigation={false} subNavigation={nav.length ? <PageSectionNav minimumSections={1} locale={language}
      navigation={{ ariaLabel: data.pageType === 'landing' ? 'Secciones de la página' : 'Secciones del evento', pageTitle: data.title, pageEyebrow: data.pageType === 'landing' ? 'Pueblo Mágico' : 'Experiencias', sections: nav }} /> : undefined} />
    <main className="event-page">
      <section className="event-hero">
        {data.image && <img className="event-backdrop" src={data.image} alt={data.alt} {...{ fetchpriority: 'high' }} referrerPolicy="no-referrer" />}
        <div className="event-hero-inner">
          {tags(hero.tagsAbove)}
          <h1>{data.title || 'Evento sin título'}</h1>
          {hero.subtitle && <p className="event-hero-subtitle">{hero.subtitle}</p>}
          <p className="event-hero-description">{hero.description || data.intro}</p>
          {tags(hero.tagsBelow)}
          <div className="event-facts">
            {data.start && <span><CalendarDays size={18} aria-hidden="true" />{eventDateLabel(data)}</span>}
            {data.location && <span><MapPin size={18} aria-hidden="true" />{data.location}</span>}
          </div>
          <Buttons actions={hero.actions} />
        </div>
      </section>
      {sections.map((section, index) => <EventBlock key={section.id || index} section={section} staticFaq={staticFaq}
        reservasOffer={reservasOffer} preview={preview} />)}
    </main>
    <Footer />
  </>;
}
import { cardIconComponents } from '../../cms/card-icons.ts';
