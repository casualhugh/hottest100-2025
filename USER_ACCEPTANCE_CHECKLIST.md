# Hottest 100 Game: user acceptance checklist

Prepared for Hugh · 2 December 2026

Use this to decide whether the game feels clear and reliable on a phone, laptop and TV. These are acceptance targets to test, not a claim that every case has already passed. Record anything confusing even if it technically works.

For a preview build (`VITE_APP_BASE_PATH=/_`), prefix app page addresses with `/_/`: for example `/_/game/winter` instead of `/game/winter`. The public root deliberately shows a holding page. Follow [PREVIEW_DEPLOYMENT.md](PREVIEW_DEPLOYMENT.md) for preview-specific checks and the switch to public launch. The full game/workflow automated suite uses root-mode URLs; preview browser cases run separately.

## How to use this document

Tick a case only after trying it. Write `PASS`, `FAIL` or `BLOCKED` next to its ID, with a short note. A provider that is not configured is BLOCKED, not tested successfully. Repeat the important flows on real devices; resizing a laptop browser does not establish that iPhone Safari or a TV browser works.

Start with the short rehearsal below. Run the rest in separate sessions so it does not become one exhausting test.

### Test session record

| Item | Record |
| --- | --- |
| Date and code version/commit | |
| App URL and backend environment | |
| Phone model, OS and browser | |
| Laptop OS and browser | |
| TV model/browser, or laptop connected by HDMI | |
| Google configured / Apple configured | |
| Test game codes | |
| Overall decision: happy / needs fixes / blocked | |

### Devices and identities

| Label | Use |
| --- | --- |
| Host | A signed-in host on a phone or laptop. Local rehearsal host is fine for non-OAuth tests. |
| Guest A | A separate normal browser/profile, with no account initially. Give them a recognisable name. |
| Guest B | Another independent browser/profile or device. Useful for player permissions and multiple vote hits. |
| TV | A paired display using its own browser session. Test an actual TV browser if that is a supported target; HDMI from a laptop tests the screen, not the TV browser. |
| Other party | A different host/account and a separate game, for privacy and multiple-membership checks. |

Use a fresh browser profile or private window for a new visitor. Tabs in the same browser profile normally share the same identity, so two tabs are not two independent players.

Choose several catalogue songs: one voted by nobody, one by one player, and one by two players. Keep a clear vote screenshot, a crop with extra phone/browser borders, a blank/unreadable image and a long display name ready. Use current-year images when available; a previous-year image is not a recognition benchmark against a different year's catalogue.

### Before testing across devices

- [ ] Restart the local backend after backend changes. The Windows launcher applies migrations and loads the latest hooks; refreshing the frontend alone does not do this.
- [ ] Seed the local catalogue, and have the matching generated frontend catalogue available. These data files are deliberately excluded from git.
- [ ] For phone/TV tests, use an origin that all devices can reach. `127.0.0.1` on a phone points to that phone, not the laptop. A QR generated from a localhost page will not work from another device.
- [ ] Prefer the HTTPS VM/test deployment for full cross-device, social sign-in and clipboard tests. For LAN rehearsal, deliberately configure both servers to be reachable, set the frontend API URL accordingly and check the firewall. Keep unauthenticated local rehearsal endpoints off public servers.
- [ ] Use disposable test parties for removal, leaving, closing and storage-clearing checks. Do not use the only copy of an important guest identity.
- [ ] Keep the simulator/test scripts on the local marked rehearsal backend. Do not run synthetic playback against production.

## First pass: a realistic party rehearsal

About 20–30 minutes once the environment is ready; allow longer for provider setup and first-time OCR downloads.

