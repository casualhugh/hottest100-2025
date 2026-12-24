import { readFileSync, readdirSync } from "node:fs";
import path from "path";
import react from "@vitejs/plugin-react";
import legacy from "@vitejs/plugin-legacy";
import { defineConfig, loadEnv } from "vite";
import { normalizeAppBase } from "./src/game/routing";
import { PUBLIC_PAGES, renderSeoHead } from "./src/game/seo";

export default defineConfig(({ mode }) => {
  const base = normalizeAppBase(loadEnv(mode, process.cwd(), 'VITE_').VITE_APP_BASE_PATH);
  const staticCatalogueYears = readdirSync(path.resolve(__dirname, 'public'))
    .map(name => /^catalogue-(\d{4})\.json$/.exec(name)?.[1])
    .filter((year): year is string => !!year)
    .map(Number);
  return {
    // Static assets stay at the origin root in both modes. Only app routes move.
    base: '/',
    // Preserve physical-position and other fallback declarations during CSS
    // production builds. Vite’s CSS minifier folds top/right/bottom/left
    // into inset even with cssTarget set, so keep CSS unminified.
    build: { cssTarget: 'chrome49', cssMinify: false },
    // Generated catalogue files are intentionally not committed. Let the client
    // skip a guaranteed 404 when a deployment relies on PocketBase instead.
    define: {
      __STATIC_CATALOGUE_YEARS__: JSON.stringify(staticCatalogueYears),
      __BUNDLED_EVENT_CONFIG__: readFileSync(path.resolve(__dirname, 'public/event-config.json'), 'utf8'),
    },
    plugins: [react(), legacy({
      // Several Samsung TV generations use Chromium builds older than Vite's
      // default production target. Modern browsers keep the smaller ESM build.
      targets: ['Chrome >= 49', 'Samsung >= 4'],
    }), {
      name: 'public-page-metadata',
      configurePreviewServer(server) {
        // Make local production previews use the same routing as the host.
        server.middlewares.use((request, _response, next) => {
          const path = new URL(request.url || '/', 'http://localhost').pathname;
          if (!path.includes('.')) {
            const clean = path.replace(/\/+$/, '') || '/';
            request.url = Object.prototype.hasOwnProperty.call(PUBLIC_PAGES, clean)
              ? clean === '/' ? '/index.html' : `${clean}/index.html`
              : '/app.html';
          }
          next();
        });
      },
      async transformIndexHtml(html, context) {
        const pathname = new URL(context.originalUrl || context.path, 'http://localhost').pathname;
        let output = html.replace(/<!--seo:start-->[\s\S]*?<!--seo:end-->/,
          `<!--seo:start-->\n    ${renderSeoHead(pathname, base)}\n    <!--seo:end-->`);
        if (context.server) {
          const { renderPublicPage } = await context.server.ssrLoadModule('/src/entry-public.tsx');
          output = output.replace('<div id="root"></div>', `<div id="root">${renderPublicPage(pathname, base)}</div>`);
        }
        return { html: output, tags: [{ tag: 'meta', attrs: { name: 'app-base', content: base }, injectTo: 'head' as const }] };
      },
    }],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
