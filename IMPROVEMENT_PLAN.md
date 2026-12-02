# Hottest 100 Game improvement plan

Status: local implementation is present. Unit tests, lint, production build and fresh-database migrations pass. Hugh ran the API integration and the original two browser tests successfully; later UI changes need a fresh full browser run. VM setup, provider setup and release validation remain outstanding.
Prepared: 1 December 2026.

## Purpose and constraints

Make it easier to start and join a party, add votes and keep playing across TV, laptop and phone. Preserve the deliberately simple presentation: the current rule should be huge and readable on every device, including phones.

Keep the existing React/Vite frontend on AWS Amplify and PocketBase backend on a small AWS VM. Last year there were over 400 games and well over 1,000 user records, including guests created by hosts. Peak simultaneous traffic is unknown. Measure capacity rather than assuming totals represent concurrency.

The backend is shut down between events. Off-season pages must work without it. Do not deploy changes or modify live data as part of local implementation.

## Agreed scope

| Area | Required behaviour |
| --- | --- |
| Entry | Join via QR code, direct link or readable game code. Enter a name and play immediately. |
| Guests | Players can join a signed-in host's game as guests without votes or sign-in. Standalone guest mode displays rules only and cannot be joined. |
| Votes | Optional; add or edit later through screenshot recognition, pasted text or one song/artist search field. |
| Host permissions | Hosts can add/remove players and edit votes belonging to players in their games. |
| Accounts | Social-only user-facing sign-in for the fresh annual deployment; no legacy password-account migration. Hosts of joinable games sign in. Guest players remain supported. |
| Host controls | A phone control screen manages the party without changing what appears on the TV. |
| Display | Huge central rule on TV, laptop and phone; white text; backgrounds with adequate contrast; responsive spacing. |
| Rule context | Label song rules, player/vote rules and countdown challenges. |
| Connection | Show connecting, reconnecting, stale data and failed-save states clearly. |
| Playback buffer | Host-controlled shared game delay, 0–120 seconds, default 30 seconds. |
| Event lifecycle | Dates and event settings managed in PocketBase; automatic upcoming/live/finished states. |
| Off-season | Finished message remains available after the VM is removed. |
| Feedback | Private problem reports and suggestions available from settings only while the backend is active. |
| Rehearsal | Local PocketBase and a simulated playback feed; production uses the real ABC feed only. |
| Image privacy | OCR runs entirely in the browser. No image uploads, server OCR or paid OCR service. |

## 1. Joining and accounts

### Guest flow

1. Scan the game's QR code, open its invite link or enter its code.
2. Enter a display name.
3. Create/authenticate a guest and join the game.
4. Show the live rule immediately, with an optional Add my votes action.

Do not route guests through an account-choice screen before playing. Missing votes must not prevent participation. Preserve guest identity across refreshes on the same device. Clearly explain the recovery limits if browser storage is cleared or another device is used.

### Standalone guest display

- Play without signing in opens a rules-only display on TV, laptop or phone.
- This does not create a joinable game: no invitation code, join QR code or player roster.
- Creating a party that others can join requires social sign-in by its host.
- Guest participants in a signed-in host's game still use the guest flow above.

### Hosting and invitations

- A signed-in host creates a joinable game and receives a link, QR code and readable code.
- Offer a dedicated display route for TV/laptop and a phone host-control route.
- Support both phone-first and laptop/TV-first setup. Ensure the host can access controls on a second device without giving ordinary players host privileges; choose the pairing/authentication mechanism during implementation.
- Preserve host-assisted player creation and vote entry for people without a phone.
- Treat game codes as invitations, not as credentials for administrative actions.

### Social authentication

Use Google and Apple as the two social-only user-facing sign-in providers for this year's fresh deployment. Provider credentials and callback URLs need setup for the intended environments. Verify Apple's web sign-in prerequisites, developer-account requirements and credential renewal process during implementation; do not assume setup is identical to Google.

- Keep guest play independent of social login.
- Do not build password registration/login or migrate previous-year password accounts. Internal guest authentication and operator/admin access are separate implementation concerns.
- Define an authenticated transfer/linking flow for moving guest membership and votes into a signed-in account.
- Handle an existing account already having votes, multiple memberships and cancelled/failed login.
- Do not merge accounts based on display name or unverified email.
- Start with fresh accounts each year; prior-year synthetic email accounts do not need linking or migration.