1. On the host's phone, create a game. Find the word code and invitation link without help.
2. Pair a laptop/TV and leave its rules screen open.
3. On a fresh guest phone, scan the invite, enter a name and confirm vote entry opens immediately.
4. Import a screenshot, review the matches and choose Save and play. Do not assume ten votes are required.
5. Join a second fresh guest and choose Skip for now. They must still be able to play.
6. Start radio playback. Navigate through the party page, vote editor and Home; confirm it does not restart.
7. Simulate songs with zero, one and multiple matching voters. Watch the TV and both phones together.
8. Change radio sync from the host, release the slider and check the other displays update.
9. Rename a guest, edit their own votes and confirm the host/TV catch up.
10. Hide the invitation code/QR, refresh the display and inspect what a stream capture would actually show.
11. Briefly disconnect a phone, reconnect and confirm recovery. Then remove a disposable guest and close the test game.

Stop and log any blocker before working through more cosmetic cases.

## 1. Home, hosting and returning

- [ ] **H01 — Fresh visitor. Phone + laptop.** Open Home in a clean profile. The title, Join game, Host a game, Just play and sign-in options should be understandable without an explanation. No old identity or games should appear.
- [ ] **H02 — Start hosting. Phone, then laptop.** Choose Host a game, sign in and create a party. Expect a readable word code, your player entry and clear ways to invite people, connect a TV and go to the game. No duplicate party should be created by double-clicking or refreshing.
- [ ] **H03 — Resume hosting. Phone + laptop.** Exit to Home without closing the game. Expect Resume hosting to return to the same running game, rather than silently creating another one.
- [ ] **H04 — Rejoin as a player. Phone.** Exit to Home while remaining a member. Expect Your games to offer that party. Open it and confirm the same identity/votes return.
- [ ] **H05 — Multiple parties. Phone + laptop.** Join two parties using the same identity. Expect both in Your games, with the correct code and player list when switching. Removed/closed parties should disappear after refresh/polling. Another person's parties must not appear.
- [ ] **H06 — Code entry. Phone + laptop.** Try a valid code in mixed case and with surrounding spaces, then an invalid/closed code. Valid input should work; invalid input should give a useful explanation and a way to try another code, without an endless loading screen.
- [ ] **H07 — Same account, second device. VM/provider check.** Sign into the same social account on a second device. Expect its games and votes to be discoverable, including Resume hosting where appropriate. A guest on a different browser cannot be recovered merely by typing the same display name.

## 2. Joining and optional vote onboarding

- [ ] **J01 — Brand-new guest via QR. Phone.** Scan the host's invitation using a fresh browser. Enter a name once. Expect one player record and direct entry to Add your votes, without social sign-in.
- [ ] **J02 — New guest via code/link. Phone + laptop.** Repeat using typed code and a pasted invitation link. Expect the same journey and correct party.
- [ ] **J03 — Existing identity with votes. Phone.** Open that invite again. Expect automatic joining and the game screen, with no redundant Join your mates confirmation.
- [ ] **J04 — Existing identity without votes. Phone.** Open an invite using a known guest/account with no saved votes in that game. Expect direct vote entry, even if they have votes in a different party.
- [ ] **J05 — Skip votes. Phone.** From onboarding, choose Skip for now. Expect the game immediately; no minimum vote count or later interruption should block play.
- [ ] **J06 — Partial votes. Phone.** From onboarding, select one to three songs and choose Save and play. Expect a successful save followed by the game. Reopen the editor and confirm the exact selections remain.
- [ ] **J07 — Double submit/refresh. Phone.** Tap Join quickly twice or refresh after joining. Expect no duplicate player, lost name or duplicate membership.
- [ ] **J08 — Failed join. Phone.** Interrupt the connection during joining. Expect a bounded failure/retry state. Retry after reconnecting; the same identity should join once, without repeated automatic requests.

## 3. Screenshot, paste and search entry

