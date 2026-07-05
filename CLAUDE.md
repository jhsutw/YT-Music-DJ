# CLAUDE.md

## Interaction Rules (IMPORTANT)

- **Reply primarily in Traditional Chinese (繁體中文)**. Keep proper nouns and technical terms in English (e.g. Manifest V3, service worker, chrome.storage, API key).
- **Ask before acting when uncertain**: if something is ambiguous, has multiple valid approaches, or requires a destructive operation (deleting files, overwriting, changing existing behavior), ask first — never assume.

---

## Project Overview

**YT Music DJ** is a Chrome extension (Manifest V3) that filters and auto-plays YouTube music videos based on user preferences.

Core flow: user picks tags / types free text → OpenAI parses them into search specs → YouTube Data API v3 searches, filters and scores candidates → auto-play queue.

Repo: https://github.com/jhsutw/YT-Music-DJ (push via SSH alias `github-jhsutw`).

## Directory Structure

```
chrome-extension/
├── manifest.json          # MV3 config, permissions, module service worker, content script
├── popup/
│   ├── popup.html         # Sections + settings panel (data-i18n attributes)
│   ├── popup.css          # Dark theme (#0f0f0f / #ff0000), 380px wide
│   └── popup.js           # UI controller (message-passing only, no imports) + i18n
├── content/content.js     # Runs on youtube.com: autoplay, track-end detection
├── background/background.js  # Module service worker: queue state + API proxy
└── utils/
    ├── openai.js          # resolveTagsFromText (gpt-4o-mini, JSON mode)
    ├── youtube.js         # searchMusicVideos (cache → tiered search → details → filter → score)
    ├── cache.js           # Search cache (1h TTL, 24h max age, 20-entry cap, v2 key prefix)
    └── history.js         # Play history (max 100 entries)
README.md                  # Public-facing English README
```

## Architecture Highlights

- **All API calls go through `background.js`** (avoids CORS in popup/content). Only the service worker is an ES module and imports from `utils/`; popup and content communicate with it via `chrome.runtime.sendMessage`.
- **State lives in background and is persisted**: queue, currentIndex, feedbackHistory, feedbackSinceSearch are stored under the `dj_state` key in `chrome.storage.local`, so they survive both popup closing and MV3 service worker termination. `ensureState()` hydrates once per worker lifetime.
- **Content script** re-queries `GET_QUEUE` on every page load / `yt-navigate-finish`, attaches an `ended` event listener to the `<video>` (a 2s poller re-attaches it across SPA navigations and acts as a missed-event safety net), disables YouTube's native autonav toggle, and reports `VIDEO_STARTED` (deduped) for history. All chrome API calls are guarded with `isContextValid()` (`chrome.runtime.id`) to survive extension reloads without "Extension context invalidated" errors.
- **Silent re-search**: after 3 accumulated feedback signals, background re-runs `resolveTagsFromText` + `searchMusicVideos`, appends only non-duplicate videos to the queue tail without interrupting playback, and broadcasts `QUEUE_UPDATED`.
- **Tiered search** (`youtube.js`): Music category query → same query without category → first 2 keywords → first keyword + "music". Stops as soon as ≥10 candidate ids are accumulated (quota saving). Duration filter is also tiered: 60–720s preferred → 30s–30min backfill → unfiltered as last resort.
- **Scoring** (`youtube.js`): `artistBonus (1000, title/channel hit only) + dimensionsMatched × 100 + quality (hint density, ≤9) + tempo/popularity bonuses (1 each) − language penalty (150 on script mismatch)`. Channel diversity cap: max 2 tracks per channel, except artist-matched videos (score ≥ 1000). Empty results are never cached.
- **Hard-constraint guarantee** (`openai.js`): after parsing, `selectedTags` values are merged back into the output if the model dropped them. The system prompt includes a glossary mapping Chinese UI labels to concepts, an artist rule (artist name verbatim, first keyword), and strict conflict rules (only direct contradictions, never the whole userText).
- **i18n** (`popup.js`): bilingual UI (Traditional Chinese / English) via the `UI_TEXT` dictionary; static HTML uses `data-i18n` / `data-i18n-ph` / `data-i18n-title` attributes. Tag/preset **values stay canonical Chinese** — only display text is translated. Language stored as `ui_language`.

## chrome.storage.local Keys

`openai_api_key`, `youtube_api_key`, `ui_language`, `dj_state`, `last_selected_tags`, `last_user_text`, `play_history`, `cache_v2_*`

API keys are entered via the ⚙️ settings panel (which includes links to the official pages for obtaining keys).

## Message Protocol

`RESOLVE_TAGS`, `SEARCH`, `START_QUEUE`, `NEXT_VIDEO`, `PLAY_INDEX`, `GET_QUEUE`, `FEEDBACK`, `VIDEO_STARTED`, `RE_SEARCH`, `PLAY_VIDEO`, `NOW_PLAYING`, `QUEUE_ENDED`, `QUEUE_UPDATED`

## Out of Scope

- **No** Google OAuth / "add to playlist" feature. The button has been removed from the UI.
- **No** word-embedding similarity scoring — considered and deliberately skipped; matching stays keyword-based with LLM-side query expansion.

## Known Tradeoffs

- BPM for tempo scoring is regex-extracted from video descriptions — most videos don't have it.
- Each search costs 100 quota units (plus 100 per extra fallback tier); free daily quota supports roughly 30–90 searches.
- Queue preview shows raw internal scores (e.g. 201.5), which leak the tier structure.
- Not yet Web Store ready: missing icons, unused permissions (`identity`, `scripting`), no privacy policy.

## Development Notes

- **Pure vanilla JS** — no frameworks, no dependencies.
- UI is bilingual (zh-Hant / en); all user-facing strings go through the `UI_TEXT` dictionary in `popup.js`.
- Load for development: `chrome://extensions` → Developer mode → Load unpacked → select `chrome-extension/`.
- After editing code, reload the extension AND refresh open YouTube tabs (old content scripts keep running otherwise).
