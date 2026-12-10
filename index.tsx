import React, { lazy, Suspense, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { StrictMode } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { injectContentsquareScript } from '@contentsquare/tag-sdk';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { UpdateBanner } from './components/UpdateBanner';
import './src/i18n';
import { LanguageProvider } from './contexts/LanguageContext';
import Main from './Main';
import '@pueblo-magico/react-ui/styles.css';
import './index.css';
import Familion from './src/Familion';
import Gondorbows from './src/Gondorbows';
import AulaVerde from './src/AulaVerde';
import AchalaViva from './src/AchalaViva';
import VueloDelCondor from './src/VueloDelCondor';
import CicloVitalFemenino from './src/CicloVitalFemenino';
import { ROUTES } from './src/routes.js';
import { RESERVAS_ADMIN_URL, RESERVAS_PUBLIC_URL } from './src/data/config';

const PropuestaCalmaYoga = lazy(() => import('./src/PropuestaCalmaYoga'));
const PropuestaJesusCordoba = lazy(() => import('./src/PropuestaJesusCordoba'));
const AulaVerdeTravel360 = lazy(() => import('./src/AulaVerdeTravel360'));
const AulaVerdeSalvadorMazza = lazy(() => import('./src/AulaVerdeSalvadorMazza'));
const OrganizamosTuExperiencia = lazy(() => import('./src/OrganizamosTuExperiencia'));
const OrganizaTuRetiro = lazy(() => import('./src/OrganizaTuRetiro'));
const PropuestaCasaCerradura = lazy(() => import('./src/PropuestaCasaCerradura'));
const PresupuestoRetiro = lazy(() => import('./src/PresupuestoRetiro'));
const IntiRaymi = lazy(() => import('./src/IntiRaymi'));
const PachamamaFest = lazy(() => import('./src/PachamamaFest'));
const KillaRaymi = lazy(() => import('./src/KillaRaymi'));
const AlmaDeLobo = lazy(() => import('./src/AlmaDeLobo'));
const SunsetRio = lazy(() => import('./src/SunsetRio'));
const FestivalOctubre = lazy(() => import('./src/FestivalOctubre'));
const Brote = lazy(() => import('./src/Brote'));
const Umbral = lazy(() => import('./src/Umbral'));
const Empresas = lazy(() => import('./src/Empresas'));
const CordobaFlyFishing = lazy(() => import('./src/CordobaFlyFishing'));
const Voluntariado = lazy(() => import('./src/Voluntariado'));
const Reforestacion = lazy(() => import('./src/Reforestacion'));
const Practicas = lazy(() => import('./src/Practicas'));
const Temazcal = lazy(() => import('./src/Temazcal'));
const Despertar = lazy(() => import('./src/Despertar'));
const DespertarDelColibri = lazy(() => import('./src/DespertarDelColibri'));
const PropuestaNicoGrupe = lazy(() => import('./src/PropuestaNicoGrupe'));
const ResetVitalApp = lazy(() => import('./ResetVital.jsx'));
const Estadia = lazy(() => import('./src/Estadia'));
const Coliving = lazy(() => import('./src/Coliving'));
const TerminosYCondiciones = lazy(() => import('./src/TerminosYCondiciones'));
const PoliticaPrivacidad = lazy(() => import('./src/PoliticaPrivacidad'));
const Cuenta = lazy(() => import('./src/Cuenta'));
const NotFound = lazy(() => import('./src/NotFound'));
const PanelSitio = lazy(() => import('./src/PanelReservas'));

const PRIVATE_PROPOSAL_PREFIXES = [
  '/presupuesto/',
  '/presupuestos/',
  '/aulas-verdes-360-travel',
  '/aulas-verdes-travel-360',
  '/aulas-verdes-729-salvador-mazza',
  '/propuesta/calma-magico',
  '/propuesta/nico-grupe',
];

if (!PRIVATE_PROPOSAL_PREFIXES.some(path => window.location.pathname.startsWith(path))) {
  injectContentsquareScript({ clientId: '91718b26f9ef8' });
}

const ScrollToTop: React.FC = () => {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      // Navigating to /#section (e.g. a menu/footer link clicked from another
      // page) — scroll to that section instead of forcing the top of the page.
      // Several sections use content-visibility:auto for perf; a manual
      // getBoundingClientRect + scrollTo measures their placeholder size, not
      // the real one. scrollIntoView is what makes browsers resolve those
      // sections correctly along the way.
      const id = hash.slice(1);
      const headerOffset = 80;
      const raf = requestAnimationFrame(() => {
        const el = document.getElementById(id);
        if (!el) return;
        el.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' });
        window.scrollBy({ top: -headerOffset, left: 0, behavior: 'instant' as ScrollBehavior });
      });
      return () => cancelAnimationFrame(raf);
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname, hash]);
  return null;
};

const ResetVitalInstallBanner: React.FC = () => {
  const { pathname } = useLocation();
  return pathname === '/reset-vital' ? <PWAInstallBanner /> : null;
};

