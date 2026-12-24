# Mobile Rules Editor — implementation handoff

Status: revised proposal incorporating Hugh's feedback. Design only; application code and production data have not been changed.

## Goal and scope

Replace the mobile Google Sheets workflow with an admin-only page in the existing Hottest 100 React app. Think of a rule, write it for one song, discover other songs it fits, and individually copy it to those songs. No generative AI, model subscriptions, home-PC runtime dependency, bulk selection, bulk save, offline draft storage, or TV preview.

Required for first release: mobile table, search and missing-rule filter, individual saves, frontend Undo, related/synonym search, one-tap copying, and integration with public suggestions. CSV export and searching old games are later enhancements.

## Main table

Route /admin/rules, respecting the React Router basename (including /_ preview). Add a discreet "Edit game rules" link on Home only after server-confirmed admin access. Use existing site styling, a dense spreadsheet-like layout and touch-friendly controls.

Illustrative phone layout (not real counts):

    < Home      Edit game rules      2026
    327 / 997 complete             670 left

    [ Search song, artist or rule       x ]
    [ All ] [ Missing rules ] [ Completed ]
    [ Text search ] [ Related search ]

    SONG / ARTIST                  RULE
    ------------------------------------------------
    Song title                     + Add rule
    Artist
    ------------------------------------------------
    Another song                   Rule text...
    Artist                         [ Find similar ]
    ------------------------------------------------
    Third song                     + Add rule
    Artist                         2 suggestions
    ------------------------------------------------

On desktop use separate Song, Artist, Rule columns; on phone stack artist below title in left column and place wrapped rule text in right column. No horizontal scrolling, no cards per song, no checkboxes, no bulk action bar. Sticky search and filter area. Large touch targets and accessible labels. Show a compact count of pending public suggestions on applicable rows; tapping the badge or rule cell opens that song editor.

- Search titles, artists, aliases and existing rule text instantly, regardless of selected filter. Case/accent/punctuation-insensitive matching and typo tolerance. Work locally on the loaded ~1,000 rows; no request per keystroke.
- Missing means trimmed game_rule is empty. Compute coverage from all current-year authoritative server rows, not search results. Counts are dynamic. Allow all/missing/completed filters, sorting by artist/title and relevance for searches. Default to all songs; retain active filters, scroll and query when entering/editing a song.
- Tap a rule cell to open inline editor or mobile bottom sheet (no screenshots or TV preview). Show song title, artist, one multiline rule input, Save rule, Cancel, and pending suggestions. Save only when Hugh finishes and taps Save. No separate approval or global save step.
- Button becomes Saving... while in flight, with clear Saved or Not saved — retry status. Disable duplicate requests. After successful response, update the table and coverage immediately. On failure keep the typed text in the mounted editor in React memory, show Not saved and Retry; do not silently discard on failure. If navigating away/closing while unsaved, warn before discarding where browser supports it. No localStorage/IndexedDB draft persistence, offline queue, background sync, or offline mode. Refreshing/closing loses unsaved text; deliberately disclose this only where relevant. When connection returns, user retries manually.
- Support the existing songs.game_rule field limit, 2,000 characters; trim text without truncating existing content, require explicit clear for empty rule. Optionally show a subtle length warning; no mandated word limit. Do not introduce a new 500-character limit for handwritten rules (public submissions already have their own limit).

## Related search and one-tap copying (high priority)

Hugh primarily searches synonyms of words in his rule. This is concept discovery, not generating rule text or predicting song mood. Give him direct visibility/control over the search vocabulary.

Example from a saved rule "Everyone freeze in place":

    < Back to table     Find related songs
    Source: Song title — Artist
    Everyone freeze in place

    Related words:
    [ freeze ] [ frozen ] [ ice ] [ cold ]
    [ stand still ] [ stop ] [ winter ]
    [ + Add search word ]

    [ Search within results... ]
    [ All ] [ Missing rules (default) ] [ Completed ]

    SONG / ARTIST                   RULE
    ------------------------------------------------
    Matching title                  No rule
    Artist                          [ Copy rule ]
    Matched: ice
    ------------------------------------------------
    Another title                   No rule
    Artist                          [ Copy rule ]
    Matched: stop
    ------------------------------------------------
    Existing title                  Existing rule
    Artist                          [ Replace rule ]
    ------------------------------------------------

