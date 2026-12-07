import { createServer } from 'node:http';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from 'playwright';
import { layoutImage, layoutLink, normalizeLayout } from '../cms/page-layout.ts';

// Run against a local Website build of the reviewed reference routes.
const source = resolve(process.argv[2]);
const recipes = [
  { key: 'raiz-sonora', theme: 'festival', kind: 'event', title: 'Festival Raíz Sonora', path: '/festival-raiz-sonora' },
  { key: 'huella-sonora', theme: 'huella', kind: 'event', title: 'Huella Sonora', path: '/retiros/huella-sonora' },
  { key: 'retiro-estandar', theme: 'retreat', kind: 'proposal', title: 'Retiro Estándar · Jorgelina Asís', path: '/presupuestos/jorgelina-asis' },
];
const contentType = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const server = createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = resolve(source, '.' + (extname(path) ? path : `${path}.html`));
  try {
    if (!file.startsWith(source + sep)) throw new Error('Outside reference build');
    response.writeHead(200, { 'Content-Type': contentType[extname(file)] || 'application/octet-stream' }).end(await readFile(file));
  } catch { response.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const appearances = [];
const indices = new Map();
function styleIndex(style) {
  const key = JSON.stringify(style);
  if (!indices.has(key)) { indices.set(key, appearances.length); appearances.push(style); }
  return indices.get(key);
}
const tags = new Set('section div article aside header footer main nav p span h1 h2 h3 h4 h5 h6 ol ul li a img figure figcaption details summary strong em small br hr blockquote cite time sup sub dl dt dd'.split(' '));
const snapshot = [];
try {
  for (const recipe of recipes) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    await page.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    await page.goto(origin + recipe.path);
    await page.locator('#root main h1').waitFor();
    const captured = await page.locator('#root main').evaluate(main => {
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
        if (['script','style','noscript','iframe','canvas','input','select','textarea'].includes(tag)) return null;
        if (tag === 'button' && !node.textContent.trim() && !node.getAttribute('aria-controls')) return null;
        const data = {
          tag, classes: node.getAttribute('class') ?? '', style: node.getAttribute('style') ?? '', anchor: node.id,
          label: node.textContent.trim(), src: node.getAttribute('src'), alt: node.getAttribute('alt'), href: node.getAttribute('href'), open: node.hasAttribute('open'),
          children: Array.from(node.childNodes).map(take).filter(val => val !== null),
        };
        const panel = document.getElementById(node.getAttribute('aria-controls') ?? '');
        if (tag === 'button' && panel) {
          data.tag = 'faq-summary'; data.answer = panel.textContent.trim();
        }
        if (node.id.startsWith('festival-faq-')) return null;
        return data;
      }
      return { outer: main.parentElement.className, classes: main.className, sections: Array.from(main.children).map(take).filter(Boolean) };
    });
    let count = 0;
    const assets = new Set();
    const trimImage = value => {
      const src = value?.replace(/^\/cdn-cgi\/image\/[^/]+(?=\/)/, '').replace(`${origin}/`, '/');
      return typeof src === 'string' && layoutImage(src) ? src : '';
    };
    function convert(data, section = false) {
      const id = `ref-${++count}`;
      if (typeof data === 'string') return data.trim() || data === ' ' ? { id, type: 'fragment', props: { text: data } } : null;
      if (data.svg !== undefined) return data.svg ? { id, type: 'decoration', props: {}, appearance: styleIndex({ svg: data.svg }) } : null;
      let tag = tags.has(data.tag) ? data.tag : 'div';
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
  await writeFile('public/cms-layout-reference.v1.css', await readFile(resolve(source, 'assets', file)));
  const lines = (items, indent) => items.map(item => ' '.repeat(indent) + JSON.stringify(item)).join(',\n');
  const recipeRows = snapshot.map(({ layout, ...recipe }) => '    {\n      "recipe": ' + JSON.stringify(recipe) + ',\n      "layout": {\n'
    + '        "version": 1, "theme": ' + JSON.stringify(layout.theme) + ', "sections": [\n'
    + lines(layout.sections, 10) + '\n        ]\n      }\n    }');
  await writeFile('cms/layout-references.json', '{\n  "appearances": [\n' + lines(appearances, 4) + '\n  ],\n  "recipes": [\n' + recipeRows.join(',\n') + '\n  ]\n}\n');
  for (const recipe of snapshot) console.log(recipe.key, 'sections:', recipe.layout.sections.length, 'bytes:', JSON.stringify(recipe.layout).length, 'images:', recipe.assets.length);
} finally {
  await browser.close();
  server.close();
}