Provider research, checked 1 December 2026:

| Provider | Assessment |
| --- | --- |
| Google | Selected for launch; supported by PocketBase OAuth. |
| Apple | Selected for launch; supported by PocketBase. Complete web sign-in configuration and validate on iPhone Safari. |
| Facebook | Out of launch scope. Supported by PocketBase but not selected. This is distinct from Instagram login. |
| Instagram | Exclude as a general consumer sign-in option: the former Basic Display integration was deprecated and current Instagram login APIs target professional accounts. |
| Snapchat | Out of launch scope. Web sign-in is available through Snap Login Kit OAuth2, but integration has not been validated. |

References: https://pocketbase.io/faq/ ; https://github.com/pocketbase/pocketbase/discussions/5652 ; https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/v21.0/ ; https://www.developers.snap.com/snap-kit/login-kit/overview

Reference: https://pocketbase.io/docs/authentication/

## 2. Vote entry and browser OCR

### Unified editor

- Use one search field accepting song title, artist or both.
- Display selected songs as clear title/artist rows with remove and replace actions.
- Search only the active year's catalogue.
- Prevent duplicate selections and enforce the agreed vote limit on the server as well as in the UI.
- Allow partial vote lists; ten votes must not be a prerequisite for joining.
- Clear a selected song ID if the user changes its identifying text.
- Preserve a local draft across refreshes; distinguish a draft from successfully saved server data.
- Show saving, saved and failed states. Provide retry and protect against duplicate submissions.
- Use the same editor for the player and an authorised host editing that player.

### Screenshot importer

Supported inputs are Triple j's vertical and square vote images, including phone screenshots containing additional browser/phone borders. A previous-year vertical image has been supplied as an initial fixture. Both current-year layouts will be supplied later.

1. Select an image locally.
2. Validate file size and decoded dimensions before expensive processing.
3. Offer cropping where automatic region detection is inadequate.
4. Load OCR only when requested and run it in a browser worker.
5. Extract vote rows without depending on fixed image coordinates.
6. Match against the selected year's catalogue.
7. Review recognised songs, ambiguous candidates and unresolved rows.
8. Explicitly save the confirmed selections.

The initial candidate is Tesseract.js. Browser availability does not establish recognition quality or acceptable mobile performance. Benchmark the supplied fixture and current-year images on iPhone Safari and Android Chrome before accepting the feature.

Handle textured backgrounds, collaborations, featured artists, punctuation, wrapped lines and overlays. If recognition fails, retain successful matches and offer manual completion or text pasting. Do not silently fill missing slots with weak guesses.

Keep images, crops and raw OCR text out of requests, analytics, error reports and persistent browser storage. Release image references/object URLs and workers when finished or cancelled. Store only confirmed vote IDs on the backend. OCR assets may be downloaded; image content must stay on the device.

Reference: https://github.com/naptha/tesseract.js

### Pasted text and matching

- Parse artist/title pairs and common separators; tolerate headers and blank lines.
- Normalise case, accents, punctuation and whitespace for search while preserving original display text.
- Try exact title/artist matching before fuzzy matching.
- Consider collaborators and featured-artist aliases without conflating distinct recordings or remixes.
- Compare the best match with the runner-up, not just a standalone similarity score.
- Calibrate confidence thresholds on real examples; do not present similarity scores as statistical certainty.
- Merge/deduplicate selections from multiple screenshots or pastes and ask before replacing existing votes.
- Old-year test images must use a matching old-year fixture catalogue, not force matches into this year's songs.

## 3. Display and host controls

### Shared game display

- Keep the central rule dominant on all devices, including phones.
- Keep text white and select backgrounds that maintain readability throughout transitions.
- Replace fixed side margins with responsive spacing and account for mobile browser chrome/safe areas.
- Fit long rules and long names without clipping or overlapping the footer.
- Keep song, artist and countdown position together in a footer.
- Label the current rule type and distinguish affected player names through weight or layout.
- Retain rotation between rule types, making the rotation predictable and checking timer behaviour.
- Show a compact game code/QR invitation on large displays, with visibility controls.
- Provide full-screen controls where supported and hide idle controls appropriately.
- Keep play, pause and playback-error state consistent with the actual audio element.

