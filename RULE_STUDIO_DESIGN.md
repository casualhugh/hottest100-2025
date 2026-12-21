# Hottest 100 Rule Studio

Design and implementation handoff · 8 December 2026

## Goal

Give Hugh one approved, TV-ready rule for every song in the annual shortlist. The 2026 shortlist has **997 songs**. The studio runs locally on the home PC. It combines historical rules, local AI, and a curated library of classic party rules. Show three choices per song and let Hugh approve, edit, reject, or write a rule himself. Use chaotic, short, inclusive rules for young Australian adults. Keep the final decision and export manual.

## Inputs and what the history shows

| Source | Songs | Nonblank rules | Median words | At most 15 words | In repeated wording groups |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2024 `output_merged.json` (`rule`) | 898 | 538 (59.9%) | 9 | 88.1% | 177 (32.9%) |
| 2025 `with_rules.csv` (`game_rule`) | 942 | 942 (100%) | 8 | 86.5% | 275 (29.2%) |
| Combined | 1,840 | 1,480 | 9 | 87.1% | 465 (31.4%) |

- The 2024 data is available from the [2024 repository](https://github.com/casualhugh/hottest100game/blob/main/src/output_merged.json) and was attached in [Design Rule Studio](chatgpt-conversation://6b17c9a4-e870-83ec-b26b-f93aa317ef83). The 2025 CSV is already in the project root and matched the attachment byte for byte. The 2026 `2026-list.json` is also in the project root on Hugh's PC. It is a shortlist keyed by track ID. The old PocketBase databases and the Hottest of the Decade rules were unavailable during this analysis.
- Lengths count whitespace-separated words in nonblank rules. The combined median is **43 characters**, the 90th percentile is **17 words**, and **95.5%** are at most 20 words. The longest rules have 35 words. Generate toward 10 words, aim to stay within 15, and warn above 20. Preview long or awkwardly wrapped rules on a TV-sized card.
- The corpus contains **1,161 distinct normalized texts** across 1,480 nonblank rules. In total, 146 wording groups repeat and 13 texts appear in both years. Duplicate counts ignore casing, punctuation and spacing differences, including straight versus curly apostrophes. They count all assignments in a repeated group, including its first use.
- “Boys drink” appears 18 times, “Girls drink” 16, and “Drink if you're in a relationship” 14. Repetition also captures good reusable hooks. The denim rule for Teen Jesus and the Jean Teasers appears four times, the pink clothing rule for PinkPantheress five, and the lime rule for Lime Cordiale three. Reuse the underlying idea when it fits. Frequency says how often Hugh used it, and his review decides whether to keep it this year.
- **697 of 997 songs (69.9%)** share a normalized credited artist name with at least one historical song with a rule. Those matches cover 330 current artist names. Excluding `triple j`, 266 current artists appear on multiple tracks, covering 779 songs. There are 31 songs with a normalized title present in the historical rule data and zero exact Spotify track ID hits against the available IDs. The 2024 source lacks Spotify track IDs. Treat same-title hits as idea sources and use `triple j` as a Like A Version cue, since its 51 credits are a format credit.

## Three choices per song

| Choice | How it is made |
| --- | --- |
| **Artist / history** | Try a literal reading of a credited artist name first. Show a good historical artist rule as-is or adapt its mechanic. If the archive offers no strong match, try a new literal artist-name or song-title hook. |
| **Song / mini-game** | Use a distinct title idea or a quick, self-contained mini-game. Prefer interaction with a single round, a clear end, and up to 60 seconds including explanation. If the title is tough to work with, use a quick game and give it an accurate source label. |
| **Classic party rule** | Pick from a manually curated local library. Keep the selection independent of the model so a failed generation still leaves a usable option. Rotate through eligible classics, with reuse allowed across songs. |

Show the rule text, source label and any relevant historical reference on the review card. Source labels can include **Historical artist rule**, **Artist-name joke**, **Title-inspired**, **Mini-game**, and **Classic**. Keep references and explanations off the TV display. Aim for three genuinely different ideas. Validate and retry a failed slot independently, preserve valid slots, and show an incomplete set if a slot still fails. Leave manual entry available while generation is pending or unavailable.

For retrieval, index the actual credited artists, including collaborations. Prefer matching Spotify artist IDs where both sources have them, then normalized names with explicit aliases where needed. Use the known artist hook before broad matches. Rank title matches and obvious title cues next, then use a handful of good reusable mechanics as examples. Keep the prompt small and include only feedback relevant to the song, mechanic, or style. Preserve the archive wording and provenance. Keep incomplete text, unresolved placeholders such as `%d`, and broken characters out of automatic examples until reviewed.

Write one clear instruction in plain language. Literal band names, quick reactions, friendly pointing votes, guessing, categories and one-round games are good starting points. Age prompts about adult groups, birthdays or harmless comparisons are welcome. Keep identity-based wording optional and self-selected. Give everyone a non-alcoholic or points-based way to take part. Adapt older mechanics that encourage rapid or compulsory drinking, and avoid forced disclosures or dangerous dares. Make the chaos come from what people do. Check that the rule works for the actual song without requiring invented artist facts or obscure trivia.

## Review, manual entry, and feedback

- Show song title and all credited artists at the top. Put an **Enter your own rule** field and **Save manual rule** action immediately below them. It is available from the song list and review screen on every song, including songs that have never been generated. Save an unfinished draft locally so navigating away or closing the studio preserves it. Saving a nonblank manual rule explicitly approves it, counts toward coverage, and removes the song from automatic generation. Allow reopening and editing later.
- Show the three choices together. Give each **Approve**, **Edit and approve**, **Reject**, and **Regenerate this choice**. Offer **More like this** for a promising idea, **Reject all three**, and **Skip** at song level. Skip keeps the same choices pending. Approving one leaves its alternatives unselected. Record a rejection only when Hugh rejects an option or the full set. A manual save can leave suggestions unreviewed.
- Record every explicit rejection with the exact candidate, song, set, and a reason when supplied. Offer quick reasons such as *not funny*, *too generic*, *too long*, *confusing*, *bad song fit*, *factually wrong*, *unsafe*, or *already used here*, plus a note. Record untagged rejections too. Keep original and final text for edit-and-approve. Use approved and manually written rules as positive examples, including before-and-after edits for wording changes. Apply song-fit and repetition feedback narrowly. Use broader style feedback when it applies across songs. This can work through retrieval and prompt examples from the first version.

## Repetition and previously rejected badges

- **Repeated** is informational. Show separate counts for uses in the archive and approvals on other songs this season. Provide a way to see the matching songs, artists or years. Exact wording or a known mechanic can appear across many songs, and a strong artist or title connection can boost its ranking. Only apply a weak preference for variety on generic choices. A single song's three choices should never duplicate one another.
- **Was previously rejected** marks an exact normalized text Hugh has already rejected for the same song. If a new variation deliberately reuses a rejected concept and has a reliable link to that prior candidate, label it **Variation of a rejected idea**. Show the previous round and reason. Common mechanics alone are too broad to label a candidate as a previous rejection. Cross-song reuse remains eligible and the repetition badge still works independently.
- Generate unseen choices first. After a bounded retry, if a slot still has no acceptable fresh idea, surface that the slot has run low on new ideas. Allow previously rejected options to be shown on request, or offered as explicit fallback cards with the rejection badge and reason. Keep invalid or unsafe candidates out of fallback. Let Hugh change his mind, request a different angle, or enter a rule immediately. Preserve the old rejection in the history after a later approval.

## Batch queue and coverage

**Generate next 100** means up to 100 songs and up to 300 choices. Queue songs that have never had a set first. Preserve existing choices for songs awaiting review and surface them in the review queue. After first-pass generation finishes, the next batch can take songs whose choices were all rejected, oldest rejected first by default. A deliberate per-song regeneration request can happen at any time. A retry includes that song's rejection history and relevant feedback. Each new job picks up feedback available when it starts.

Show total coverage such as **320 / 997 approved · 677 left**, with separate counts for never generated, queued or generating, awaiting review, rejected and awaiting another pass, generation errors, and approved. Include a count of manually approved songs within the approved total. Allow filtering by those states and searching by song or artist. Save results as each song finishes. Resuming an interrupted run should pick up unfinished work and preserve completed sets, drafts, decisions and approved rules.

## Local implementation and export

- Start with a private local browser UI, a small background worker and durable local storage, such as SQLite. Keep the model behind a replaceable localhost adapter. The home PC has an RTX 3070 and slow generation is acceptable. Try a quantized 7–9B instruction model as a starting point, review a small pilot, and pick the model based on acceptance and editing effort. A larger model with some work moved to system memory is an option if it produces better rules on that machine. Model quality and throughput still need measuring there. Use one worker initially and let Hugh browse and review during generation.
- Persist archive entries and source identifiers, the current songs, versioned templates and prompt settings, batch runs, candidate sets and options, review history, manual drafts, and one active approved rule per song. Include origin, model and prompt version, known mechanic, history reference, and estimated duration with each generated candidate. Validate structured output, wording duplicates within a set, placeholders, length and duration before displaying it. Use a timed rehearsal to check the one-minute game limit.
- Reuse the stable catalogue IDs in `utils/catalogue.mjs` and scope records by year. If there is an existing current-year rules CSV, import its filled rules as existing editorial work and preserve them unless Hugh changes them. Export only approved rules into a compatible annual CSV with `id,year,source_key,name,artist,game_rule`. Preview coverage and unresolved songs before export, and write to a new file or confirm replacing an existing one. Pass the CSV through the existing catalogue build and rehearsal workflow documented in `README.md` under **Annual catalogue and rules**. Publishing stays an explicit operator action. The existing public submission form and `rule_suggestions` table already support player submissions. The studio uses its own local review data.

## Implementation order and acceptance

1. Import the three inputs and build the local song list, manual entry, saved drafts, coverage, and compatible export. Check the 997-song import, stable IDs, preservation of existing rules, and a CSV round trip through the current catalogue tooling.
2. Add historical retrieval and the classic library, then connect the local model and generate a pilot of about 25 songs. Include literal band names, weak titles, archive matches, and new artists. Compare how often each slot is kept or edited, and spot-check rules on the actual TV layout.
3. Add review feedback, badges, and resumable batches. Verify that rejecting a candidate leaves it in history, that fresh retries come first, and that a resurfaced candidate shows its reason and can still be approved. Verify that rejecting all three leaves the song unresolved, and that saving a manual rule before generation counts as complete. Restart during a batch to check recovery, then rehearse an approved-only export.

No product decision is required before implementation. The pilot will settle model choice and prompt tuning. The proposed defaults are to show rejection history per song, allow deliberate reuse, and keep historical data, generation and review on the home PC.