- [ ] **V01 — Default tab. Phone + laptop.** Open vote entry from onboarding and from the party page. Screenshot should be selected by default and remain the rightmost tab: Search, Paste list, Screenshot.
- [ ] **V02 — Good screenshot. iPhone Safari + Android Chrome where available.** Choose the real vote image, read it, review the proposed matches, add confirmed matches and save. Check every artist/title against the image. Nothing should save before confirmation.
- [ ] **V03 — Current-year layouts. Phones.** Repeat with both official vertical and square layouts when supplied. Test screenshots with status bars, browser borders, wrapped titles and collaborations. Record recognition speed and any wrong matches rather than just whether OCR completed.
- [ ] **V04 — Cropping. Phone.** Adjust the top/bottom crop around the votes and read again. The preview should make it clear which area is included, without fiddly controls or accidental page movement.
- [ ] **V05 — Uncertain or wrong matches. Phone + laptop.** Review an ambiguous row. Choose another candidate or skip it; use Search for a missing song. Weak guesses must not be silently included as confirmed selections.
- [ ] **V06 — Blank/unreadable input. Phone.** Try a blank or poor-quality image. Expect a clear explanation and a route to manual Search. Existing selected votes should survive. Retrying the same image file should be possible.
- [ ] **V07 — Cancel/slow recognition. Phone.** Start recognition, then cancel. Expect the worker to stop, the screen to remain usable and existing votes to stay intact. A first download may be slower than a repeat run; record both if mobile performance is poor.
- [ ] **V08 — Invalid image. Phone + laptop.** Try an unsupported format, a file over 8 MB and an image beyond the supported dimensions. Expect useful validation, no crash and no lost selection. Do not use sensitive personal images as test files.
- [ ] **V09 — Search. Phone + laptop.** Search by title, artist and a combination. Include accents, punctuation and a featured artist. Selected songs should not be offered again as duplicates.
- [ ] **V10 — Paste. Phone + laptop.** Paste artist/title pairs with blank lines, numbering and a wrapped title. Review results before adding. Headers should not become votes; ambiguous results should be obvious.
- [ ] **V11 — Combine inputs. Phone.** Import a screenshot, add a song by Search and add a paste. Expect a merged, deduplicated list. At ten votes, another addition should be blocked clearly. Remove one and verify you can replace it.
- [ ] **V12 — Privacy spot-check. Laptop devtools.** While importing an image, inspect requests if practical. OCR asset downloads are expected; the screenshot, crop and raw OCR text must not be uploaded. Only confirmed song IDs should be submitted as votes.

## 4. Save, draft and editor navigation

- [ ] **S01 — Unsaved draft. Phone.** Select songs, leave without saving, then return/reload. Expect the local draft to be restored and clearly labelled unsaved. Confirm it has not already changed server votes.
- [ ] **S02 — Save lock. Laptop with throttled connection.** Press Save, then try typing, switching input tabs and removing a vote before the response. Editing should be disabled with a visible Saving state. Success must match the exact list sent.
- [ ] **S03 — Failed save and retry. Phone/laptop.** Disconnect or simulate a failed response during Save. Expect no false Saved message and no cleared selection. Reconnect and retry successfully.
- [ ] **S04 — Saved reload. Phone.** Save, reload, then check from the host's browser. The same song IDs/titles and count should be present; a discarded draft must not unexpectedly replace saved votes.
- [ ] **S05 — Host-assisted votes. Host phone + guest phone + TV.** From Manage party, edit a player's votes. Return to the party page and check that the correct player changed on all screens. Repeat for a manually added player without their own phone.
- [ ] **S06 — Correct return path. Phone + laptop.** Open Edit my votes or View everyone's votes from the party page. Back should return to that party page. Onboarding's Save and play/Skip for now should go to the game. Browser Back should not trap you in repeated join screens.
- [ ] **S07 — View-only votes. Guest phone.** View another player's votes. Expect readable selections but no effective controls for changing them. Re-enter your own editor and confirm it still shows your selections.
- [ ] **S08 — Names and boundaries. Host laptop.** Move between your editor and different players' editors. Verify drafts, headings and selected songs belong to the displayed person, never the previous editor.

