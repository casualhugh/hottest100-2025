# Preview first, launch later

The frontend can be built in one of two modes using `VITE_APP_BASE_PATH`.

| Build setting | Public `/` | App routes | Generated invitation |
| --- | --- | --- | --- |
| `/_` (optional preview) | Public holding page | `/_/`, `/_/game/winter`, `/_/votes/winter`, etc. | `https://hottest100game.com/_/join/winter` |
| `/` (default) | Normal game Home | `/game/winter`, `/votes/winter`, etc. | `https://hottest100game.com/join/winter` |

Development and production builds default to public launch at `/`. An explicit environment value takes precedence, including one in `.env.local` on your own computer. Remove an existing `/_` setting or change it to `/` when launching.

This is a soft launch, not access control. Anyone who knows the preview URL can use it. The holding page links only to the public `/how-to-play` explanation, which works without the backend and returns to the public countdown. It does not link into the preview app. Preview builds include a `noindex, nofollow` robots meta tag. The app's source/static assets remain publicly served. Use hosting-level password/access protection if the preview must genuinely be private; do not put a supposed secret password in frontend code or a `VITE_` variable.

## Deploy the preview

1. Keep the existing Amplify UI build configuration. Set `VITE_APP_BASE_PATH=/_` and the intended `VITE_API_URL` in Amplify's environment settings. No active `.env` file needs committing. With the base-path variable absent, production defaults to public launch at `/`.
2. Use Node 22, `npm ci --include=dev` and `npm run build` from `frontend/`. Output is `frontend/dist` relative to the repository root, or `dist` relative to the frontend app root. Optionally run unit tests/lint and `node ../utils/verify-build.mjs /_` from `frontend/` as additional build checks. The separately generated catalogue JSON is intentionally excluded from Git. Include it before building for static loading, or import the matching year's catalogue into the live PocketBase `songs` collection for the frontend's automatic fallback. Vote search/OCR matching require one of these sources. Saving votes also requires the backend songs import.
3. Apply the ordered public-page and app-shell rules in `frontend/amplify-rewrites.json` in the Amplify console. App routes use `app.html`; public information routes use their generated HTML. See [SEO.md](SEO.md).
4. Publish that build. The normal domain root should show only the holding page. Open `https://hottest100game.com/_/` yourself to use the preview.

Vite's static asset base stays `/` deliberately. JS/CSS, public event configuration, catalogue JSON and OCR assets remain at `/assets/`, `/event-config.json`, `/catalogue-2026.json` and `/ocr/`. Do not move `dist` into an `_` directory. The router handles the app namespace; no duplicate frontend or backend is required.

The holding page counts down to 23 January 2027 at 11 am AEST / midday AEDT (01:00 UTC), using `frontend/public/event-config.json` bundled into the frontend so it works without PocketBase or a configuration request. The date label explicitly uses Australian timezones, even for overseas browsers and crawlers. It does not mount the game, check user identity, contact PocketBase, start radio playback or show sign-in/game links. URLs outside the preview namespace also show this countdown during a preview build.

### Hosting rewrites

For an existing **Amplify Hosting** app that uses the console's Rewrites and redirects rules, `frontend/amplify-rewrites.json` is a reference rule to apply there. It is not automatically consumed by Vite. Its ordered rules serve the homepage and generated public pages first, then rewrite other extensionless app paths to `/app.html` with status 200, while leaving real file URLs alone. Replace the previous single catch-all rule; this file is not applied automatically. Keep any existing required domain redirects and check ordering. Do not rewrite `.json`, `.js`, `.wasm` or `.gz` requests to HTML.

The repository-root `customHttp.yml` is the Amplify Hosting cache policy: public HTML, the app shell and the standalone connection check are not stored, `event-config.json` is revalidated, and Vite's content-fingerprinted `/assets/` files are immutable. Amplify requires this file at the repository root for a monorepo. After redeployment, inspect the response headers for `/`, a deep app link, `/index.html`, `/event-config.json` and a generated `/assets/...` URL. In particular, confirm that an extensionless SPA rewrite receives the HTML no-cache policy; if the existing Amplify app matches custom headers against the original request path instead of the rewrite target, mirror the HTML rule in the Amplify console for the SPA route patterns.