### Phone host controls

- Manage players and edit their votes.
- Share invitations and view joining/vote status.
- Adjust settings without navigating or interrupting the TV display.
- Restrict administrative operations on the server, regardless of which buttons the frontend displays.
- Keep a separate operator/admin tool for correcting the global countdown; party hosts must not change the global ABC feed.

## 4. Playback, delay and realtime reliability

### Delay

Use a host-controlled shared game setting: default 30 seconds, minimum zero, maximum 120 seconds. Persist it on the game and propagate changes to all connected displays. Guests cannot change this shared setting. Standalone rules-only mode can use a local setting because it has no host/game record.

- Delay song details, position, rule and player-hit state together.
- Use the upstream play timestamp where available, rather than always waiting 30 seconds after receiving a possibly late event.
- Maintain enough recent play history to display the appropriate previous song while a newer event is buffered.
- Reconstruct the correct buffered state on refresh/reconnect.
- Define behaviour when changing delay and prevent duplicate rule activations.
- Investigate ABC metadata timing against actual audio; the slider is a user adjustment, not a guarantee of perfect synchronisation.

### Feed and matching

The current hook polls ABC once per minute, matches normalised title and first artist with substring filters, then uses the matched PocketBase song ID for votes. Existing database IDs should be preserved.

- Improve detection cadence separately from display delay; the current polling interval can already add almost a minute.
- Inspect upstream IDs and timestamps before deciding which can be used as stable identifiers. Do not assume they are Spotify IDs.
- Prefer exact catalogue matches and known aliases over first substring matches.
- Record upstream identifiers and a stable event key where available to avoid duplicate ingestion.
- Scope playback and countdown position to an event/session rather than a rolling time window.
- Avoid deriving all future countdown positions blindly from the last observed song; support reconciliation and admin correction.
- Handle unknown tracks, repeated feed responses, missing events, breaks and transient failures explicitly.

### Realtime state

- Fix the vote callback that currently replaces game state with a vote record.
- Use current player membership when loading votes and processing events.
- Clean up subscriptions on route/game changes and unmount.
- Prefer realtime updates with a deliberate polling/recovery fallback.
- Re-fetch canonical state on reconnect and distinguish last successful contact from last song change.
- Filter vote access/subscriptions to authorised records.
- Avoid arbitrary pagination limits silently dropping larger parties' votes.

## 5. Event configuration and off-season operation

Add an event-settings collection with the active voting year/catalogue, display title, start timestamp, finish timestamp, enabled/maintenance state, finish message and default display delay. Store timestamps consistently and display them in the appropriate timezone. Remove duplicated hardcoded event dates.

Derive upcoming/live/finished behaviour automatically, with a controlled operator override for schedule changes.

Because PocketBase is removed after the event, publish a public configuration snapshot with the Amplify frontend before shutdown. It must serve first-time visitors as well as returning browsers. Do not rely solely on local storage.

- Live backend settings take precedence while available.
- The static snapshot supports scheduled/off-season messaging when the backend is absent.
- An outage during a scheduled live event shows an availability warning, not an incorrect farewell.
- Document how configuration is exported/published before teardown and how the next event is activated.
- Start each year with a fresh database; do not restore prior-year accounts, parties or votes. Keep schema/migrations and catalogue/rule source files reproducible. Include feedback export in the teardown checklist so reports can inform next year's changes. No off-season feedback service is required. Operational backups within an active event are still required.

## 6. Catalogue and rule-writing pipeline

The supplied `2026-list.json` contains 997 tracks, including 30 without Spotify track IDs. Preserve the existing CSV workflow for manually writing each song's rule.

1. Convert the year's source JSON into an editable rules CSV.
2. Write/edit rules in that CSV.
3. Validate and generate the frontend catalogue and backend import payload from the same source.
4. Preview counts and changes before importing into PocketBase.

Requirements:

