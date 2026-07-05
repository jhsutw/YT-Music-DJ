# CLAUDE.md

## 與我互動的規則（重要）

- **主要用中文回答**：一律使用繁體中文。只有專有名詞、技術名詞（例如 Manifest V3、service worker、chrome.storage、API key）才保留 English。
- **不確定先問**：遇到不確定、有多種做法、或需要破壞性操作（刪除檔案、覆寫、改動既有行為）時，**先問我**再動手，不要自己亂操作或自行假設。

---

## 專案簡介

**YT Music DJ** 是一個 Chrome Extension（Manifest V3），讓使用者依喜好篩選並自動播放 YouTube 音樂影片。
核心流程：使用者選標籤／輸入文字 → OpenAI 解析成搜尋條件 → YouTube Data API v3 搜尋、篩選、評分 → 自動播放佇列。

## 目錄結構

```
chrome-extension/
├── manifest.json          # MV3 設定、權限、module service worker、content script
├── popup/
│   ├── popup.html         # 6 個區塊 + 設定面板
│   ├── popup.css          # 深色主題（#0f0f0f / #ff0000），寬 380px
│   └── popup.js           # UI 控制（純訊息溝通，無 import）
├── content/content.js     # 在 youtube.com 上控制自動播放佇列
├── background/background.js  # module service worker：佇列管理 + API 代理
└── utils/
    ├── openai.js          # resolveTagsFromText（gpt-4o-mini，JSON 模式）
    ├── youtube.js         # searchMusicVideos（快取→搜尋→詳情→篩選→評分）
    ├── cache.js           # 搜尋結果快取（1 小時 TTL，24 小時清理）
    └── history.js         # 播放歷史（最多 100 筆）
```

## 架構重點

- **所有 API 呼叫都走 `background.js`**：避免 popup／content 的 CORS 問題。只有 service worker 是 ES module，負責 import `utils/` 裡的模組；popup 與 content 透過 `chrome.runtime.sendMessage` 與它溝通。
- **狀態保存在 background**：佇列（queue）、currentIndex、feedbackHistory 都存在 service worker。`content.js` 在每次頁面載入／`yt-navigate-finish` 時重新向 background 查詢 `GET_QUEUE`，掛上每 2 秒的 `video.ended` 偵測，並送 `VIDEO_STARTED`（有防重複）以記錄歷史。
- **靜默重新搜尋**：累積 3 次 feedback 後，background 會自己重跑 `resolveTagsFromText` + `searchMusicVideos`，只把不重複的影片接到佇列尾端，不打斷正在播放的影片，並對 popup 廣播 `QUEUE_UPDATED`。

## API Key 儲存

存在 `chrome.storage.local`：
- `openai_api_key`
- `youtube_api_key`

由 popup 右上角 ⚙️ 設定面板輸入。

## MVP 範圍（尚未實作）

- **不做** Google OAuth 與「加入播放清單」功能。相關按鈕已自 UI 移除。

## 已知的行為取捨

- `utils/youtube.js` 的篩選步驟會**移除沒有 `tags` 欄位的影片**（依規格）。實務上不少音樂影片沒有 tags，可能導致結果偏少；若要放寬，改 `utils/youtube.js` 的篩選邏輯。
- 評分用的 BPM 是從影片描述文字中以 regex 抓取，並非每支影片都有。

## 開發注意事項

- **純 Vanilla JS**，不使用任何 framework。
- UI 支援**繁體中文／英文**雙語（`ui_language` 存於 `chrome.storage.local`，預設繁中；翻譯字典在 `popup.js` 的 `UI_TEXT`）。標籤與 preset 的**內部值固定為中文**，只翻譯顯示文字。
- 訊息協定（message type）：`RESOLVE_TAGS`、`SEARCH`、`START_QUEUE`、`NEXT_VIDEO`、`PLAY_INDEX`、`GET_QUEUE`、`FEEDBACK`、`VIDEO_STARTED`、`RE_SEARCH`、`PLAY_VIDEO`、`NOW_PLAYING`、`QUEUE_ENDED`、`QUEUE_UPDATED`。
- 載入方式：`chrome://extensions` → 開發人員模式 → 載入未封裝項目 → 選 `chrome-extension/` 資料夾。
