import path from "path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { normalizeAppBase } from "./src/game/routing";

export default defineConfig(({ mode }) => {
  const base = normalizeAppBase(loadEnv(mode, process.cwd(), 'VITE_').VITE_APP_BASE_PATH);
  return {
    // Static assets stay at the origin root in both modes. Only app routes move.
    base: '/',
    plugins: [react(), {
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