- Replace notebook-order dependencies with a repeatable command-line script.
- Make year and input/output paths explicit.
- Preserve existing Spotify-based record IDs and existing rule mappings.
- For missing Spotify IDs, use a stable title-plus-artist fallback that meets the database's ID constraints, with collision detection.
- Keep a readable source key alongside any derived/hashed ID.
- Share normalisation behaviour between conversion, search and ingestion.
- Report duplicate identities, missing rules, malformed records and invalid artist relations.
- Permit incomplete rule drafts without crashing or overwriting finished work.
- Handle Unicode and spreadsheet-compatible CSV encoding deliberately.
- Scope votes and catalogue availability by event/year.
- Keep imports repeatable and make metadata/rule updates explicit.

## 7. Permissions, feedback and operations

### Permissions

Preserve host-assisted vote editing while removing unrelated public access.

- Players can read/write their own votes.
- Hosts can read/write votes for players belonging to their games.
- Ordinary party members can see full vote lists for all players in their own game, including through authorised realtime updates. Unrelated games' votes remain private.
- Players can edit their own votes during the countdown; hosts can edit their players' votes during play. Reconcile played counts when votes change, without inventing a new play event or repeatedly triggering the current rule.
- Constrain vote creation to an authorised target player and active catalogue.
- Prevent clients changing ownership, another user's identity or server-maintained played results.
- Restrict deletion to the appropriate player/host/admin rather than leaving it public.
- Enforce vote limits, valid song IDs and uniqueness on the backend.
- Apply appropriate limits to guest creation, game-code checks and feedback submissions, accounting for many party guests sharing one IP.

The checked-in schema currently allows public vote deletion and authenticated-wide vote listing. This is a local configuration finding; live permissions have not been verified through destructive requests.

Reference: https://pocketbase.io/docs/api-rules-and-filters/

### Feedback

- Add Report a problem / Suggest something in settings.
- Collect category and free text, with optional app version and minimal connection context.
- Keep feedback readable only by the operator; users must not list other submissions.
- Limit submission length and frequency and show send success/failure.
- Do not attach images, credentials, tokens or raw OCR text.
- Offer feedback only while PocketBase is active; hide the submission action in planned off-season mode. During a temporary outage, show an unavailable/retry state without claiming a submission succeeded. Do not introduce a separate off-season service or persist queued submissions for later transmission.

### Operations

- Pin and document the PocketBase version consistently; the Dockerfile and README currently differ.
- Add versioned application migrations and a reproducible local bootstrap.
- Back up before schema changes and rehearse restoration.
- Check API latency, memory and realtime connections under representative simultaneous traffic.
- Review service privileges and bounded log retention.
- Keep production credentials out of frontend bundles and committed files.

Reference: https://pocketbase.io/docs/going-to-production/

## 8. Local rehearsal and verification

Use an environment variable for the frontend API URL. Configure development to use local PocketBase; keep the production API explicit in deployment configuration.

Build a local simulator that inserts valid records into the played collection and supports next, pause, reset and accelerated playback. It must refuse production targets, with an explicit local/test marker rather than relying only on a naming convention. Synthetic playback must never run against the production feed.

Fixture cases:

- Song with no matching votes, one player and multiple players.
- Long names, long titles/rules and all rule types.
- Partial votes and host-assisted edits.
- Player joining/leaving while the TV stays open.
- Unknown song, duplicate ingestion, missing event and position correction.
- Delayed display, refreshed buffered display and slider adjustment.
- Connection loss/recovery and failed vote saves.
- Upcoming, live, finished and intentional backend shutdown states.

Use focused tests for permissions, identity/matching, event-state transitions and delayed playback. Verify the guest journey and mobile layout in-browser. Benchmark OCR on real phone browsers separately from desktop checks. Measure representative concurrent load once expected peak traffic is estimated.

## Delivery stages