Simultaneous host/player editing of the same votes has no conflict-resolution system by design. Avoid treating last-writer-wins as a promised merge feature; use different people/sequential edits for normal acceptance testing.

## 5. Social accounts, recovery and sign-out

Google/Apple tests need real provider setup on the intended HTTPS domain. The local rehearsal host button cannot establish that real OAuth works.

- [ ] **A01 — Find sign-in. Phone + laptop.** On Home, find the independent sign-in action without choosing Host a game. As a guest, find Sign in to save your place on the party page.
- [ ] **A02 — Google. Phone + laptop.** Join as a guest and save some votes, then sign in with Google from the party page. Expect return to the same party, the same membership/votes, no duplicate player and no compulsory new hosting flow.
- [ ] **A03 — Apple. iPhone Safari + laptop.** Repeat with Apple, including Apple's private-email option where available. Expect the same account-based return path. Do not treat success with Google as coverage of Apple.
- [ ] **A04 — Cancel sign-in. Phone.** Begin social sign-in, cancel it or close the popup. Expect the guest to remain usable, with votes retained and an understandable way back to the party.
- [ ] **A05 — Failed transfer. Controlled test environment.** Interrupt linking after social authentication succeeds. Expect a persistent Finish moving my votes recovery action. Retry after reconnecting and after refreshing the page; no duplicate member/votes should be created. Use the automated test for a lost-success-response case if timing it manually is awkward.
- [ ] **A06 — Existing account votes. Two profiles.** Arrange for the social account and guest to have different votes in the same party, then link. Expect the already signed-in account's saved votes to be kept, matching the explanation on sign-in. Do not expect automatic merging.
- [ ] **A07 — Guest warning: cancel. Fresh disposable guest.** From Home, choose Sign out. Expect the guest-access warning. Choose Stay signed in or Escape; expect the guest still signed in and able to return to their game.
- [ ] **A08 — Guest warning: keep games. Fresh disposable guest.** Choose Sign in to keep my games in the warning. Guest access must not be cleared before social linking. Complete sign-in, then confirm the party/votes are available.
- [ ] **A09 — Guest warning: sign out anyway. Disposable guest only.** Confirm explicit guest sign-out. Expect the browser to forget that identity. The UI must not imply that entering the old display name will restore it, or that the backend party was deleted.
- [ ] **A10 — Account sign-out and return. Phone + laptop.** Sign out of a linked account. The guest-only warning should not appear. Sign in again using the same provider/account and find the existing games.
- [ ] **A11 — Multiple memberships across devices. Two devices.** Link a guest that belongs to two parties. On another device, sign into the same account. Expect both current-event memberships, without access to unrelated parties.

## 6. Names and party administration

- [ ] **M01 — Change your name. Host and guest phone.** Choose Change name on your own player row. Save a new name with surrounding spaces. Expect a trimmed name, the same identity and the same votes/count. Check the host and TV after their next update.
- [ ] **M02 — Rename scope. Phone + laptop.** Belong to two games, then rename. The new name should appear in both. The form should explain that this is your identity's display name, not a separate nickname per party.
- [ ] **M03 — Rename cancel/validation/failure. Phone.** Cancel an edit; try an empty/whitespace name and the length limit; interrupt a save. Expect no accidental rename, no identity replacement and a retryable form. A new backend route requires restarting PocketBase locally.
- [ ] **M04 — Invite grouping. Host phone.** Find the code, QR and Copy invite link together. Paste the copied link elsewhere and check it opens the right party. If clipboard permission is denied, there should be a selectable fallback link.
- [ ] **M05 — Player without a phone. Host phone/laptop.** Add a name manually, enter their votes and return to the game. Expect one player entry, with correct vote-hit behaviour. Do not expect this manually created identity to be claimed later just by entering the same name.
- [ ] **M06 — Remove someone. Host phone + disposable guest + TV.** Remove the disposable player. Expect their entry/votes to leave the party. Their open game/editor should return Home with an explanation after polling, rather than reconnect forever. Allow roughly 10–20 seconds plus network latency.
- [ ] **M07 — Exit versus close. Host phone.** Exit to Home and confirm the TV/players keep playing. Separately, cancel Close game for everyone and confirm nothing closes.
- [ ] **M08 — Close the test party. Host phone + guest + TV.** Confirm Close game for everyone. Expect other screens to stop using that party and return with a useful explanation. The old code should no longer join and should disappear from current memberships after refresh/polling.
- [ ] **M09 - Guest permissions. Guest phone.** Joined guests should see Players & votes and Connect a TV. They must not be able to remove people or change shared radio sync, including by trying a bookmarked host/control URL. Outsiders and removed players must not be able to pair a TV. Record a stuck loading screen as a UX defect even if access is correctly blocked.