Provide "Find similar" for each saved rule, and related search that can accept a word/phrase without a source rule. In source-rule mode, preserve source ID and the exact saved text at launch. Extract meaningful words (ignore common instruction/filler words, e.g. everyone, drink, must, someone, take), rank them, and suggest synonyms/nearby concepts for content words. Show terms as editable/toggleable chips, allow manually adding/removing terms, and refresh results immediately. Original query terms remain available. Search all current catalogue metadata, favor strong title matches, then artist/aliases, and show a brief matching reason. Include fuzzy matching for spelling variants. Exact matches outrank uncertain semantic matches. Let user search/filter within results and expand beyond initial ranked shortlist. Exclude source song from copy targets.

- Reuse current-year rule searches, distinct from song-title/artist results; existing rule text can offer inspiration and be searched without copying automatically. Source-rule results primarily rank title/artist compatibility, not how similar the existing rules happen to be.
- Default to missing rules when finding related songs; allow completed/all filters.
- Each matching row exposes "Copy rule" (or "Copy rule to this song" with accessible name). One tap immediately saves the exact saved source rule to THAT one target song using the normal individual update endpoint. No confirmation for an empty target. If target already has a rule, show the existing text and require explicit replacement confirmation; never silently overwrite.
- After success, show copied/saved and Undo while retaining the search, source rule, and scroll. If missing-only filter is active, mark copied row briefly then remove it or move it out of missing results; keep Undo accessible. No multi-select or bulk updates.
- If copy fails, show retry for that row, keep source rule and target context. A copy never modifies the source song.

### Low-cost search architecture

1. Implement a local deterministic synonym/related-word index using a compact appropriately licensed English lexical resource (WordNet-style synonym sets, with inflections and optionally a lightweight curated Australian slang/party concept map). Bundle an optimized subset/index in the lazy-loaded admin feature or serve same-origin asset. Investigate source license and redistribution requirements; no need for paid API. Distinguish synonyms from broader related terms instead of treating them as identical. Avoid flooding queries with irrelevant senses; allow Hugh to toggle terms. This must be functional in first release, not merely deferred or a few hardcoded example words.
2. Combine expanded-token search, fuzzy matching, title/artist/alias weighting, and meaningful match reasons. Benchmark against Hugh's real rule ideas. For example, a cold-related idea should find cold/ice/freeze/frozen; an arrival/lateness idea should surface late/delay/time-related names if present. Actual words/results depend on catalogue and lexical resource.
3. For broader semantic/vibe matches, prototype compact open-weight text embeddings (e.g. pinned quantized MiniLM-class ONNX via Transformers.js), lazy-load only in admin page Web Worker. Precompute title/artist vectors against stable IDs during catalogue preparation; version by model and content. Encode query locally and compare normalized vectors through cosine similarity. Use metadata vs existing-rule vectors separately, cache by content hash. For ~997 rows, plain scan suffices. Hybrid rank lexical/synonym and broader semantic results, mark semantic matches as such rather than pretending they are exact synonyms. Measure first-load size, latency, mobile Safari memory and result quality. Keep useful lexical related search working if the optional model cannot load. Self-host assets, pin version, check license. No inference on EC2, external paid model, vector DB, or model downloads for public players/TVs. If embeddings add little to the synonym workflow, omit the model after evaluating the pilot; do not omit related search.
4. Later add "Past games" scope using data/output_merged.json and with_rules.csv with year/source visible. Search older songs and rules using the same vocabulary and retrieval systems. Do not expose past editing data publicly. This is not a first-release dependency.

The catalogue lacks lyrics/audio or detailed song meaning. Do not claim that title/artist similarity accurately captures lyrics, audio or genre. No generation loop.

## Public suggestions (first release)

The existing public suggestion form writes pending records into locked rule_suggestions. Integrate those into each song editor, not just a separate moderation screen.

    Song title — Artist
    Your rule: [ multiline input... ]

    Public suggestions (2)
    "Suggested game rule..."     [ Accept ]
    "Another suggested rule..."  [ Accept ]

    [ Save rule ]