| Stage | Work | Completion evidence |
| --- | --- | --- |
| 1. Foundation | Local environment configuration, migrations, permissions/state fixes and simulator | Local rehearsal works; unauthorised reads/writes are rejected; no production requests from simulation. |
| 2. Annual lifecycle | Data conversion, year scoping, PocketBase event settings and static fallback | Repeatable catalogue generation; dates update from settings; fresh visitor sees correct off-season page without backend. |
| 3. Entry and votes | Direct guest joining, QR sharing, unified editor, partial votes and save feedback | A guest can join and play without votes; partial edits survive and save correctly. |
| 4. Displays and controls | Responsive huge-rule view, labels, connection indicators and phone host controls | TV stays on the game while authorised phone controls update it; phone-only play remains clear. |
| 5. OCR and paste | Browser-only extraction, matching and review | Supplied images tested; no image content leaves device; uncertain matches remain reviewable. |
| 6. Accounts and feedback | Google/Apple sign-in, guest transfer and private feedback | Hosts can create joinable games after either provider sign-in; guest progress survives sign-in; feedback is private and unavailable off-season. |
| 7. Playback readiness | Feed reconciliation, adjustable delay, load checks and full rehearsal | Display elements stay synchronised; recovery scenarios pass; known capacity/limitations documented. |

Implementation stages may overlap where dependencies allow, but production rollout should follow validated migrations and rehearsal. New dependencies must be checked against the installed stack when implementation begins.

## Confirmed follow-up decisions

- Guest mode is a standalone rules display that nobody can join. Joinable party hosts sign in; participants can still join as guests.
- Support phone-first and laptop/TV-first setup.
- The host controls a shared delay from zero to 120 seconds, defaulting to 30.
- All players can see other players' votes within their game. Vote editing remains available during play.
- Start fresh annually. Social-only user-facing sign-in is the new direction; password fallback and legacy account migration are removed from scope.

- Google and Apple are the selected sign-in providers. Facebook, Snapchat and Instagram are out of launch scope.
- Feedback is available only while the VM/backend is active; no off-season submission service is required.

## Implementation follow-ups

- Configure Google and Apple developer credentials/callbacks and check Apple's web sign-in prerequisites before provider integration.
- Validate both current-year screenshot formats when supplied, including performance on actual phones.
- Select and test the secure display/host pairing mechanism for both setup orders.

Both current-year screenshot formats remain future validation inputs; their absence does not block the other stages. The original plan was prepared before application changes; implementation has since begun. No production deployment has been performed.

## Local verification update, 1 December 2026

- Existing core/catalogue tests: 6 passed. Frontend lint and production build passed; Vite reports a large main bundle that remains an optimisation follow-up.
- All three annual migrations applied to a fresh temporary database using PocketBase 0.43.0; repeating them applied no additional migrations.
- Local launcher now explicitly locates hooks/migrations and applies migrations before serving. Docker now pins the same PocketBase version and includes migrations.
- README now documents rehearsal, catalogue/rule editing, configuration, feed polling and shutdown preparation.
- The agent's environment rejected loopback requests and browser launch. Hugh subsequently ran API integration and the original two browser tests successfully from his own terminals.

## Release handoff, 2 December 2026

### Verified locally

- Seven unit tests cover matching, catalogue identities, event timing, delayed playback and readable game-code allocation.
- API integration passed in Hugh's terminal: membership, host permissions, vote validation/privacy, TV pairing, feed deduplication, feedback privacy and guest transfer.
- Original browser scenarios passed in Hugh's terminal: guest joining without votes, partial vote save/reload, phone rule sizing, read-only TV pairing and synthetic browser OCR.
- Hugh reports screenshot importing works well with his supplied image. This is useful real-image feedback, not a completed cross-device benchmark.
- Lint and production builds passed through the UI revisions. Run the final checks below again before release.
- Fresh schema migrations and a second no-op application passed on PocketBase 0.43.0.

### Next: VM and hosting preparation

- [ ] Provision the VM with PocketBase 0.43.0, a dedicated service user, persistent storage, TLS/domain configuration, restart policy and bounded logs. Keep HOTTEST_LOCAL unset.
- [ ] Use a fresh annual database, apply checked-in migrations and configure superuser access. Do not import the old schema snapshot over the new migrations or restore last year's user/game data.
- [ ] Transfer the excluded catalogue/rule source files separately, generate the public catalogue/import JSON, and import into the intended database. Do not expose administrator tokens to the frontend.
- [ ] Confirm real event dates/timezone, active year/session, default sync delay and lifecycle settings; seeded dates are provisional.
- [ ] Configure Google and Apple credentials/callbacks for the intended domains. Verify Apple web prerequisites and credential renewal.
- [ ] Configure Amplify's API URL, SPA route rewrites and static OCR/config/catalogue assets. Include the generated catalogue in the deployment build even though it is excluded from git.
- [ ] Configure the real ABC poller/feed secret and verify service operation; do not enable local simulation endpoints on the VM.