For other hosting configurations, preserve this routing order: real public HTML first, then `/app.html` for interactive SPA routes. A single fallback to `/index.html` would incorrectly serve homepage metadata on game URLs. Use the configuration supported by the service hosting this project; do not add a competing fallback.

The existing `staticwebapp.config.json` files are Azure Static Web Apps configuration, not Amplify configuration.

References: [Amplify Hosting rewrites](https://docs.aws.amazon.com/amplify/hosting/userguide/redirects.html); [newer Amplify SPA fallback](https://docs.aws.amazon.com/amplify/latest/userguide/redirects.html).

### Invitations, TV pairing and OAuth

- React links and navigation automatically use the selected prefix.
- Copy invite link and the game QR both include `/_/` in preview mode.
- The TV pairing QR and displayed `/pair` address also include the preview prefix. The phone's internal return route still works after sign-in.
- PocketBase API URLs and provider callbacks remain on the backend; do not add the frontend prefix to `VITE_API_URL` or to PocketBase's own OAuth redirect route. Recheck provider origin/callback configuration on the real deployment.
- `/privacy-policy` and `/terms-of-service` are public in both preview and launch builds, with links from the holding page, game home and sign-in page. They render without mounting the backend-connected game. Use these exact root URLs in Google Auth Platform branding, after deploying the frontend containing the pages. Review the policy against any future changes to hosting, data collection or retention; the contact address is maintained in `frontend/src/game/LegalPages.tsx`.
- Preview and launch use the same backend unless you change `VITE_API_URL`. Hiding the frontend behind `/_/` does not isolate test data. Use a separate rehearsal backend when you need disposable data.

## Launch at the normal root

1. Change `VITE_APP_BASE_PATH` to `/` in Amplify's environment settings.
2. Rebuild and redeploy. Changing PocketBase event settings alone cannot change this build-time route setting.
3. Verify `/` shows the game Home, new invitations omit `/_/`, and static assets/OCR still load.

Old preview links continue to work: after launch, `/_/game/winter` redirects in the browser to `/game/winter`. Query strings and hashes are retained, including vote onboarding and TV-pairing return parameters. This requires the host to continue serving the SPA for both the old and new extensionless paths.

The holding page is removed at launch. The preview robots tag is also omitted from a root-mode build. Any independent hosting-level access restriction must be removed separately when ready.

## Try it locally

Stop an existing Vite server first. From `frontend` in PowerShell:

```powershell
$env:VITE_APP_BASE_PATH = '/_'
npm.cmd run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173/` for the holding page and `http://127.0.0.1:5173/_/` for the app. Backend settings do not need to change. For phones, use a shared reachable origin as described in USER_ACCEPTANCE_CHECKLIST.md.

To return to normal local routing, stop Vite, set `$env:VITE_APP_BASE_PATH = '/'` and start it again. If the value is in `.env.local`, update that file and restart instead. `.env.example` documents both modes.

## Preview/launch acceptance checks

- [ ] Preview `/` and `/game/winter` show only the holding page, with no game/sign-in controls.
- [ ] Preview `/_/` opens Home and `/_/play` opens standalone play.
- [ ] Deep linking and refresh work on `/_/game/...`, `/_/settings/...` and `/_/votes/...`.
- [ ] All menu/back links stay under `/_/` during preview.
- [ ] Copy/scan the invite from a second device; its URL includes `/_/` and reaches the correct join/vote flow.
- [ ] TV-first and phone-first pairing both use the correct preview URLs, including after social sign-in.
- [ ] Screenshot OCR loads its worker, WASM and language assets successfully while on a preview route.
- [ ] Preview HTML includes `noindex, nofollow`; root-launch HTML does not include that preview tag.
- [ ] After rebuilding for `/`, Home is public and newly generated links have no preview prefix.
- [ ] Old preview links redirect to the equivalent launched route with query strings intact.
- [ ] The real hosting configuration serves assets as their actual formats, not fallback HTML.

Pure path tests run with `npm.cmd test`. Browser cases are in `frontend/tests/preview.spec.ts`. With the preview Vite server running, use `$env:TEST_APP_BASE_PATH='/_'` followed by `npm.cmd run test:e2e -- preview.spec.ts`. Against a root-mode server, use `$env:TEST_APP_BASE_PATH='/'` to check old-link launch redirects. The full existing game/workflow browser suite uses root-mode URLs; run it against a root-mode server.