## 7. TV and laptop display journeys

- [ ] **T01 — Phone-first setup. Phone + TV.** Create the party on the phone. Open Connect this TV to a party on the TV/laptop, then enter its pairing code in Manage party → Connect a TV on the phone. Expect the TV to open the correct read-only display without signing in on the TV.
- [ ] **T02 - TV-first setup. Fresh TV session + phone.** Open the pairing screen first and scan its QR on a phone already in the party. Expect the TV code to be prefilled on Connect a TV. Pick/enter the game code and connect. Repeat as the host and a joined guest; both should work without making a new party. A fresh phone should explain that it needs to join first.
- [ ] **T03 — Wrong or expired pairing code. Phone + TV.** Try an incorrect code, then an expired code. Expect a clear retry path. Get a new code and pair successfully. A consumed code must not pair a different screen again.
- [ ] **T04 — TV refresh. TV/laptop.** Refresh a paired display in the same tab. It should recover the party, buffered song and invite visibility. After closing the browser session, pairing again may be needed; verify the recovery prompt is understandable.
- [ ] **T05 — Fullscreen. TV/laptop.** Enter fullscreen, confirm the label becomes Exit full screen, exit using that button and then using Escape. The label and layout must follow the real state. Unsupported fullscreen must not trap the user.
- [ ] **T06 — Read from the sofa. TV.** Sit at the actual viewing distance. Test long rules, long song titles and long/multiple player names. The rule must dominate; song/artist/rank should remain readable; nothing should clip or overlap the footer.
- [ ] **T07 — Invite layout. TV/laptop + phone camera.** Expect the QR beside the game code on the left, without a visible Scan to join caption. Scan from the likely distance. On narrow phones the display QR is intentionally hidden; it remains available through the host's invitation controls.
- [ ] **T08 — Read-only pairing. TV.** Open display settings. Playback/fullscreen/invite visibility can be local display controls, but the paired screen must not gain host/player administration or shared sync editing just because it knows the game code.
- [ ] **T09 — Streamer mode. Laptop/TV capture.** Hide game code. Both text code and QR should disappear; refresh and confirm they stay hidden in that browser. Show game code should restore both.
- [ ] **T10 — Inspect the actual stream output. Laptop.** Check the capture, not just the game page. The address bar still contains the game code, and opening Manage party exposes invitations. Use fullscreen or page/tab capture if needed. Hiding the invite is not a lobby lock and cannot undo a code already shown publicly.

## 8. Radio playback, sync and countdown behaviour