- Show pending suggestions count in the main table (a filter "Has suggestions" is useful), and list actual pending text in the selected song editor. No separate moderation screen required.
- Accept immediately sets that suggestion text as the song's rule, persists it to PocketBase and marks suggestion accepted in the same transaction. One tap for empty rule; explicit confirmation if replacing a filled rule or discarding typed unsaved changes. Optionally "Edit before accepting" opens the editor with the text; saving updates both the song and suggestion status. Other pending suggestions remain pending and available. Accepted suggestions disappear from the pending list; do not automatically reject others. No public submission form changes.
- Update coverage and pending counts only after server acknowledgement. Suggestion IDs must be validated against current event and target song; reject already accepted/wrong-year/wrong-song submissions.
- Undo acceptance through the ordinary update flow restores both the previous rule and that accepted suggestion to pending atomically if still unchanged. If conflicting later updates, deny and refresh. No dedicated undo endpoint, backend undo history, or audit collection required.

## Frontend Undo

Show a temporary Undo action after each successful edit, copy, clear or public acceptance. Keep the preceding server rule, resulting server rule, song ID and optional suggestion transition in React state. Undo submits a normal checked PATCH restoring previous text. For acceptance include the checked suggestion transition back to pending. It is a normal save as far as the backend is concerned. Restore coverage and pending counts only when it succeeds. Maintain at least the last successful action, optionally a short in-memory stack; no persistent undo history, no database snapshot/audit feature. If reload/leave, Undo can disappear; if network fails, keep Undo actionable and show Not saved/Retry. Do not undo another device's intervening edit.

## Integration and authorisation

Existing code inspected:
- frontend/src/game/GameApp.tsx contains Home and AppContent routes.
- frontend/src/game/api.ts uses the existing PocketBase login token for /api/hottest requests.
- frontend/src/game/hooks.ts useIdentity calls /me; session.ts validates local identity. types.ts defines Identity and Song.
- backend/pb_migrations/1796083200_event_game.js defines users, songs, events and locked write rules.
- backend/pb_hooks/app.pb.js /me and /history; backend/pb_hooks/lib/game.js identity and active event lookup.
- backend/pb_hooks/suggestions.pb.js stores public rule suggestions in rule_suggestions; status pending/accepted/rejected.
- frontend/src/game/catalogue-loader.ts prefers a static public catalogue when present.
- utils/import-catalogue.mjs currently sends the entire row including game_rule on update.
- data/rules-2026.csv locally has 997 records and zero nonblank rules; production has not been queried.

Proposed files:
- frontend/src/game/admin/RulesEditor.tsx, rules-editor.css, search.ts, related.worker.ts (if needed), admin-api.ts
- backend/pb_migrations/<new timestamp>_rule_editor.js (add admin permission)
- backend/pb_hooks/admin_rules.pb.js with shared server authorization helper
- tests/admin-rules.test.mjs and frontend/tests/admin-rules.spec.ts
- utils/import-catalogue.mjs safeguards; optional later utils/export-rules.mjs.

Add hidden users.rule_admin boolean default false, set only by PocketBase superuser/controlled operator operation. Grant to Hugh's existing actual authenticated user record ID. No hardcoded client email, no superuser token in browser, no party-host role authorization. Explicitly exclude guests. Preserve /me name-only patch allowlist, guest transfer behavior and locked collections writes. /me may return the role to control link/route visibility only after server confirmation. Every admin endpoint independently re-reads authenticated record and checks role; cached client identity is not authority. No implicit production admin bypass; explicitly grant a local test account the role for rehearsal.