### Remaining test checklist

- [ ] Run npm.cmd test, npm.cmd run lint and npm.cmd run build from frontend after the final changes.
- [ ] With local servers running and catalogue seeded, run npm.cmd run test:api and npm.cmd run test:e2e. The expanded browser suite now includes signed-in standalone play, fullscreen state, blur/close autosaving of shared radio sync and hiding both invitation code/QR across refreshes; these added checks have not yet been reported passing.
- [ ] Scan/join from a real phone without signing in; add partial votes via screenshot, refresh and verify identity/votes persist. Check both current-year image layouts, cropping, uncertain matches, cancellation and failed recognition on iPhone Safari and Android Chrome.
- [ ] Test Google and Apple sign-in, cancellation/failure and guest-to-account transfer with existing votes and multiple game memberships.
- [ ] Test both TV-first and phone-first pairing. Verify a paired display cannot administer a party and invite-code hiding works before streaming, including after refresh.
- [ ] Verify shared radio sync saves on blur/closing settings, updates other displays, survives refresh and shows retry on failed saves. Ordinary players and paired displays must not change it.
- [ ] Rehearse real ABC metadata matching, upstream timestamps versus audible radio, unknown tracks, repeated responses, missing ranks and operator corrections.
- [ ] Rehearse joining/leaving, vote edits during play, failed saves and backend/network loss/recovery with the TV left open. Check all rule types and long names/rules on phones and TV.
- [ ] Verify upcoming/live/finished transitions and a fresh browser with the backend absent. Export and publish the static configuration snapshot before shutdown.
- [ ] Finish/review song-specific rules, then run a complete accelerated countdown rehearsal.
- [ ] Estimate expected simultaneous parties/players; measure latency, memory and realtime connections at representative load.
- [ ] Rehearse backup restoration; verify private feedback permissions/export and document event teardown.

### Source-control boundary

This handoff excludes local song/catalogue JSON and CSV, data/, generated public catalogues, database files, downloaded binaries/archives, OCR assets, screenshots and test output. Those files remain local. The public event configuration snapshot is checked in as application configuration so the off-season page works. Historical data files already tracked in earlier commits have not been rewritten or purged.

No production deployment has been performed. The VM will be brought online separately.

## Frontend preview routing

TV pairing permission update: any authenticated current member, including a guest or the host, can pair a display. Outsiders, removed players and anonymous callers are rejected by the backend. Connect a TV is available on every member's party page. The TV QR opens `/connect?pair=...` to select an existing party instead of forcing host creation. Display access remains read-only; no disconnect-all feature was added. Restart PocketBase to load the changed hook. Lint, production build and JavaScript syntax checks passed; expanded API integration cases need running after that restart.

The frontend supports `VITE_APP_BASE_PATH=/_` for a soft-launch preview and `/` for the public launch. Preview mode shows a holding page outside `/_/`, prefixes app/invitation/TV-pairing routes and adds a noindex robots tag. A root-mode rebuild removes the holding page and accepts old preview links through client redirects. Static assets remain at root. This does not provide authentication or isolate backend data. See PREVIEW_DEPLOYMENT.md for deployment steps and acceptance checks.

Deployment preparation verified on 2 December: 15 unit tests, lint, the preview production build and output verification passed. An offline `npm ci --dry-run --ignore-scripts --include=dev` also passed; this validates dependency resolution without replacing the local install, but is not an actual clean cloud install. Build configuration remains in the existing Amplify UI; no repository YAML overrides it. Use Node 22 and set `VITE_APP_BASE_PATH=/_` there for preview, changing it to `/` only for launch. Production also defaults to preview when the variable is absent. The optional `utils/verify-build.mjs` checks the emitted routing/indexing marker and static/OCR assets. No active `.env` is committed.

