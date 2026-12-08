import { createServer } from 'node:http';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from 'playwright';
import postcss from 'postcss';
import { layoutImage, layoutLink, layoutVideo, normalizeLayout } from '../cms/page-layout.ts';

// Run against a local Website build of the reviewed reference routes.
const source = resolve(process.argv[2]);
const recipes = [
  { key: 'raiz-sonora', theme: 'festival', kind: 'event', title: 'Festival Raíz Sonora', path: '/festival-raiz-sonora' },
  { key: 'huella-sonora', theme: 'huella', kind: 'event', title: 'Huella Sonora', path: '/retiros/huella-sonora' },
  { key: 'despertar-del-colibri', theme: 'colibri', kind: 'event', title: 'El Despertar del Colibrí', path: '/el-despertar-del-colibri' },
  { key: 'brote', theme: 'brote', kind: 'event', title: 'Brote · Ronda de Mujeres', path: '/brote-ronda-de-mujeres' },
  { key: 'familion', theme: 'familion', kind: 'event', title: 'Familión', path: '/familion' },
  { key: 'despertar', theme: 'despertar', kind: 'event', title: 'Despertar', path: '/despertar' },
  { key: 'ciclo-vital-femenino', theme: 'ciclo-vital-femenino', kind: 'event', title: 'Ciclo Vital Femenino', path: '/ciclo-vital-femenino' },
  { key: 'achala-viva', theme: 'achala-viva', kind: 'event', title: 'Achala Viva', path: '/achala-viva' },
  { key: 'vuelo-del-condor', theme: 'vuelo-del-condor', kind: 'event', title: 'El Vuelo del Cóndor', path: '/el-vuelo-del-condor' },
  { key: 'gondorbows', theme: 'gondorbows', kind: 'event', title: 'Gondorbows', path: '/gondorbows' },
  { key: 'inti-raymi', theme: 'inti-raymi', kind: 'event', title: 'Inti Raymi · Festival de Solsticio de Invierno', path: '/inti-raymi' },
  { key: 'pachamama-fest', theme: 'pachamama-fest', kind: 'event', title: 'Pachamama Fest', path: '/pachamama-fest' },
  { key: 'killa-raymi', theme: 'killa-raymi', kind: 'event', title: 'Killa Raymi · Primavera en la Montaña', path: '/killa-raymi' },
  { key: 'alma-de-lobo', theme: 'alma-de-lobo', kind: 'event', title: 'Alma de Lobo', path: '/alma-de-lobo' },
  { key: 'sunset-y-rio', theme: 'sunset-y-rio', kind: 'event', title: 'Sunset y Río', path: '/sunset-y-rio' },
  { key: 'retiro-estandar', theme: 'retreat', kind: 'proposal', title: 'Retiro Estándar · Jorgelina Asís', path: '/presupuestos/jorgelina-asis' },
];
// Saved drafts store numeric appearance IDs. Keep the existing recipes and append new appearances.
const snapshotPath = 'cms/layout-references.json';
const stylePath = 'public/cms-layout-reference.v1.css';
const existing = JSON.parse(await readFile(snapshotPath, 'utf8'));
const additions = recipes.filter(recipe => !existing.recipes.some(item => item.recipe.key === recipe.key));
if (!additions.length) {
  console.log('All reference layouts already exist.');
  process.exit(0);
}

