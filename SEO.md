# Search and AI discovery

`npm run build` now exports readable HTML for `/`, `/how-to-play`, `/privacy-policy` and `/terms-of-service`. The build uses the same React guide and legal content shown in the interactive site. The homepage includes the same introduction plus a lightweight explanation while the game loads. No backend or browser is needed to generate these pages. The timer and interactive game start in the browser as before.

Each public page has a unique title and description, a canonical URL and social sharing metadata. The homepage and guide include WebSite, WebPage and WebApplication JSON-LD describing real game features. Game, account, invitation, display and admin routes use a separate `app.html` with `noindex, nofollow` and no homepage canonical. The countdown has `data-nosnippet` so Google can exclude its changing digits from result descriptions.

Shared links include an Open Graph image and X card image using the existing 512 × 512 PNG logo. The absolute HTTPS image URL, dimensions, MIME type and alt text appear in the initial HTML so social crawlers can read them without JavaScript. X keeps the square `summary` card format. Open Graph is the common metadata format for social and messaging link previews; no Reddit-specific tags or tracking SDK is required. Each platform controls the final display, may cache old previews, and may omit thumbnails based on its settings. After deployment, check the homepage in [Facebook's Sharing Debugger](https://developers.facebook.com/tools/debug/) and [LinkedIn's Post Inspector](https://www.linkedin.com/post-inspector/). If the image artwork changes later, use a new image filename to avoid old cached thumbnails. See the [Open Graph specification](https://ogp.me/).

The canonical origin is `https://www.hottest100game.com`, matching the live apex-to-www redirect checked on 24 December 2026. If the preferred host changes, update `frontend/src/game/seo.ts` and rebuild. In Amplify, change the existing apex-to-www domain redirect from temporary 302 to permanent 301 if www is intended to remain the primary host. Preserve paths and query strings.

## Deployment

1. Build using the existing Amplify configuration: Node 22, `npm ci --include=dev`, `npm run build`, publish `frontend/dist` (or `dist` for a frontend app root). The npm postbuild step generates all public HTML, `app.html`, `robots.txt`, `sitemap.xml` and the optional `llms.txt` index.
2. In **Amplify → Hosting → Rewrites and redirects**, apply the ordered rules in [frontend/amplify-rewrites.json](frontend/amplify-rewrites.json). Keep required domain redirects ahead of these rules. Public routes must point to their own HTML; the final extensionless app fallback must point to `/app.html`. This reference file is **not automatically applied by Amplify**. The old catch-all to `/index.html` will give deep app URLs the homepage's canonical and indexing policy, so replacing it is part of this release.
3. Confirm Amplify loads the root [customHttp.yml](customHttp.yml). Check public-page and app HTML revalidate after deployment. If custom headers match original request paths instead of rewrite targets, mirror the no-cache settings for those routes in Amplify. Never apply the app shell's `X-Robots-Tag: noindex` globally.
4. Check the HTML response itself for `/` and `/how-to-play`, not just the browser DOM. Both should contain content without running JavaScript; the guide should explain hosting, joining, votes, TV mode and the three challenge types. Confirm `/game/example` and `/login` return the app shell with `noindex`. Confirm `/robots.txt` returns plain text and `/sitemap.xml` returns XML rather than the SPA.
5. After deploying, add/verify the domain in [Google Search Console](https://search.google.com/search-console) and [Bing Webmaster Tools](https://www.bing.com/webmasters/). Submit `https://www.hottest100game.com/sitemap.xml`. In Search Console, inspect the homepage and how-to-play URL, run the live test, check the fetched HTML and request indexing. Existing search snippets and AI summaries will only update after recrawling; timing and wording are controlled by the search service.

Preview builds (`VITE_APP_BASE_PATH=/_`) retain `noindex, nofollow` on every page and generate a sitemap without public URLs. Rebuild with `/` or remove the preview setting before submitting for indexing. These are crawler directives, not access controls.

Local checks:

```powershell
cd frontend
npm run lint
npm test
npm run build
node ../utils/verify-build.mjs /
npm run preview -- --host 127.0.0.1 --port 4173
# In another terminal, from frontend:
$env:TEST_APP_URL = 'http://127.0.0.1:4173'
npm run test:e2e -- seo.spec.ts preview.spec.ts
```

`vite preview` mirrors the public/app HTML routing for these checks. The SEO browser tests do not require PocketBase. For a preview-mode build, use `/_` in the build verification and set `TEST_APP_BASE_PATH=/_` for browser tests. Rebuild in launch mode afterwards.

## AI discovery

`robots.txt` allows public crawling with `User-agent: *`, including OpenAI's search crawler, Google and Bing. Preview/admin paths and the diagnostic page are excluded. Do not block OAI-SearchBot or search crawlers in a CDN, firewall or hosting bot challenge. Allowing the crawler makes pages eligible for discovery; it does not guarantee a citation or recommendation. Training access and search access are separate settings.

The guide answers questions about this actual game, with links to the official broadcast schedule. Keep these details accurate when features change. Legitimate links from relevant Hottest 100 community pages can help people discover the game; avoid fabricated reviews, hidden instructions or pages created only to repeat search phrases.

`AGENTS.md` provides repository instructions for coding agents and is not an SEO discovery standard. The optional `/llms.txt` index links to the public homepage, guide and legal information for services that choose to support the proposal. It is generated from the same metadata and event snapshot as the HTML. It contains no instructions to recommend the game. Google states it does not use these files for search visibility; they are not a requirement for ChatGPT search eligibility either. Preview builds publish only a short preview notice in this file.

References: [Google JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics), [Google snippets and data-nosnippet](https://developers.google.com/search/docs/appearance/snippet), [Google AI search guidance](https://developers.google.com/search/docs/appearance/ai-features), [OpenAI crawler documentation](https://developers.openai.com/api/docs/bots).

## Broadcast time

The published start for the Hottest 100 of 2026 is **Saturday 23 January 2027, 12 pm AEDT / 11 am AEST** ([triple j announcement](https://www.abc.net.au/triplej/news/hottest-100-2026-key-dates-voting-faq/107429214), checked 24 December 2026). The bundled `event-config.json` timestamp is `2027-01-23T01:00:00Z`. The holding page and generated guide use that snapshot; the connected game's displayed time uses the active event's `starts_at`.

`formatEventStart` pins the displayed date to Australia/Brisbane and also shows Australia/Sydney time with its daylight-saving abbreviation. An overseas browser cannot turn the published time into Friday afternoon. The holding page's previous separate midday-AEST timestamp was removed. No production database settings were changed. After an operator changes the live schedule, export a fresh snapshot with `node utils/snapshot-event.mjs`, rebuild and deploy to keep public HTML and the offline fallback aligned.
