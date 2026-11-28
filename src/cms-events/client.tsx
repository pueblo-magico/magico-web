import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import '../../index.css';
import '@pueblo-magico/react-ui/styles.css';
import './style.css';
import { LanguageProvider } from '../../contexts/LanguageContext';
import { EventPage } from './presentation';
import type { EventContent } from '../../cms/content';

const mount = document.getElementById('cms-event-root');
const source = document.getElementById('cms-event-data');
if (mount && source?.textContent) {
  const { event, preview } = JSON.parse(source.textContent) as { event: EventContent; preview: boolean };
  const frame = <LanguageProvider><EventPage data={event} /></LanguageProvider>;
  createRoot(mount).render(preview
    ? <MemoryRouter initialEntries={['/eventos/vista-previa']}>{frame}</MemoryRouter>
    : <BrowserRouter>{frame}</BrowserRouter>);
}
