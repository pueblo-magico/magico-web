import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { LanguageProvider } from '../../contexts/LanguageContext';
import { EventPage } from './presentation';
import type { EventContent } from '../../cms/content';
import type { ReservasEventOffer } from '../../cms/reservas-event-pricing';

export function renderEventPage(event: EventContent, pathname: string,
    reservasOffer?: ReservasEventOffer | null, preview = false) {
  return renderToString(<StaticRouter location={pathname}>
    <LanguageProvider><EventPage data={event} staticFaq reservasOffer={reservasOffer} preview={preview} /></LanguageProvider>
  </StaticRouter>);
}
