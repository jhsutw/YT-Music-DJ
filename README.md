# 🎧 YT Music DJ

Your AI DJ for YouTube — pick a vibe, get a playlist.

A Chrome extension (Manifest V3): pick your preferred genre, language, tempo and mood — or just describe the scene in one sentence (e.g. *"tipsy late-night bar playlist"*). The AI parses your preferences, searches and scores YouTube music videos, builds an auto-play queue, and keeps learning your taste from your 👍/👎 feedback.

## ✨ Features

- **Tags + natural language input**: quick filters across six dimensions (genre / language / tempo / vocalist / era / mood), plus free-text descriptions in English or Chinese
- **AI preference parsing**: OpenAI (gpt-4o-mini) turns your input into structured search specs, shown as editable chips
- **Smart tiered scoring**: artist match > dimensions satisfied > keyword density, with a language guard (no Chinese songs flooding an English-only queue) and a per-channel diversity cap (max 2 tracks per channel)
- **Never comes back empty**: tiered search fallback (Music category → all categories → simplified keywords) and progressively relaxed duration filters to fill the queue up to 10 tracks
- **Auto-play queue**: tracks advance automatically; YouTube's native autoplay is switched off so recommendations can't hijack your queue
- **Feedback learning**: after 3 👍/👎 signals, the AI silently re-curates and appends fresh tracks — without interrupting the current song
- **Full playback control**: previous / next / click any track in the queue to jump straight to it
- **Pop-out window mode**: hit ⧉ for a standalone window that stays open — perfect as a control deck
- **Bilingual UI**: English / Traditional Chinese, switchable instantly in Settings
- **One-tap presets**: 🌙 Night Chill · 💪 Workout · 📚 Study Focus · 🚗 Road Trip

## 🚀 Installation

1. Download or clone this repository
2. Open `chrome://extensions`
3. Enable **Developer mode** (top-right corner)
4. Click **Load unpacked** and select the `chrome-extension/` folder

## 🔑 API Keys Setup

Click the extension icon in your toolbar → ⚙️ in the top-right corner, then paste your two keys (direct links are provided in the panel):

| Key | Where to get it | Notes |
|-----|-----------------|-------|
| OpenAI API Key | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) | Uses gpt-4o-mini — extremely cheap |
| YouTube API Key | [Google Cloud Console](https://console.cloud.google.com/apis/credentials) | Enable **YouTube Data API v3** first; free quota is 10,000 units/day |

Keys are stored locally in `chrome.storage.local` only — never uploaded to any server.

## 📖 Usage

1. **Keep a YouTube tab open** (the extension needs it to play music)
2. Pick tags or type a description → hit **Search**
3. Review the AI-parsed preferences (remove any chip you don't like)
4. Preview the 10-track queue: drag to reorder, ✕ to remove
5. Hit **Confirm & Play** → the queue starts automatically
6. While playing: 👍 Like / 👎 Skip / ⏮⏭ Previous & Next / click any track to jump to it
7. Tip: use ⧉ for a standalone window so the popup doesn't keep closing

## 🏗 Architecture

```
chrome-extension/
├── manifest.json             # MV3 config
├── popup/                    # UI (tag picker, queue preview, playback controls, i18n)
├── content/content.js        # Injected into youtube.com: autoplay, track-end detection
├── background/background.js  # Service worker: queue state, API proxy, message hub
└── utils/
    ├── openai.js             # Preference parsing (JSON mode + hard-constraint guarantee)
    ├── youtube.js            # Tiered search → filter → tiered scoring → Top 10
    ├── cache.js              # Search cache (1hr TTL, entry cap, empty-result guard)
    └── history.js            # Play history (avoids repeating recent tracks)
```

- All API calls go through the background service worker (avoids CORS)
- Queue state is persisted to `chrome.storage.local` and survives service worker termination
- popup / content communicate with background via `chrome.runtime.sendMessage`

## ⚠️ Known Limitations

- Bring your own API keys (both)
- YouTube's free quota allows roughly 30–90 searches per day
- Browser autoplay policy may require one manual click for the first track (falls back to muted playback afterwards)
- "Add to playlist" (YouTube OAuth) is not implemented yet

## 🛠 Tech

Pure vanilla JavaScript — zero frameworks, zero dependencies. Manifest V3 with a module service worker.
