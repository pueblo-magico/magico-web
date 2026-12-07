import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '../../index.css';
import '@pueblo-magico/react-ui/styles.css';
import { LanguageProvider } from '../../contexts/LanguageContext';
import Umbral from '../Umbral';
import { normalizeHuellaLayout } from './layout';

const source = document.getElementById('huella-draft-data');
const mount = document.getElementById('huella-preview-root');
if (mount && source?.textContent) {
  const draft = normalizeHuellaLayout(JSON.parse(source.textContent));
  createRoot(mount).render(<BrowserRouter><LanguageProvider><Umbral draft={draft} /></LanguageProvider></BrowserRouter>);
}