- [ ] **R01 — Start/pause on each device. Phone + laptop + actual TV browser.** Tap Play, hear the station, pause and resume. Buttons must reflect actual playback. A browser may require a fresh user gesture after reload; do not expect forced autoplay.
- [ ] **R02 — Music while editing. Phone + laptop.** Start radio on the game screen. Open the party page, edit votes, view everyone's votes and return Home. The same stream should continue without restarting, and play/pause should be available everywhere. Pause in the editor and verify the game control also shows paused.
- [ ] **R03 — Radio interruption. Phone.** Lock/unlock, background/foreground the browser and briefly lose network. Confirm the eventual state is truthful and retry works. Mobile OS audio policies differ; record what actually happens rather than assuming background audio is guaranteed.
- [ ] **R04 — Shared sync. Host phone + guest + TV.** Open the rules-page display settings, adjust Radio sync delay and release the slider. Expect a save without closing the panel. Use keyboard adjustments on laptop too. Check the same value applies to this party's other screens after refresh/polling.
- [ ] **R05 — Sync boundaries and failure. Host phone/laptop.** Try 0, 30 and 120 seconds. Interrupt a save, inspect the failure message and retry. The UI must not claim failure was saved. Normal players and paired displays must not change the shared setting.
- [ ] **R06 — Standalone sync. Two independent browsers.** In Just play, adjust the delay. Expect it to persist in that browser only and not change a hosted party or another browser's standalone setting. Sync changes game metadata/rules timing, not the station's audio buffer itself.
- [ ] **R07 — Zero/one/multiple vote hits. Local simulator + TV/phones.** Play the prepared songs. Check song, artist, rank, affected names and completed vote counts all refer to the same buffered song. Nobody should receive another player's hit.
- [ ] **R08 — Rule rotation. TV + phone.** Observe song rules, affected-player rules and countdown challenges where applicable. Check reading time, consistent rotation and accurate names. Long text should fit. A change in label should make the type of instruction understandable.
- [ ] **R09 — Refresh during delay. TV/laptop.** Introduce a newer song that is still buffered, then refresh. Expect the appropriate previous song/rule until the new song is due, not an early reveal or reset of totals.
- [ ] **R10 — Live vote edits and new members. Host/guest + TV.** Edit votes or join during a song. Expect the roster and played counts to reconcile without inventing another play event or repeatedly counting the same track.
- [ ] **R11 — Actual broadcast. VM + real radio.** Compare real ABC metadata and audible playback. Rehearse unknown tracks, repeated feed responses, breaks and missing/corrected ranks. This is a separate release check; a simulator cannot validate real upstream timing.

## 9. Connection loss, navigation and event lifecycle

- [ ] **E01 — Temporary frontend/backend outage. Phone + TV.** Interrupt access to the game backend while leaving a party open. After timeout, expect a compact connection warning and last received state, not a false farewell or an endless invisible hang. Restore access and confirm canonical data catches up without duplicate joins/hits.
- [ ] **E02 — Expired session. Disposable browser.** Expire/replace test credentials or use an old session. Expect a clear route to sign-in/joining, not indefinite Loading player/Connecting. Do not clear a valuable guest's storage to test this.
- [ ] **E03 — Bookmarks and browser Back. Phone + laptop.** Open deep links to game, party, vote list and editor; refresh each. Confirm correct loading, identity checks and useful back destinations. Paste a closed-game link as a fresh visitor too.
- [ ] **E04 — Upcoming event. Test configuration.** Set a future start time. Check the countdown/date on all devices and that permitted setup/joining remains understandable. Verify the displayed date/time against the configured event timezone and device locale.
- [ ] **E05 — Live/finished transition. Test configuration.** Cross the start and finish boundaries, including refresh. Expect the correct screen automatically when phase is auto. Explicit operator overrides need their own check and must not accidentally leave the site live indefinitely.
- [ ] **E06 — Backend deliberately shut down. Test deployment.** Export and publish the static configuration first, then stop the test backend. Open the site in a new/private browser with no cached settings. Expect the correct scheduled/finished message from public configuration; no unusable feedback or hosting promise. Also inspect an already-open browser.
- [ ] **E07 — Private feedback. Phone + laptop.** Submit Report a problem and Suggest something while backend is available. Check success only after acknowledgement. With backend unavailable, expect an unavailable/retry state, not a false sent message or a silently queued report. Users must not be able to read other submissions.

## 10. Appearance and interaction quality

Repeat these on phone portrait, phone landscape, laptop and TV. Judge them as someone at a party, not as the developer who knows where everything is.

