import { marked, type Token } from 'marked';
import { safeEventLink, type Photo } from './event-layout.ts';
import type { ProposalSection } from './proposal-layout.ts';

type Escape = (value: string) => string;
type SectionRendering = {
  esc: Escape;
  rich: (text: string) => string;
  line: (text: string, css?: string) => string;
  photo: (value: Photo | null) => string;
};

export function renderProposalText(value: string, esc: Escape) {
  const walk = (tokens: Token[]): string => tokens.map(item => {
    const t = item as { type: string; tokens?: Token[]; text?: string; href?: string; ordered?: boolean; items?: { tokens: Token[] }[] };
    const children = () => t.tokens ? walk(t.tokens) : esc(t.text ?? '');
    const tags: Record<string, string> = { paragraph: 'p', strong: 'strong', em: 'em', del: 'del', blockquote: 'blockquote', codespan: 'code' };
    if (Object.hasOwn(tags, t.type)) return '<' + tags[t.type] + '>' + children() + '</' + tags[t.type] + '>';
    if (t.type === 'link') {
      const href = safeEventLink(t.href ?? '');
      return href ? '<a href="' + esc(href) + '" rel="noreferrer">' + children() + '</a>' : children();
    }
    if (t.type === 'list') {
      const tag = t.ordered ? 'ol' : 'ul';
      return '<' + tag + '>' + (t.items ?? []).map(x => '<li>' + walk(x.tokens) + '</li>').join('') + '</' + tag + '>';
    }
    if (t.type === 'br') return '<br>';
    if (['text', 'escape', 'image', 'heading'].includes(t.type)) return children();
    return '';
  }).join('');
  return value ? '<div class="quote-rich">' + walk(marked.lexer(value)) + '</div>' : '';
}

export function renderProposalSection(s: ProposalSection, { esc, rich, line, photo }: SectionRendering) {
  let details = '';
  if (s.type === 'text') details = photo(s.image);
  if (s.type === 'gallery') details = '<div class="quote-grid quote-gallery-' + s.layout + '">' + s.items.map(x => photo(x)).join('') + '</div>';
  if (s.type === 'faq') details = s.items.map(x => '<details><summary>' + esc(x.question) + '</summary>' + rich(x.answer) + '</details>').join('');
  if (s.type === 'team') details = '<div class="quote-grid">' + s.items.map(x => {
    const link = safeEventLink(x.link);
    return '<article class="quote-card">' + photo(x.image) + '<h3>' + esc(x.name) + '</h3>' + line(x.role, 'facts') + rich(x.text) +
      (link ? '<a href="' + esc(link) + '" rel="noreferrer">Ver perfil</a>' : '') + '</article>';
  }).join('') + '</div>';
  if (s.type === 'composition') {
    const buttons = (actions: readonly { href: string; label: string }[]) => actions.map(({ href, label }) => {
      const url = safeEventLink(href);
      return url && label ? '<a class="button" href="' + esc(url) + '" rel="noreferrer">' + esc(label) + '</a>' : '';
    }).join(' ');
    details = '<div class="cms-composition cms-composition-' + s.layout + '">' + s.blocks.map(part => {
      switch (part.type) {
        case 'heading': return '<h3>' + esc(part.title) + '</h3>';
        case 'text': return rich(part.text);
        case 'image': return photo(part.image);
        case 'button': return '<div>' + buttons([part.action]) + '</div>';
        case 'card': return '<article class="quote-card">' + photo(part.image) +
          '<h3>' + esc(part.title) + '</h3>' + rich(part.text) + buttons(part.actions) + '</article>';
      }
    }).join('') + '</div>';
  }
  if (s.type === 'list') {
    const icons: Record<string, string> = { mountain: '⛰', calendar: '▦', pin: '⌖', bed: '◫', food: '♨', fire: '☀', users: '●', leaf: '❋', heart: '♥', check: '✓' };
    const tag = s.layout === 'numbered' ? 'ol' : 'ul';
    details = '<' + tag + ' class="' + (s.layout === 'numbered' ? 'quote-numbered' : 'quote-grid quote-list quote-list-' + s.layout) + '">' +
      s.items.map(x => '<li class="quote-card">' + (s.layout === 'icons' && Object.hasOwn(icons, x.icon) ? '<span aria-hidden="true">' + icons[x.icon] + '</span>' : '') + photo(x.image) + '<h3>' + esc(x.title) + '</h3>' + rich(x.text) + '</li>').join('') + '</' + tag + '>';
  }
  const intro = (s.type === 'text' && s.textAlign === 'center' ? '<div class="quote-text-centered">' : '<div>') +
    '<h2>' + esc(s.title) + '</h2>' + line(s.subtitle, 'facts') + rich(s.body) + '</div>';
  const layout = s.type === 'text' && s.image?.src ? ' quote-image-' + s.imagePosition : '';
  return '<section class="page-section' + layout + '"' + (s.id ? ' id="' + esc(s.id) + '"' : '') + '>' + intro + details + '</section>';
}
