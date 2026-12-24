# Hottest 100 Game

React/Vite frontend with a PocketBase backend. The annual rebuild adds guest joining, social host accounts, optional votes, separate display/host controls and browser-only screenshot recognition. See [IMPROVEMENT_PLAN.md](IMPROVEMENT_PLAN.md) for the agreed scope.

For public HTML, search metadata, AI crawler access and the required Amplify rewrite update, see [SEO.md](SEO.md).

## Local rehearsal

Use Node.js 22.18+ (tests use built-in TypeScript stripping) and **PocketBase 0.43.0**. Download the appropriate binary from [the pinned release](https://github.com/pocketbase/pocketbase/releases/tag/v0.43.0); on Windows place `pocketbase.exe` in `backend/`. Binaries and local databases are ignored by git.

From the repository root:

```powershell
cd frontend
npm ci
cd ..
./utils/start-local.ps1
```

The launcher enables `HOTTEST_LOCAL=1`, applies migrations to `backend/pb_local_data`, and serves only on `127.0.0.1:8090`. Use this fresh rehearsal database, never last year's database. On Linux/macOS, from `backend/`:

After pulling backend changes, stop and restart the local launcher to load hooks and apply new migrations. The guest-transfer recovery change adds a locked `guest_transfers` collection; it stores hashed retry proofs, never screenshot images or raw OCR output.

```sh
./pocketbase migrate up --dir=pb_local_data --migrationsDir=pb_migrations --hooksDir=pb_hooks
HOTTEST_LOCAL=1 ./pocketbase serve --http=127.0.0.1:8090 --dir=pb_local_data --migrationsDir=pb_migrations --hooksDir=pb_hooks --automigrate=false
```

In a second terminal, from the repository root:

```powershell
node utils/seed-local.mjs
cd frontend
npm run dev -- --host 127.0.0.1
```

Open http://127.0.0.1:5173. Sign in using **Use local rehearsal host** to create a party without provider credentials. Open `/simulator` for next/pause/reset and event phase controls. Open the game display in another tab. `/pair` creates a TV pairing code that the host approves from their controls; it grants read-only display access. A join code does not grant host access.

Optional accelerated playback, from the repository root:

```powershell
node utils/simulate.mjs 15
```

Stop with Ctrl+C; this plays up to 100 tracks, 15 seconds apart. Seeding and simulation require both a loopback HTTP URL and the backend's explicit local-mode marker. The production ABC poller skips local mode. Never enable `HOTTEST_LOCAL` on an externally accessible service: it exposes test host creation.

The frontend defaults to localhost in development. Set `VITE_API_URL` in `frontend/.env.local` to override it; see `frontend/.env.example`. Production defaults to `https://api.hottest100game.com`; set the intended API URL explicitly in Amplify. Never put administrator tokens or feed keys in `VITE_` variables.

## Checks

For the full manual phone/TV/laptop acceptance pass, use [USER_ACCEPTANCE_CHECKLIST.md](USER_ACCEPTANCE_CHECKLIST.md). It includes a short party rehearsal, recovery/edge cases and a results log.

From `frontend/`:

```powershell
npm test
npm run lint
npm run build
npm run test:api
npm run test:oauth
npm run test:suggestions
npm run test:e2e
```

API checks require the local backend and seeded catalogue. Browser checks require both local servers; Playwright uses installed Microsoft Edge. They cover guest joining, partial vote saves, phone rule sizing, read-only TV pairing and synthetic image OCR. API checks exercise permissions, pairing, vote limits, deduplication, feedback and guest transfer. Integration tests modify rehearsal data; use the simulator reset afterwards.

The passwordless-auth regression check (`npm run test:oauth`) starts an isolated temporary PocketBase database and a local mock provider, using `backend/pocketbase.exe` on Windows (`backend/pocketbase` elsewhere, or `PB_TEST_BINARY`). It covers OAuth signup/returning sign-in, email-code signup and account reuse, wrong/replayed codes, hosting and blocked direct/forged-context signup. Email is captured only by a temporary test hook; no messages are sent to real recipients. It needs no live provider credentials and does not use the rehearsal database. The users creation rule must remain `@request.context = "oauth2"`; the email-code request hook provisions missing users without opening raw signup. Provider credentials are preserved by migrations.

Dev and build commands prepare same-origin OCR workers, WASM and English assets from installed dependencies. Images are processed in a browser worker. Synthetic OCR checks do not establish recognition quality on real Triple j screenshots or mobile performance.

## Annual catalogue and rules

For AI-assisted authoring and review, see [Rule Studio](rule-studio/README.md). Start it with `node rule-studio/server.mjs` and open http://127.0.0.1:8787. Choose OpenRouter for hosted model trials or Ollama for local inference. The editor keeps its own local SQLite review history and exports approved-only CSVs without publishing.

Run commands from the repository root. `data/rules-2026.csv` is the optional file-based rule source for the initial catalogue import. Once imported, PocketBase holds the rules used by the game.

Catalogue sources, rules CSVs, import payloads and generated public catalogues are deliberately excluded from git. After a fresh clone, transfer the source JSON and rules CSV separately, then generate the catalogue before seeding or browser tests. The frontend uses `frontend/public/catalogue-YEAR.json` when included in the build; otherwise it loads that year's public songs from PocketBase. Import the catalogue into the live `songs` collection before players enter votes. Run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\utils\import-catalogue.ps1 -Apply` and enter your PocketBase superuser credentials when prompted. Omit `-Apply` for a preview without signing in. Credentials are not saved to disk.

```powershell
# Create a new CSV; refuses to overwrite an existing file.
node utils/catalogue.mjs export 2026-list.json 2026 data/rules-2026.csv
# Build vote metadata and the import payload.
node utils/catalogue.mjs build 2026-list.json 2026 data/rules-2026.csv
```

The supplied catalogue has 997 tracks, including 30 without Spotify IDs. Fallback IDs derive from title and artist. CSV supports Unicode, quotes and multiline rules. Empty rules remain valid drafts and are counted during generation. Keep IDs and year columns intact when editing.

`node utils/seed-local.mjs` imports into rehearsal. For an operator import, set `PB_URL` and `PB_ADMIN_TOKEN` in the current shell, then run `node utils/import-catalogue.mjs data/import-2026.json` to preview. Add `--apply` to create or update songs by stable ID. Existing PocketBase rules are preserved by default, even when the file contains a different or blank rule. New songs can take their initial rule from the file.

When an intentional replacement from CSV is needed, use the PowerShell wrapper with `-OverwriteRules` for an authenticated preview of changed, replaced, and cleared rules. Add `-Apply` and type the prompted confirmation to proceed. The Node operator script uses `--overwrite-rules` for the same preview and `--apply --overwrite-rules` to write. Back up first. To reset rules using a file in a disposable local rehearsal, run `node utils/seed-local.mjs --overwrite-rules`.

## Mobile rules editor

Once your account has access, sign in normally and follow **Edit game rules** on Home. The direct route is `/admin/rules` or `/_/admin/rules` in preview mode.

- Search by title, artist, alias, or rule. **Now playing** follows the standalone game's radio delay for this browser. Use it to open the current catalogue song during a live countdown.
- Each save goes straight to PocketBase. Live corrections can appear on the next history poll. Save a rule before using **Find similar**, then toggle the search terms and copy to one matching song at a time. Check each proposed match against the song title and artist.
- Pending public suggestions appear inside their song's editor. **Accept** uses the submitted text and changes the suggestion status in the same save. **Undo** restores the last successful change, including a suggestion's status.
- The last acknowledged change can be undone from the same browser and account, including after reload. An open, unsaved draft stays in the page only. If a write conflicts, reload the saved rule to review it before retrying.

The build generates an English lexical index from **Princeton WordNet 3.1**, pinned via `wordnet-db`. The generated asset includes the [Princeton license and disclaimer](https://wordnet.princeton.edu/license-and-commercial-use). Related search also uses the app's Australian vocabulary and party concepts. The index is fetched only when Related search is opened.

### Provision and deploy

1. Rehearse on loopback and take and verify a PocketBase backup before the live rollout. Deploy the backend through the [existing EC2 workflow](deployment/README.md). Migration `1796688000_rule_editor.js` adds a hidden `users.rule_admin` flag. Existing accounts start with it off.
2. Build and publish the React frontend through the existing Amplify workflow, with the intended API URL and route prefix. Ensure the SPA rewrite serves the editor route and the actual JSON is served for `/rules-wordnet-3.1.json`.
3. Sign in with your normal Google or email-code game account. In the PocketBase superuser dashboard, open **Collections → users**, find that existing account by email and confirm the record ID. Edit that record and set `rule_admin` to true. Reload the app to pick up the grant. Unset the flag to revoke access.
4. On your phone, open an existing rule, type with the keyboard open, and check that Save and Cancel remain reachable. Verify the table and related results with a couple of your own search terms. Use local rehearsal for a live-play test or a rule you plan to Undo.

For a manual local rehearsal, use **Use local rehearsal host** and grant the role on that specific `Local host` record in the local dashboard. If several local hosts have the same name, the signed-in app's browser console can show the exact ID with `JSON.parse(localStorage.getItem('pocketbase_auth')).record.id`. Refresh the same session after granting access.

## Deployment preparation

For a preview at `/_/` with a public holding page at `/`, set `VITE_APP_BASE_PATH=/_` before building. When ready to launch, set it to `/` and rebuild/redeploy. See [PREVIEW_DEPLOYMENT.md](PREVIEW_DEPLOYMENT.md) for hosting rewrites, invitations, OAuth and launch checks. The preview path is not password protection.

Use PocketBase **0.43.0** consistently; the Dockerfile pins it and includes hooks and migrations. Take and verify a database backup before schema changes. These migrations are for a fresh annual database; do not apply them to the previous event's live data. Schema rollback requires restoring a backup.

For the automated Amazon Linux EC2 setup, follow [deployment/README.md](deployment/README.md): upload the CloudFormation template, configure DNS, then run the PowerShell deployment script. The native `backend/pocketbase.service` now uses a dedicated user, restricted systemd permissions and the journal. No backups are provisioned. For a manual native installation, copy the hooks/migrations beside the binary, migrate the intended data directory, and configure the service's `/opt/hottest100/current`, `/var/lib/pocketbase` and `/etc/pocketbase/pocketbase.env` paths. For Docker, persist `/pb/pb_data` and configure your reverse proxy/TLS and bounded logs.

In the PocketBase dashboard:

- Configure Google OAuth credentials/callback URLs and SMTP for email-code sign-in. The email-login migration enables eight-digit single-use codes lasting ten minutes. Missing accounts are created by the OTP request hook, and verified only after the correct code is supplied. Keep users MFA disabled if Google and email codes should be alternative sign-in methods. See [deployment/README.md](deployment/README.md#email-code-sign-in) for Brevo settings. Password registration is not part of the user flow. Validate both sign-in methods and guest-to-account transfer in the target environment. Other players can join and add votes as guests.
- Review the active `events` record: year, session, timestamps, enabled state, phase, delay and finish message. Seed dates are provisional configuration, not a verified broadcast schedule.
- Import the matching year's catalogue, finish song rules and rehearse permissions before publishing.
- Keep `HOTTEST_LOCAL` unset. Enable `feed_enabled` to collect ABC plays ahead of the countdown. Check `feed_checked_at` and look for new `played` rows with position 0. The game shows the current track before the countdown and switches to scheduled plays when it starts.
- Check `next_position` is 100 before the event. From `starts_at` (inclusive) until `ends_at` (exclusive), each new play takes the next number down to 1. An explicit Hottest 100 rank resynchronises the counter. Other named countdowns are excluded from numbering. Check for extra segments or missed plays and adjust `next_position` if needed.

The backend has a once-per-minute feed fallback. For 10-second polling, set the same 32+ character `HOTTEST_FEED_KEY` on PocketBase and a supervised Node process running `node utils/feed-worker.mjs`. Set its `PB_URL`; remote connections require HTTPS. The worker accepts no synthetic input. Unknown tracks require operator reconciliation.

Amplify Hosting build settings are managed in the Amplify UI; no repository build specification overrides them. Use Node 22, install dependencies with `npm ci --include=dev` and build with `npm run build` from `frontend/`, publishing its `dist/` directory. Set `VITE_APP_BASE_PATH=/_` in Amplify for preview routing; `/` then shows a holding page. Production builds default to public launch at `/` when the variable is absent; remove or change any existing `/_` environment setting to launch. The repository-root `customHttp.yml` makes the HTML shell and bundled event fallback revalidate while retaining long-lived caching for Vite's fingerprinted assets; confirm Amplify has picked it up after redeployment. See [PREVIEW_DEPLOYMENT.md](PREVIEW_DEPLOYMENT.md) for deployment, catalogue provisioning, SPA rewrites and the deliberate switch to a public launch. Serve `/event-config.json`, catalogue JSON and `/ocr/` assets as real static files.

## Event shutdown and next year

While the backend is running, set the intended finish configuration and export a public snapshot:

```powershell
# PB_URL selects the backend whose public configuration is exported.
node utils/snapshot-event.mjs
```

Build and publish the frontend with that snapshot **before** removing the backend. Test a fresh browser with the backend unavailable: it must show scheduled/finished messaging from bundled configuration. An outage during live hours must show unavailability. A temporary live override is exported as `auto` to avoid freezing the site live indefinitely.

Export private feedback through operator access and back up the active event before teardown. Keep catalogue/rule sources and migrations. Start next year with fresh users, parties and votes, update event settings and regenerate the catalogue and snapshot.

## Validation still required

Real Google sign-in, both current-year vote-image layouts, OCR on iPhone Safari and Android Chrome, ABC metadata/audio timing, backup restoration and representative concurrency/load rehearsal remain release checks. Desktop synthetic tests alone do not establish these results. No production deployment is part of local implementation.