Still check in Amplify: the connected repository/branch, build logs, SPA rewrites and deployed root/preview deep links. No GitHub Actions workflow is present in this checkout. AWS console configuration has not been inspected. A fresh cloud checkout does not contain the ignored catalogue; provide it separately before testing vote search or OCR matching. The build verifier warns about a missing catalogue without blocking the public holding page deployment. Git staging/commit/push could not be completed in this agent session because `.git/index.lock` creation is denied; the operator must stage the latest build configuration and push from their terminal.

## Adversarial-review follow-up, 2 December 2026

Implemented the agreed workflow fixes:

- Vote fields and actions are disabled while saving, with explicit saving/failure feedback and local drafts kept on failure. OCR must finish or be cancelled before a vote save starts.
- Guest-to-account transfer proof is retained in local browser storage before OAuth replaces the guest identity. A persistent recovery action retries failed transfers and copies unsaved guest vote drafts to the account where no account draft exists. Backend transfer receipts make retries safe after a successful response is lost.
- Request timeouts, cancellation on unmount, last-contact checks and typed HTTP errors replace indefinite pending requests. Existing room polling redirects removed players or closed/missing games home with a reason; network/server failures retain the display and retry instead.
- Home offers Resume hosting for an existing hosted game and a Your games selector for confirmed memberships. Logged-out visitors make no membership-list request.
- Social sign-in is reachable from Home independently of hosting. Guests can choose Sign in to save your place from the party page; successful linking returns to that party, and Back to party cancels sign-in without leaving the game. Local rehearsal sign-in uses the same transfer flow. Real Google/Apple provider credentials remain an operator setup and validation task.
- Players and hosts can change their own display name from their player row. PATCH /me accepts only a trimmed name of 1-60 characters, keeps the same identity and votes, and applies across that user's games. Guests see a sign-out warning offering sign-in to keep games, cancellation or explicit sign-out; account users sign out normally. Added API permission/validation checks and mocked browser checks for rename success/failure and guest/account sign-out. Restart PocketBase to load the new PATCH /me route before trying name saves on Windows.
- Opening an invite auto-joins when the browser already has an authenticated guest/player identity. New visitors still enter a name once; failed auto-joins show retry, and in-flight protection prevents duplicate joins when guest creation updates authentication state.
- After joining, players with no saved votes go directly to optional vote entry. Skip for now opens the game without votes; Save and play accepts partial lists and opens the game after a successful save. Players with existing votes go straight to the game.
- Vote editors return to game settings. Empty OCR output explains manual entry, preserves the image for retry and offers a Search shortcut; the file chooser is keyboard accessible.
- Shared radio sync saves on pointer release or adjustment-key release, with blur as a fallback. Retry remains available if saving fails.
- Buttons now use one row for icons/text, consistent sizing, quieter secondary styles, clear focus and short press/panel transitions. Reduced-motion preferences disable these transitions. The approved background palette and ten-minute cycle are retained.
- Display controls use eye/eye-off icons for code visibility and a people icon for the party page. Hosts see Manage party; players see Players & votes. Vote-page back links return to the party page.
- The radio element and playback state live above page routes. Music continues through party management, vote entry and Home navigation, with a shared play/pause button on every page. A browser regression scenario checks that the same audio element survives navigation and that pausing from vote entry updates controls elsewhere; actual broadcast playback remains a separate manual check.
- Simultaneous host/player vote-conflict detection remains out of scope by Hugh's decision; no revision/merge system was added.

Validation: 11 unit tests, lint and production build passed during this work; fresh and repeated PocketBase migrations passed including transfer receipts. The new mocked browser workflow scenarios and expanded real-backend checks need to be run from Hugh's unrestricted terminal because Edge cannot launch in the agent sandbox. Run the full checks again after restarting the backend to apply the new migration and hook routes.

Design references: Apple tvOS guidance on focus and distance viewing (https://developer.apple.com/design/human-interface-guidelines/designing-for-tvos/); Kahoot accessibility guidance on contrast, keyboard use and player-device readability (https://kahoot.com/accessibility/). These informed hierarchy and interaction feedback, not copying either product's layout.