- [ ] **D01 — First-use clarity.** Hand the app to a friend and ask them to join, add votes, go back to the game and find their party again. Avoid coaching. Record every point where they hesitate or choose the wrong action.
- [ ] **D02 — Buttons.** Icons/text stay on one row. Primary, secondary and destructive actions have understandable weight. No oversized empty button blocks, accidental wrapping or tiny tap targets. Press/hover/focus states should feel responsive.
- [ ] **D03 — Phone keyboard/safe areas.** Type a name, search, paste and edit. The keyboard must not hide the required action or trap the page; browser chrome and safe-area insets should not cover controls. Test zoom and orientation changes.
- [ ] **D04 — Keyboard-only laptop use.** Tab through Home, vote methods, screenshot selection, dialogs and name editing. Labels/focus must be clear; Enter/Space should work; Escape should close appropriate dialogs and restore usable focus.
- [ ] **D05 — Screen-reader spot-check.** Check field names, save/error feedback and icon buttons with VoiceOver/TalkBack where possible. A status must not rely on colour alone. Record unnecessary repeated announcements during rule rotation.
- [ ] **D06 — Colours and motion.** Observe the whole ten-minute cycle, including red and green. White text should stay legible through transitions. Reduced-motion mode should stop the background cycle and panel/control animation; nothing essential should depend on animation.
- [ ] **D07 — Big/small parties.** Check a minimal party and a party with enough long names to wrap the footer/roster. The rule and essential controls must remain visible; scrolling player lists should be discoverable.
- [ ] **D08 — Screen clutter.** During normal play there should be no permanent Live connection/sync-delay text or vote-management links in the footer. Controls should be easy to find when wanted. Note whether any page still has redundant back buttons, repeated headings or irrelevant host actions.

## 11. Automated checks and release gates

From `frontend`, with the latest local backend restarted, catalogue seeded and frontend running where required:

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run build
npm.cmd run test:api
npm.cmd run test:e2e
```

The mocked workflow browser tests still require the frontend server. Real integration tests additionally require the explicitly marked local backend. Test scripts change rehearsal data. Browser automation does not replace real phone/TV/OAuth/audio checks.

### Release readiness beyond user flows

- [ ] Real Google and Apple callbacks, cancellation, transfer and return on the intended domain.
- [ ] Current-year catalogue and song rules complete; generated catalogue actually included in deployment.
- [ ] Real broadcast feed and metadata/rank correction rehearsed.
- [ ] Representative simultaneous-party load checked.
- [ ] Database backup restored successfully in rehearsal.
- [ ] Static shutdown configuration published/tested with a fresh visitor.
- [ ] Feedback export and teardown plan ready; no local rehearsal endpoints publicly enabled.

See `IMPROVEMENT_PLAN.md` and `README.md` for deployment/operations detail. This document is the user-facing acceptance pass, not a replacement for API permission testing or operational rehearsal.

## Results and decisions

| Case ID | Device/browser | PASS / FAIL / BLOCKED | What actually happened | Severity / decision |
| --- | --- | --- | --- | --- |
| | | | | |
| | | | | |
| | | | | |
| | | | | |
| | | | | |

Use **blocker** for inability to join/play/save/recover or wrong/private data exposure; **major** for a confusing/repeated failure with a workaround; **minor** for visual/copy polish. Include exact taps, game code and a screenshot where useful. Never include auth tokens or private sign-in details in the report.

### Final sign-off

- [ ] Main party rehearsal passed on real phone + TV/laptop together.
- [ ] No unresolved blocker or data-loss issue.
- [ ] Each blocked release-critical item has an owner and a retest date.
- [ ] Remaining visual issues are acceptable to Hugh.
- [ ] Full latest automated suite passed in an unrestricted local terminal.
- [ ] VM/provider checks passed before public launch.

Sign-off / date:

Known limitations accepted:

Fixes required before launch:
