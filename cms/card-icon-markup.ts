import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cardIconComponents, type CardIcon } from './card-icons.ts';

export function iconMarkup(icon?: CardIcon | 'none', size = 20) {
  if (!icon || icon === 'none' || !Object.hasOwn(cardIconComponents, icon)) return '';
  return renderToStaticMarkup(createElement(cardIconComponents[icon], { size, 'aria-hidden': true, focusable: false }));
}
