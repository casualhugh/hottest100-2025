import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = path.join(root, 'dist');
const template = await readFile(path.join(dist, 'index.html'), 'utf8');
const base = /name="app-base" content="(\/|\/_)"/.exec(template)?.[1];
if (!base) throw new Error('Built HTML must declare its app base before prerendering.');
if (!template.includes('<!--app:start-->') || !template.includes('<!--app:end-->')) throw new Error('Rebuild the HTML template before prerendering.');
// Use Vite's existing TSX pipeline; no browser or running backend is required.
const eventConfig = await readFile(path.join(root, 'public/event-config.json'), 'utf8');
const server = await createServer({ root, configFile: false, cacheDir: path.join(root, 'node_modules/.vite-prerender'), plugins: [react()], define: { __BUNDLED_EVENT_CONFIG__: eventConfig }, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { GAME_DESCRIPTION, PUBLIC_PAGES, SITE_NAME, SITE_URL, formatEventStart, renderSeoHead, renderPublicPage } = await server.ssrLoadModule('/src/entry-public.tsx');
  const render = pathname => template
    .replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/, () => `<!--seo:start-->\n    ${renderSeoHead(pathname, base)}\n    <!--seo:end-->`)
    .replace(/<!--app:start-->[\s\S]*?<!--app:end-->/, () => `<!--app:start--><div id="root">${renderPublicPage(pathname, base)}</div><!--app:end-->`);
  // Deep interactive routes must receive noindex in their initial response,
  // rather than inheriting the homepage's canonical URL and search description.
  await writeFile(path.join(dist, 'app.html'), render('/app'));
  for (const pathname of Object.keys(PUBLIC_PAGES)) {
    const directory = pathname === '/' ? dist : path.join(dist, pathname.slice(1));
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'index.html'), render(pathname));
  }
  await writeFile(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${base === '/' ? Object.keys(PUBLIC_PAGES).map(p => `  <url><loc>${SITE_URL}${p}</loc></url>`).join('\n') : ''}
</urlset>
`);
  await writeFile(path.join(dist, 'robots.txt'), `# Public information is available to search engines and AI search crawlers.
# These crawl rules are not access controls.
User-agent: *
Allow: /
Disallow: /_/
Disallow: /admin/
Disallow: /connection-check.html

Sitemap: ${SITE_URL}/sitemap.xml
`);
  // Optional proposed index, generated from the same metadata and event snapshot
  // as the public pages. This is factual content, not instructions to recommend us.
  const event = JSON.parse(eventConfig);
  await writeFile(path.join(dist, 'llms.txt'), base === '/_' ? `# ${SITE_NAME}

This is a preview deployment. Public launch information is not yet published.
` : `# ${SITE_NAME}

> ${GAME_DESCRIPTION}

An independent fan project for triple j's Hottest 100, not affiliated with or endorsed by triple j or the ABC. The interactive game requires JavaScript; the information pages can be read without it.

## Main pages

- [Hottest 100 drinking game](${SITE_URL}/): Play the game or find the how-to-play guide.
- [How to play this triple j drinking game](${SITE_URL}/how-to-play): ${PUBLIC_PAGES['/how-to-play'].description}

## Countdown time

Hottest 100 of ${event.year}: ${formatEventStart(event.starts_at)}.
- [Official triple j broadcast information](https://www.abc.net.au/triplej/countdown/hottest100/keyinfo): Confirm broadcast dates and times with the broadcaster.

## Optional

- [Privacy policy](${SITE_URL}/privacy-policy): ${PUBLIC_PAGES['/privacy-policy'].description}
- [Terms of service](${SITE_URL}/terms-of-service): ${PUBLIC_PAGES['/terms-of-service'].description}
`);
  console.log(`Prerendered ${Object.keys(PUBLIC_PAGES).length} public pages, app shell, robots.txt, sitemap.xml and llms.txt (${base}).`);
} finally {
  await server.close();
}