const PageLoader = () => (
  <div id="loader-container" style={{ minHeight: '100vh', background: '#FDFBF7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    <div style={{ width: 48, height: 48, border: '3px solid #e5e7eb', borderTopColor: '#A8971C', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
    <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
  </div>
);

const ExternalRedirect: React.FC<{ to: string }> = ({ to }) => {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return <PageLoader />;
};

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <BrowserRouter>
          <ScrollToTop />
          <UpdateBanner />
          <ResetVitalInstallBanner />
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Main />} />
              <Route path="/reset-vital" element={<ResetVitalApp />} />
              <Route path="/familion" element={<Familion />} />
              <Route path="/gondorbows" element={<Gondorbows />} />
              <Route path="/escuelas" element={<AulaVerde />} />
              <Route path={ROUTES.PRESUPUESTO_360_TRAVEL} element={<AulaVerdeTravel360 />} />
              <Route path={ROUTES.PRESUPUESTO_SALVADOR_MAZZA} element={<AulaVerdeSalvadorMazza />} />
              <Route path="/presupuesto/aulas-verdes-360-travel" element={<Navigate to={ROUTES.PRESUPUESTO_360_TRAVEL} replace />} />
              <Route path="/presupuesto/aulas-verdes-729-salvador-mazza" element={<Navigate to={ROUTES.PRESUPUESTO_SALVADOR_MAZZA} replace />} />
              <Route path="/aulas-verdes-360-travel" element={<Navigate to={ROUTES.PRESUPUESTO_360_TRAVEL} replace />} />
              <Route path="/aulas-verdes-travel-360" element={<Navigate to={ROUTES.PRESUPUESTO_360_TRAVEL} replace />} />
              <Route path="/aulas-verdes-729-salvador-mazza" element={<Navigate to={ROUTES.PRESUPUESTO_SALVADOR_MAZZA} replace />} />
              <Route path="/achala-viva" element={<AchalaViva />} />
              <Route path="/el-vuelo-del-condor" element={<VueloDelCondor />} />
              <Route path="/ciclo-vital-femenino" element={<CicloVitalFemenino />} />
              <Route path={ROUTES.PRESUPUESTO_CALMA_YOGA} element={<PropuestaCalmaYoga />} />
              <Route path="/presupuesto/calma-magico" element={<Navigate to={ROUTES.PRESUPUESTO_CALMA_YOGA} replace />} />
              <Route path="/propuesta/calma-magico" element={<Navigate to={ROUTES.PRESUPUESTO_CALMA_YOGA} replace />} />
              <Route path="/organizamos-tu-experiencia" element={<OrganizamosTuExperiencia />} />
              <Route path={ROUTES.ORGANIZA_TU_RETIRO} element={<OrganizaTuRetiro />} />
              <Route path={ROUTES.PRESUPUESTO_JESUS_CORDOBA} element={<PropuestaJesusCordoba />} />
              <Route path="/presupuestos/la-casa-de-la-cerradura" element={<PropuestaCasaCerradura />} />
              <Route path={ROUTES.PRESUPUESTO_RETIRO} element={<PresupuestoRetiro />} />
              <Route path="/inti-raymi" element={<IntiRaymi />} />
              <Route path="/pachamama-fest" element={<PachamamaFest />} />
              <Route path="/killa-raymi" element={<KillaRaymi />} />
              <Route path="/alma-de-lobo" element={<AlmaDeLobo />} />
              <Route path="/sunset-y-rio" element={<SunsetRio />} />
              <Route path={ROUTES.RAIZ_SONORA} element={<FestivalOctubre />} />
              <Route path={ROUTES.BROTE} element={<Brote />} />
              <Route path={ROUTES.UMBRAL} element={<Umbral />} />
              <Route path="/festival-RAÍZ-SONORA" element={<Navigate to={ROUTES.RAIZ_SONORA} replace />} />
              <Route path="/festival-atardeser" element={<Navigate to={ROUTES.RAIZ_SONORA} replace />} />
              <Route path="/festival-31-octubre" element={<Navigate to={ROUTES.RAIZ_SONORA} replace />} />
              <Route path="/empresas" element={<Empresas />} />
              <Route path="/cordoba-fly-fishing" element={<CordobaFlyFishing />} />
              <Route path="/voluntariado" element={<Voluntariado />} />
              <Route path="/reforestacion" element={<Reforestacion />} />
              <Route path={ROUTES.PRACTICAS} element={<Practicas />} />
              <Route path={ROUTES.TEMAZCAL} element={<Temazcal />} />
              <Route path="/despertar" element={<Despertar />} />
              <Route path={ROUTES.DESPERTAR_COLIBRI} element={<DespertarDelColibri />} />
              {/* Campañas de invierno 2026 terminadas — redirigen a la estadía actual */}
              <Route path="/winter-camp" element={<Navigate to="/estadia" replace />} />
              <Route path="/winter-redirection" element={<Navigate to="/estadia" replace />} />
              <Route path={ROUTES.PRESUPUESTO_NICO_GRUPE} element={<PropuestaNicoGrupe />} />
              <Route path="/presupuesto/nico-grupe" element={<Navigate to={ROUTES.PRESUPUESTO_NICO_GRUPE} replace />} />
              <Route path="/propuesta/nico-grupe" element={<Navigate to={ROUTES.PRESUPUESTO_NICO_GRUPE} replace />} />
              <Route path="/estadia" element={<Estadia />} />
              <Route path="/reservar" element={<ExternalRedirect to={RESERVAS_PUBLIC_URL} />} />
              <Route path="/reservas" element={<ExternalRedirect to={RESERVAS_PUBLIC_URL} />} />
              <Route path="/coliving" element={<Coliving />} />
              <Route path="/terminos-y-condiciones" element={<TerminosYCondiciones />} />
              <Route path="/politica-de-privacidad" element={<PoliticaPrivacidad />} />
              <Route path={ROUTES.ACCOUNT} element={<Cuenta />} />
              <Route path="/admin/reservas" element={<ExternalRedirect to={RESERVAS_ADMIN_URL} />} />
              <Route path="/admin/sitio" element={<PanelSitio siteOnly />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </LanguageProvider>
    </ErrorBoundary>
  </StrictMode>
);