Proposed endpoints (under /api/hottest):
- GET /admin/rules: return active event year and authoritative PocketBase rows with stable IDs, source_key, title, artist, aliases, game_rule, plus pending suggestions keyed by song (or counts and separate per-song lazy loading). Paginate if necessary; load all rows for correct coverage. Admin-only even if some fields already public.
- PATCH /admin/rules/:id: single song only. Body {year, rule, expected_rule, clear?}. Compare exact expected_rule to current stored rule in transaction to prevent stale writes. Validate type/length/id; only active year, explicit clear for empty rule. Return updated authoritative row; 409 if current text differs, show fresh rule and preserve current unsaved text. No ability to edit names, artists, votes, event settings or permission flags. More complex revision schema not required for this single-editor project; expected-rule check is a lightweight guard, not a full history system.
- Same PATCH can optionally take a validated suggestion transition {id, expected_status, status} for accepting or restoring pending on Undo; acceptance must use that song's current-event pending suggestion and either its original or explicitly edited text. On Undo validate previously accepted status, current rule matches expected and transition targets the same song/event; restore previous rule and status together. Only allow pending→accepted or accepted→pending, not arbitrary mutation of suggestion fields. Transaction covers both records, fail together. If using a separate accept endpoint, keep the same checks and atomicity; frontend Undo does not need a special backend endpoint or collection.
- No bulk endpoint or dedicated backend Undo/audit collection.
- Later optional CSV export from existing authorised rows: id,year,source_key,name,artist,game_rule. Quote/escape Unicode/newlines and guard against spreadsheet formula injection where applicable. Not required to ship the editor.

## Source of truth and deployment

Proposed default: successful save immediately writes songs.game_rule in PocketBase (no separate draft table, no deployment per rule). /history already joins played records and reads current song rule, so display polling can pick up changes. Existing rules may be technically viewable before countdown through the public songs API; no pre-event privacy requirement has been confirmed. If Hugh wants pre-countdown secrecy, change public field exposure or implement private publish workflow before promising it. Do not introduce draft/publish flow by default. A previously played rule may change if edited; guard against accidental live edits, or explicitly confirm live corrections.

IMPORTANT: protect existing live rules from the CSV import script, particularly the currently empty local CSV. Default metadata imports to preserve existing game_rule, explicit rule overwrite only with preview/confirmation. Admin reads live PocketBase data, never static catalogue JSON. Vote metadata may still be static; audit current game_rule consumers so stale cached JSON cannot override live rule values. Verify backup and deploy using existing Amplify and EC2 infrastructure only after local rehearsal. No production data changes as part of this design.

## Delivery priorities and acceptance

Phase 1 (required): admin access, responsive table, instantaneous text search + missing/completed filter, one-song save/retry, progress, frontend Undo, real synonym-expanded related search + one-tap copy, pending public suggestions + accept. Include import safeguard. Optional semantic embeddings pilot after working synonym search; later CSV export and historical archive.

Test:
- Additive migration preserves accounts, songs, rules, votes, events, auth settings. Anonymous, ordinary login, guests, party hosts, forged frontend role and revoked editor cannot access admin endpoints; nothing changed. Admin can modify only active-year rules.
- Current seed lists 997 songs; count dynamic. Coverage updates only after acknowledged saves and undo. Search with missing filter matches song/artist names.
- Mobile widths 320–430 px, no horizontal scrolling, comfortable inputs and touch targets; no bulk select/save/TV preview. Query/filter/scroll retained when editing and copying.
- Each Save is one backend mutation; errors clearly show Not saved, preserve typed content in open editor and allow manual retry. No offline draft persistence. Refresh after acknowledged save shows correct state on any device.
- Existing rule copy requires replacement confirmation; blank target one tap, source unchanged. Related search remains after each individual copy; stale rule conflicts handled without lost text. Undo sends regular checked update, works for copy/edit/clear, no special backend history.
- Synonym test cases with control of individual terms, fuzzy/aliases/diacritics, exact search ordering, relevance, missing filter, same-source exclusion, search for past rules deferred. Verify actual lexical resource and measure useful semantic matches; optional model failure leaves lexical related search available and public pages incur no model loading.
- Public pending suggestion shown on corresponding row/editor; accept saves text and pending→accepted atomically, unrelated suggestions unaffected. Filled rule/unsaved edit requires confirmation. Wrong song/year/stale suggestion rejected. Undo acceptance restores previous text and pending state together.
- Rehearsed /history and standalone/party TV displays consume updated rules and vote/countdown behavior unchanged. Metadata reimport never resets edited rules. Backup before production schema/deployment. Optional export round trip with Unicode and quotes.
- Run existing npm test, lint, build, test:api, test:oauth, test:suggestions and test:e2e plus new tests.

