import React from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { LanguageProvider } from '../../contexts/LanguageContext';
import { EventPage } from './presentation';
import type { EventContent } from '../../cms/content';

export function renderEventPage(event: EventContent, pathname: string, sharedPreview: boolean) {
  return renderToString(<StaticRouter location={pathname}>
    <LanguageProvider><EventPage data={event} staticFaq sharedPreview={sharedPreview} /></LanguageProvider>
  </StaticRouter>);
}