const contentType = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const server = createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = resolve(source, '.' + (extname(path) ? path : `${path}.html`));
  try {
    if (!file.startsWith(source + sep)) throw new Error('Outside reference build');
    const data = await readFile(file);
    response.writeHead(200, { 'Content-Type': contentType[extname(file)] || 'application/octet-stream' }).end(data);
  } catch {
    if (recipes.some(recipe => recipe.path === path)) {
      response.writeHead(200, { 'Content-Type': contentType['.html'] }).end(await readFile(resolve(source, 'index.html')));
    } else response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const appearances = existing.appearances;
const indices = new Map(appearances.map((appearance, index) => [JSON.stringify(appearance), index]));
function styleIndex(style) {
  const key = JSON.stringify(style);
  if (!indices.has(key)) { indices.set(key, appearances.length); appearances.push(style); }
  return indices.get(key);
}
const tags = new Set('section div article aside header footer main nav p span h1 h2 h3 h4 h5 h6 ol ul li a img figure figcaption details summary strong em small br hr blockquote cite time sup sub dl dt dd'.split(' '));
const snapshot = [];
try {
  for (const recipe of additions) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    await page.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    await page.goto(origin + recipe.path);
    const familion = recipe.key === 'familion';
    const heading = page.locator('#root h1').first();
    await heading.waitFor();
    const captured = await heading.evaluate((heading, familion) => {
      const semanticMain = heading.closest('main');
      const main = semanticMain ?? heading.closest('section')?.parentElement;
      if (!main) throw new Error('No se encontró el contenido principal.');

      function svg(node) {
        const tags = new Set(['svg','path','circle','ellipse','line','polyline','polygon','rect','g']);
        if (!tags.has(node.localName)) return '';
        const permitted = /^(?:class|width|height|viewBox|fill|fill-rule|clip-rule|d|stroke(?:-[a-z-]+)?|cx|cy|r|rx|ry|x[12]?|y[12]?|points|opacity|transform|aria-hidden)$/;
        const attrs = Array.from(node.attributes).filter(attr => permitted.test(attr.name) && !/url\(|[<>&"]/i.test(attr.value));
        return `<${node.localName}${attrs.map(attr => ` ${attr.name}="${attr.value}"`).join('')}>${Array.from(node.children).map(svg).join('')}</${node.localName}>`;
      }
      function take(node) {
        if (node.nodeType === Node.TEXT_NODE) return node.textContent;
        if (!(node instanceof Element)) return null;
        const tag = node.localName;
        if (tag === 'svg') return { svg: svg(node) };
        if (['script','style','noscript','canvas','input','select','textarea'].includes(tag)) return null;
        if (tag === 'iframe' && familion && node.closest('#heroSec')) {
          return { tag: 'img', src: '/uploads/portada%20familion.webp', alt: '', classes: 'absolute inset-0 h-full w-full object-cover', children: [], style: '', anchor: '' };
        }
        if (tag === 'button' && !node.textContent.trim() && !node.getAttribute('aria-controls')) return null;
        const data = {
          tag, classes: node.getAttribute('class') ?? '', style: node.getAttribute('style') ?? '', anchor: node.id,
          label: node.textContent.trim(), src: node.getAttribute('src'), alt: node.getAttribute('alt'), href: node.getAttribute('href'), open: node.hasAttribute('open'),
          title: node.getAttribute('title'), children: Array.from(node.childNodes).map(take).filter(val => val !== null),
        };
        const panel = document.getElementById(node.getAttribute('aria-controls') ?? '');
        if (tag === 'button' && panel) {
          data.tag = 'faq-summary'; data.answer = panel.textContent.trim();
        }
        if (node.id.startsWith('festival-faq-')) return null;
        return data;
      }
      const sections = Array.from(main.children).filter(child => semanticMain
        || child.matches('section') || child.contains(heading) || (child.matches('div') && child.querySelector('section')));
      return { outer: semanticMain ? main.parentElement.className : main.className, classes: semanticMain ? main.className : '',
        sections: sections.map(take).filter(Boolean) };
    }, familion);
    let count = 0;
    const assets = new Set();
    const trimImage = value => {
      const src = value?.replace(/^\/cdn-cgi\/image\/[^/]+(?=\/)/, '').replace(`${origin}/`, '/').replaceAll(' ', '%20');
      return typeof src === 'string' && layoutImage(src) ? src : '';
    };
    function convert(data, section = false) {
      const id = `ref-${++count}`;
      if (typeof data === 'string') return data.trim() || data === ' ' ? { id, type: 'fragment', props: { text: data } } : null;
      if (data.svg !== undefined) return data.svg ? { id, type: 'decoration', props: {}, appearance: styleIndex({ svg: data.svg }) } : null;
      if (data.tag === 'iframe') {
        const media = layoutVideo(data.src ?? '');
        return media && !media.file ? { id, type: 'video', props: { url: media.url, title: data.title ?? '' },
          appearance: styleIndex({ classes: data.classes }) } : null;
      }
      const tag = tags.has(data.tag) ? data.tag : 'div';
      if (data.tag === 'faq-summary') {
        return { id, type: 'panel', props: { label: data.label }, children: [{ id: `ref-${++count}`, type: 'richText', props: { text: data.answer } }] };
      }
      let type = section ? 'section' : 'reference';
      let props = {};
      if (section && /^[\p{L}\p{N}-]+$/u.test(data.anchor) && data.anchor) props.anchor = data.anchor;
      const layoutStyle = data.style.replace(/(?:opacity:\s*0(?:[.;]|$)|transform:\s*[^;]+;?)/g, '').trim();
      const safeStyle = !/[<>&\\]/.test(layoutStyle) && !/(?:expression\(|javascript:|data:|https?:)/i.test(layoutStyle) ? layoutStyle : '';
      for (const image of safeStyle.matchAll(/url\(["']?(\/[^"')]+)["']?\)/g)) assets.add(image[1]);
      const anchor = !section && /^[\p{L}\p{N}-]+$/u.test(data.anchor) ? data.anchor : '';
      if (tag === 'img') {
        const src = trimImage(data.src);
        if (!src) return null;
        assets.add(src);
        type = 'image'; props = { src, alt: data.alt ?? '' };
      } else if (tag === 'a') {
        const raw = data.href?.replace(`${origin}/`, '/') ?? '';
        type = 'button'; props = { label: '', href: layoutLink(raw) };
      } else if (/^h[1-6]$/.test(tag)) {
        type = 'heading'; props = { level: tag[1], text: '' };
      } else if (tag === 'p') {
        type = 'richText'; props = { text: '' };
      } else if (tag === 'ul' || tag === 'ol') {
        type = 'list'; props = { ordered: tag === 'ol' };
      } else if (tag === 'li') type = 'listItem';
      else if (!section && tag === 'div' && /(?:^|\s)grid(?:\s|$)/.test(data.classes)) type = 'grid';
      else if (!section && (tag === 'article' || /(?:^|\s)(?:shadow-sm|shadow-lg|pm-card)(?:\s|$)/.test(data.classes))) type = 'card';
      const children = ['img','br','hr'].includes(tag) ? [] : data.children.map(child => convert(child)).filter(Boolean);
      if (children.length === 1 && children[0].type === 'fragment' && ['button','heading','richText'].includes(type)) {
        props[type === 'button' ? 'label' : 'text'] = children.pop().props.text;
      }
      return { id, type, props, appearance: styleIndex({ tag, ...(data.classes && { classes: data.classes }), ...(safeStyle && { style: safeStyle }), ...(anchor && { anchor }), ...(data.open && { open: true }) }),
        ...(children.length && { children }) };
    }
    const layout = normalizeLayout({ version: 1, theme: recipe.theme, sections: captured.sections.map(node => convert(node, true)).filter(Boolean) }, appearances.length);
    snapshot.push({ ...recipe, shell: { outer: captured.outer, main: captured.classes }, layout, assets: [...assets].sort() });
    await page.close();
  }
  const file = await readdir(resolve(source, 'assets')).then(names => names.find(name => /^index-.*\.css$/.test(name)));
  if (!file) throw new Error('Missing Website reference stylesheet');
  const originalCss = await readFile(stylePath, 'utf8');
  const previousCss = postcss.parse(originalCss);
  const currentCss = postcss.parse(await readFile(resolve(source, 'assets', file), 'utf8'));
  const ruleKey = rule => {
    const levels = [rule.selector];
    for (let parent = rule.parent; parent?.type === 'atrule'; parent = parent.parent) levels.unshift(parent.name + ' ' + parent.params);
    return levels.join('\n');
  };
  const existingRules = new Set();
  previousCss.walkRules(rule => { existingRules.add(ruleKey(rule)); });
  currentCss.walkRules(rule => { if (existingRules.has(ruleKey(rule))) rule.remove(); });
  currentCss.walkAtRules(rule => { if (!rule.nodes?.length || rule.name === 'keyframes' || rule.name === 'font-face') rule.remove(); });
  const extraCss = currentCss.toString().trim();
  if (extraCss) await writeFile(stylePath, originalCss.trimEnd() + '\n' + extraCss + '\n');
  const lines = (items, indent) => items.map(item => ' '.repeat(indent) + JSON.stringify(item)).join(',\n');
  const recipeRows = [...existing.recipes, ...snapshot.map(({ layout, ...recipe }) => ({ recipe, layout }))].map(({ recipe, layout }) => '    {\n      "recipe": ' + JSON.stringify(recipe) + ',\n      "layout": {\n'
    + '        "version": 1, "theme": ' + JSON.stringify(layout.theme) + ', "sections": [\n'
    + lines(layout.sections, 10) + '\n        ]\n      }\n    }');
  await writeFile(snapshotPath, '{\n  "appearances": [\n' + lines(appearances, 4) + '\n  ],\n  "recipes": [\n' + recipeRows.join(',\n') + '\n  ]\n}\n');
  for (const recipe of snapshot) console.log(recipe.key, 'sections:', recipe.layout.sections.length, 'bytes:', JSON.stringify(recipe.layout).length, 'images:', recipe.assets.length);
} finally {
  await browser.close();
  server.close();
}
