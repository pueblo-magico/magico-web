import React, { useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '../index.css';
import '@pueblo-magico/react-ui/styles.css';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import { PageSectionNav, type PageNavigationItem } from '../components/PageSectionNav';
import { LanguageProvider, useLanguage } from '../contexts/LanguageContext';

function PublicHeader({ title, sections }: { title: string; sections: PageNavigationItem[] }) {
  const container = useRef<HTMLDivElement>(null);
  const { language } = useLanguage();
  useEffect(() => {
    const row = container.current?.querySelector('header');
    if (!row) return;
    const measure = () => {
      const height = row.getBoundingClientRect().height + 'px';
      container.current?.style.setProperty('min-height', height);
      document.documentElement.style.scrollPaddingTop = height;
    };
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    measure();
    return () => observer.disconnect();
  }, []);
  return <div ref={container}><Header alwaysSolid autoSubNavigation={sections.length === 0}
    subNavigation={sections.length ? <PageSectionNav minimumSections={1} locale={language} navigation={{
      ariaLabel: language === 'es' ? 'Secciones de la página' : 'Page sections',
      pageTitle: title, pageEyebrow: 'Pueblo Mágico', sections,
    }} /> : undefined} /></div>;
}

const header = document.querySelector<HTMLElement>('[data-layout-public-header]');
if (header) {
  const sections = Array.from(header.querySelectorAll<HTMLAnchorElement>('[data-layout-section-link]'), link =>
    ({ id: link.getAttribute('href')!.slice(1), label: link.textContent ?? '' }));
  createRoot(header).render(<BrowserRouter><LanguageProvider>
    <PublicHeader title={header.dataset.layoutPublicHeader ?? ''} sections={sections} />
  </LanguageProvider></BrowserRouter>);
}
const footer = document.querySelector<HTMLElement>('[data-layout-public-footer]');
if (footer) createRoot(footer).render(<BrowserRouter><LanguageProvider><Footer /></LanguageProvider></BrowserRouter>);
