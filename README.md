# 🎧 YT Music DJ

讓 AI 當你的 YouTube DJ — 選好心情，歌單自動來。

一個 Chrome Extension（Manifest V3）：勾選你想要的曲風、語言、速度、情緒（或用一句話描述場景，例如「適合微醺的酒吧歌單」），AI 會解析你的偏好、搜尋並評分 YouTube 音樂影片，自動生成播放佇列一首接一首播放，還會根據你的 👍/👎 回饋越聽越懂你。

## ✨ 功能特色

- **標籤 + 自然語言雙輸入**：六個維度快速篩選（曲風／語言／速度／歌手性別／年代／情緒），也可以直接用中文或英文描述想聽什麼
- **AI 偏好解析**：OpenAI（gpt-4o-mini）把輸入轉成結構化搜尋條件，解析結果以 chips 顯示、可手動刪減
- **智慧評分排序**：歌手命中 > 維度符合數 > 關鍵字密度，附語言防線（選英文歌就不會混入中文歌霸榜）與頻道多樣性上限（單一頻道最多 2 首）
- **永不空手而回**：退階搜尋策略（音樂分類 → 全分類 → 精簡關鍵字），時長過濾同樣分層放寬，盡量湊滿 10 首
- **自動播放佇列**：播完自動接下一首；YouTube 原生自動播放會被自動關閉，佇列不會被推薦影片帶偏
- **回饋學習**：👍/👎 累積 3 次後，AI 靜默重新選歌接到佇列尾端，不打斷正在播放的歌
- **完整播放控制**:上一首／下一首／點擊清單任意曲目直接跳播
- **獨立視窗模式**：⧉ 彈出後不會自動關閉，適合掛著當控制台
- **雙語介面**：繁體中文 / English，設定面板即時切換
- **情境快速開始**：🌙 夜晚放鬆、💪 運動健身、📚 讀書專注、🚗 開車兜風一鍵套用

## 🚀 安裝

1. 下載或 clone 本專案
2. 開啟 `chrome://extensions`
3. 開啟右上角「開發人員模式」
4. 點「載入未封裝項目」，選擇 `chrome-extension/` 資料夾

## 🔑 API Keys 設定

點擊工具列的擴充功能圖示 → 右上角 ⚙️，貼上兩把 key（面板內有官網直達連結）：

| Key | 取得位置 | 備註 |
|-----|----------|------|
| OpenAI API Key | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) | 使用 gpt-4o-mini，費用極低 |
| YouTube API Key | [Google Cloud Console](https://console.cloud.google.com/apis/credentials) | 需先啟用 **YouTube Data API v3**；免費配額每日 10,000 單位 |

Keys 只存在本機的 `chrome.storage.local`，不會上傳到任何伺服器。

## 📖 使用方式

1. **先開著一個 YouTube 分頁**（extension 需要它來播歌）
2. 勾選標籤或輸入描述 → 按「開始搜尋」
3. 檢視 AI 解析結果（可刪掉不要的條件）
4. 預覽 10 首歌單：可拖曳排序、✕ 刪除
5. 按「確認並開始播放」→ 自動開始播放佇列
6. 播放中：👍 喜歡／👎 跳過／⏮⏭ 切換／點清單跳播
7. 建議按 ⧉ 使用獨立視窗，popup 才不會一直自動關閉

## 🏗 架構

```
chrome-extension/
├── manifest.json             # MV3 設定
├── popup/                    # UI（標籤選擇、歌單預覽、播放控制、i18n）
├── content/content.js        # 注入 youtube.com：自動播放、偵測歌曲結束
├── background/background.js  # service worker：佇列狀態、API 代理、訊息中樞
└── utils/
    ├── openai.js             # 偏好解析（JSON mode + 硬約束兜底）
    ├── youtube.js            # 退階搜尋 → 過濾 → 分層評分 → Top 10
    ├── cache.js              # 搜尋快取（1hr TTL、數量上限、防空快取）
    └── history.js            # 播放歷史（避免重複推薦）
```

- 所有 API 呼叫都走 background service worker（避免 CORS）
- 佇列狀態持久化到 `chrome.storage.local`，service worker 被回收也不會遺失
- popup / content 透過 `chrome.runtime.sendMessage` 與 background 溝通

## ⚠️ 已知限制

- 需要自備兩把 API key
- YouTube 免費配額每日約可搜尋 30–90 次
- 瀏覽器自動播放政策可能導致第一首需要手動點一下（之後會以靜音播放保底）
- 「加入播放清單」（YouTube OAuth）尚未實作

## 🛠 技術

純 Vanilla JS，零框架、零依賴。Manifest V3 + module service worker。
