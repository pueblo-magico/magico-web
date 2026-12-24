import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../src/PresupuestoRetiro.tsx', import.meta.url), 'utf8');
const routes = readFileSync(new URL('../src/routes.ts', import.meta.url), 'utf8');
const app = readFileSync(new URL('../index.tsx', import.meta.url), 'utf8');
const source = readFileSync(new URL('../src/OrganizaTuRetiro.tsx', import.meta.url), 'utf8');

test('the supplied personalized retreat proposals are present', () => {
  assert.match(page, /cande:[\s\S]*name: 'Cande'[\s\S]*Febrero 2027[\s\S]*15 a 20 personas/);
  assert.match(page, /'barbi-firmapaz':[\s\S]*name: 'Barbi Firmapaz'[\s\S]*Marzo 2027[\s\S]*15 a 30 personas/);
  assert.match(page, /'jorgelina-asis':[\s\S]*name: 'Jorgelina Asís'[\s\S]*Febrero 2027[\s\S]*15 a 30 personas/);
  assert.match(page, /2 noches \/ 3 días/);
  assert.match(page, /300000/);
});

test('Jorgelina proposal is valid through December 18 and includes full production', () => {
  assert.match(page, /validThrough: '2026-12-18T23:59:59-03:00'/);
  assert.match(page, /includesProduction: true/);
  assert.match(page, /Vos hacé lo que más te gusta/);
  assert.match(page, /pedinos un presupuesto separado/);
  assert.match(page, /Pedir presupuesto de producción/);

  for (const expected of [
    'Landing personalizada',
    'Estrategia y difusión',
    'Copy y piezas visuales',
    'Gestión de inscripciones',
    'Coordinación pre-evento',
    'Producción integral',
  ]) {
    assert.ok(page.includes(expected), `missing production service: ${expected}`);
  }
});

test('proposal validity starts tomorrow, lasts exactly 30 days and shows only the valid-through date', () => {
  assert.match(page, /PROPOSAL_VALID_FROM = '2026-11-07T00:00:00-03:00'/);
  assert.match(page, /PROPOSAL_VALID_UNTIL = '2026-12-07T00:00:00-03:00'/);
  assert.equal(
    new Date('2026-12-07T00:00:00-03:00').getTime() - new Date('2026-11-07T00:00:00-03:00').getTime(),
    30 * 24 * 60 * 60 * 1000,
  );
  assert.match(page, /Válida hasta el/);
  assert.match(page, /VALIDITY_LABEL/);
  assert.doesNotMatch(page, /remaining\.seconds/);
  assert.doesNotMatch(page, /const Countdown/);
  assert.match(page, /<Header autoSubNavigation=\{false\}/);
});

test('private proposal route is wired and the public retreat CTA requests a quote', () => {
  assert.match(routes, /PRESUPUESTO_RETIRO: '\/presupuestos\/:proposalId'/);
  assert.match(app, /ROUTES\.PRESUPUESTO_RETIRO/);
  assert.match(source, /Pedir un presupuesto/);
  assert.match(source, /Quiero pedir un presupuesto/);
});

test('proposal reflects the supplied all-inclusive scope', () => {
  assert.match(page, /\{proposal\.name\}, esta experiencia/);
  assert.match(page, /fue pensada para vos y tu grupo/);

  for (const expected of [
    '2 desayunos',
    '2 almuerzos',
    '2 cenas',
    'Brunch permanente',
    'Ropa blanca, toallas y biocosmética',
    'Seguro de responsabilidad civil y accidentes personales',
    'Ceremonia de Temazcal',
  ]) {
    assert.ok(page.includes(expected), `missing proposal content: ${expected}`);
  }
});


test('the new proposal is a separate draft with no confirmed client, date or price', () => {
  assert.match(page, /'nuevo-presupuesto':\s*\{[^}]*name: 'Nombre a confirmar'[^}]*month: 'Fecha a confirmar'[^}]*group: 'Grupo a confirmar'[^}]*draft: true[^}]*pricePerPerson: null[^}]*includesProduction: true/);
  assert.match(page, /if \(proposal\.draft\) return 'Borrador · Datos a confirmar'/);
  assert.match(page, /proposal\.pricePerPerson === undefined \? 300000 : proposal\.pricePerPerson/);
  assert.match(page, /price === null \? 'A confirmar'/);
  assert.match(readFileSync(new URL('../scripts/private-proposal.mjs', import.meta.url), 'utf8'), /\/presupuestos\/nuevo-presupuesto/);
});
