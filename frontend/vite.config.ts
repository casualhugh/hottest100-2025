import path from "path";
import react from "@vitejs/plugin-react";
import legacy from "@vitejs/plugin-legacy";
import { defineConfig, loadEnv } from "vite";
import { normalizeAppBase } from "./src/game/routing";

export default defineConfig(({ mode }) => {
  const base = normalizeAppBase(loadEnv(mode, process.cwd(), 'VITE_').VITE_APP_BASE_PATH);
  return {
    // Static assets stay at the origin root in both modes. Only app routes move.
    base: '/',
    // Preserve physical-position and other fallback declarations during CSS
    // production builds. Vite’s CSS minifier folds top/right/bottom/left
    // into inset even with cssTarget set, so keep CSS unminified.
    build: { cssTarget: 'chrome49', cssMinify: false },
    plugins: [react(), legacy({
      // Several Samsung TV generations use Chromium builds older than Vite's
      // default production target. Modern browsers keep the smaller ESM build.
      targets: ['Chrome >= 49', 'Samsung >= 4'],
    }), {
      name: 'preview-indexing',
      transformIndexHtml() {
        return [
          { tag: 'meta', attrs: { name: 'app-base', content: base }, injectTo: 'head' as const },
          ...(base === '/_' ? [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' }, injectTo: 'head' as const }] : []),
        ];
      },
    }],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
  };
});
