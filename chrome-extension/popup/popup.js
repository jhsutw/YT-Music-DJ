// popup.js — UI controller for YT Music DJ

// ---------- Config ----------

const TAG_GROUPS = [
  { dim: 'genres', label: '曲風', multi: true, options: ['流行', '搖滾', '嘻哈', '電子', 'R&B', '爵士', '古典', '抒情', 'indie'] },
  { dim: 'language', label: '語言', multi: true, options: ['中文', '英文', '日文', '韓文'] },
  { dim: 'tempo', label: '速度', multi: false, options: ['慢歌', '中板', '快歌'] },
  { dim: 'gender', label: '歌手性別', multi: false, options: ['男歌手', '女歌手', '團體'] },
  { dim: 'era', label: '年代', multi: false, options: ['90s', '00s', '10s', '2020s'] },
  { dim: 'mood', label: '情緒', multi: true, options: ['開心', '難過', '放鬆', '激昂', '專注'] }
];

const PRESETS = {
  sleep: { tempo: '慢歌', mood: ['放鬆', '難過'], occasion: 'sleep' },
  workout: { tempo: '快歌', mood: ['激昂'], occasion: 'workout' },
  study: { tempo: '中板', mood: ['專注'], occasion: 'study' },
  driving: { tempo: '中板', mood: ['開心'], occasion: 'driving' }
};

// Dimension key → Traditional Chinese label for the resolved-tags display.
const DIM_LABELS = {
  genres: '曲風',
  language: '語言',
  tempo: '速度',
  gender: '歌手性別',
  era: '年代',
  mood: '情緒',
  artist: '歌手',
  region: '地區',
  occasion: '場合',
  instrument: '樂器',
  vocal_style: '唱腔'
};

const ALWAYS_FIELDS = ['searchKeywords', 'filterHints', 'filterHintsByDimension', 'conflictLog'];

const ERROR_MESSAGES = {
  OPENAI_KEY_MISSING: '請先在設定中輸入 OpenAI API Key',
  YOUTUBE_KEY_MISSING: '請先在設定中輸入 YouTube API Key',
  NOT_ON_YOUTUBE: '請先前往 YouTube 再使用此擴充功能',
  EMPTY_INPUT: '請至少選擇一個篩選條件或輸入描述',
  NO_RESULTS: '找不到符合的音樂，請調整篩選條件',
  YOUTUBE_QUOTA_EXCEEDED: 'YouTube API 配額已用完，請明天再試',
  OPENAI_PARSE_ERROR: 'AI 解析失敗，請重新輸入或直接使用標籤篩選',
  YOUTUBE_SEARCH_ERROR: 'YouTube 搜尋失敗，請稍後再試',
  YOUTUBE_DETAILS_ERROR: 'YouTube 影片資料讀取失敗，請稍後再試'
};

// ---------- i18n ----------
// Tag/preset VALUES stay canonical (Chinese) — GPT parses them fine and stored
// selections survive language switches. Only the DISPLAY text is translated.

const ERROR_MESSAGES_EN = {
  OPENAI_KEY_MISSING: 'Please set your OpenAI API Key in Settings',
  YOUTUBE_KEY_MISSING: 'Please set your YouTube API Key in Settings',
  NOT_ON_YOUTUBE: 'Please open YouTube first',
  EMPTY_INPUT: 'Pick at least one filter or type a description',
  NO_RESULTS: 'No matching music found — try adjusting the filters',
  YOUTUBE_QUOTA_EXCEEDED: 'YouTube API quota exhausted, try again tomorrow',
  OPENAI_PARSE_ERROR: 'AI parsing failed — try again or use tag filters only',
  YOUTUBE_SEARCH_ERROR: 'YouTube search failed, please try again later',
  YOUTUBE_DETAILS_ERROR: 'Failed to load video details, please try again later'
};

const DIM_LABELS_EN = {
  genres: 'Genre',
  language: 'Language',
  tempo: 'Tempo',
  gender: 'Vocalist',
  era: 'Era',
  mood: 'Mood',
  artist: 'Artist',
  region: 'Region',
  occasion: 'Occasion',
  instrument: 'Instrument',
  vocal_style: 'Vocal style'
};

const OPTION_LABELS_EN = {
  流行: 'Pop', 搖滾: 'Rock', 嘻哈: 'Hip-hop', 電子: 'Electronic',
  爵士: 'Jazz', 古典: 'Classical', 抒情: 'Ballad', indie: 'Indie',
  中文: 'Chinese', 英文: 'English', 日文: 'Japanese', 韓文: 'Korean',
  慢歌: 'Slow', 中板: 'Medium', 快歌: 'Fast',
  男歌手: 'Male', 女歌手: 'Female', 團體: 'Group',
  開心: 'Happy', 難過: 'Sad', 放鬆: 'Chill', 激昂: 'Hype', 專注: 'Focus'
};

const UI_TEXT = {
  zh: {
    popoutTitle: '彈出獨立視窗（不會自動關閉）',
    settingsTitle: '設定',
    apiSettingsTitle: 'API 設定',
    getOpenaiKey: '取得 OpenAI API Key ↗',
    getYoutubeKey: '取得 YouTube API Key ↗（Google Cloud Console，需啟用 YouTube Data API v3）',
    saveBtn: '儲存',
    closeBtn: '關閉',
    presetsTitle: '情境快速開始',
    presetSleep: '🌙 夜晚放鬆',
    presetWorkout: '💪 運動健身',
    presetStudy: '📚 讀書專注',
    presetDriving: '🚗 開車兜風',
    filterTitle: '快速篩選',
    freeTextLabel: '補充描述（與篩選衝突時，以上方篩選為主）',
    freeTextPh: '用文字描述你想聽的音樂，例如：適合夜晚開車聽的慢節奏英文歌',
    searchBtn: '開始搜尋',
    resetBtn: '↺ 重設',
    resetTitle: '清除所有篩選與描述',
    resolvedTitle: '解析結果',
    queueTitle: '播放清單預覽',
    confirmPlay: '確認並開始播放',
    playingTitle: '正在播放',
    likeBtn: '👍 喜歡',
    skipBtn: '👎 跳過',
    prevBtn: '⏮ 上一首',
    nextBtn: '⏭ 下一首',
    endedText: '播放清單已結束',
    restartBtn: '重新搜尋',
    statusResolving: 'AI 解析偏好中…',
    statusSearching: '搜尋 YouTube 音樂中…',
    score: '分數',
    nowPlayingMark: '▶ 正在播放',
    clickToPlay: '點擊播放這首',
    fbLike: '已記錄：你喜歡這首 👍',
    fbSkip: '已跳過 👎',
    fbFail: '操作失敗，請再試一次',
    fbNoSong: '目前沒有正在播放的歌曲',
    fbFirst: '已經是第一首了',
    fbSwitchFail: '切換失敗，請再試一次',
    saved: '已儲存 ✓',
    conflictMsg: (c) => `⚠️ 已忽略文字描述中的 ${c}，以篩選選單為準`
  },
  en: {
    popoutTitle: 'Open standalone window (stays open)',
    settingsTitle: 'Settings',
    apiSettingsTitle: 'API Settings',
    getOpenaiKey: 'Get an OpenAI API Key ↗',
    getYoutubeKey: 'Get a YouTube API Key ↗ (Google Cloud Console, enable YouTube Data API v3)',
    saveBtn: 'Save',
    closeBtn: 'Close',
    presetsTitle: 'Quick Start',
    presetSleep: '🌙 Night Chill',
    presetWorkout: '💪 Workout',
    presetStudy: '📚 Study Focus',
    presetDriving: '🚗 Road Trip',
    filterTitle: 'Quick Filters',
    freeTextLabel: 'Description (filters above win on conflict)',
    freeTextPh: 'Describe what you want to hear, e.g. slow English songs for a night drive',
    searchBtn: 'Search',
    resetBtn: '↺ Reset',
    resetTitle: 'Clear all filters and description',
    resolvedTitle: 'Parsed Preferences',
    queueTitle: 'Queue Preview',
    confirmPlay: 'Confirm & Play',
    playingTitle: 'Now Playing',
    likeBtn: '👍 Like',
    skipBtn: '👎 Skip',
    prevBtn: '⏮ Previous',
    nextBtn: '⏭ Next',
    endedText: 'Queue finished',
    restartBtn: 'Search Again',
    statusResolving: 'AI parsing your preferences…',
    statusSearching: 'Searching YouTube…',
    score: 'Score',
    nowPlayingMark: '▶ Now playing',
    clickToPlay: 'Click to play this track',
    fbLike: 'Noted: you like this one 👍',
    fbSkip: 'Skipped 👎',
    fbFail: 'Action failed, please try again',
    fbNoSong: 'Nothing is playing right now',
    fbFirst: 'Already at the first track',
    fbSwitchFail: 'Failed to switch, please try again',
    saved: 'Saved ✓',
    conflictMsg: (c) => `⚠️ Ignored "${c}" from your description (filters take priority)`
  }
};

let uiLang = 'zh';
const t = (key) => UI_TEXT[uiLang]?.[key] ?? UI_TEXT.zh[key] ?? key;

function displayOption(opt) {
  return uiLang === 'en' ? OPTION_LABELS_EN[opt] || opt : opt;
}

function displayDimLabel(dim) {
  return uiLang === 'en'
    ? DIM_LABELS_EN[dim] || dim
    : DIM_LABELS[dim] || dim;
}

function applyI18n() {
  document.documentElement.lang = uiLang === 'en' ? 'en' : 'zh-Hant';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPh);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  $('lang-zh').classList.toggle('active', uiLang === 'zh');
  $('lang-en').classList.toggle('active', uiLang === 'en');
  // Re-render everything dynamic in the new language.
  renderTagGroups();
  renderResolvedTags();
  if (!$('queue-section').classList.contains('hidden')) {
    renderQueuePreview(!$('playing-section').classList.contains('hidden'));
  }
}

async function setLanguage(lang) {
  uiLang = lang;
  await chrome.storage.local.set({ ui_language: lang });
  applyI18n();
}

// ---------- State ----------

let selectedTags = {}; // { dim: value | value[] }
let resolvedTags = null; // parsed AI output (editable)
let queueVideos = []; // current preview queue

// ---------- DOM ----------

const $ = (id) => document.getElementById(id);

// ---------- Helpers ----------

function send(type, payload) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type, payload }, (resp) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: 'RUNTIME_ERROR' });
        return;
      }
      resolve(resp || { ok: false, error: 'NO_RESPONSE' });
    });
  });
}

async function isOnYouTube() {
  // Accept ANY open YouTube tab (across all windows). This also works when the
  // popout window is focused, where the "current" tab is the popout itself.
  return new Promise((resolve) => {
    chrome.tabs.query({ url: 'https://www.youtube.com/*' }, (tabs) => {
      resolve(Array.isArray(tabs) && tabs.length > 0);
    });
  });
}

function isPopoutWindow() {
  return new URLSearchParams(location.search).get('window') === '1';
}

async function openPopout() {
  const url = chrome.runtime.getURL('popup/popup.html');

  // If a popout already exists, focus it instead of opening a duplicate.
  // tabs.query with an extension-page URL can reject in some Chrome versions,
  // so this is best-effort and must never block opening the window.
  try {
    const existing = await chrome.tabs.query({ url: url + '*' });
    if (existing && existing.length) {
      await chrome.windows.update(existing[0].windowId, { focused: true });
      window.close();
      return;
    }
  } catch (e) {
    /* ignore — fall through to create a new window */
  }

  try {
    await chrome.windows.create({
      url: url + '?window=1',
      type: 'popup',
      width: 400,
      height: 660
    });
  } catch (e) {
    console.warn('[YT Music DJ] popout failed:', e);
    return; // keep the popup open so the user isn't left with nothing
  }
  window.close();
}

function showError(code) {
  const el = $('error-message');
  const dict = uiLang === 'en' ? ERROR_MESSAGES_EN : ERROR_MESSAGES;
  el.textContent = dict[code] || code;
  el.classList.remove('hidden');
}
function clearError() {
  $('error-message').classList.add('hidden');
}
function setStatus(msg, show) {
  $('status-message').textContent = msg || '';
  $('status-bar').classList.toggle('hidden', !show);
}

// ---------- Persistence ----------

async function saveInputs() {
  await chrome.storage.local.set({
    last_selected_tags: selectedTags,
    last_user_text: $('free-text').value
  });
}

async function restoreInputs() {
  const data = await chrome.storage.local.get(['last_selected_tags', 'last_user_text']);
  if (data.last_selected_tags) selectedTags = data.last_selected_tags;
  if (data.last_user_text) $('free-text').value = data.last_user_text;
}

// ---------- Section 1: Tag chips ----------

function renderTagGroups() {
  const container = $('tag-groups');
  container.innerHTML = '';
  for (const group of TAG_GROUPS) {
    const wrap = document.createElement('div');
    wrap.className = 'tag-group';

    const label = document.createElement('div');
    label.className = 'tag-group-label';
    label.textContent = displayDimLabel(group.dim);
    wrap.appendChild(label);

    const chips = document.createElement('div');
    chips.className = 'chip-wrap';

    for (const opt of group.options) {
      const chip = document.createElement('button');
      chip.className = 'chip';
      chip.textContent = displayOption(opt);
      if (isSelected(group, opt)) chip.classList.add('selected');
      chip.addEventListener('click', () => toggleTag(group, opt));
      chips.appendChild(chip);
    }
    wrap.appendChild(chips);
    container.appendChild(wrap);
  }
}

function isSelected(group, opt) {
  const val = selectedTags[group.dim];
  if (group.multi) return Array.isArray(val) && val.includes(opt);
  return val === opt;
}

function toggleTag(group, opt) {
  if (group.multi) {
    const arr = Array.isArray(selectedTags[group.dim]) ? selectedTags[group.dim] : [];
    const idx = arr.indexOf(opt);
    if (idx >= 0) arr.splice(idx, 1);
    else arr.push(opt);
    if (arr.length) selectedTags[group.dim] = arr;
    else delete selectedTags[group.dim];
  } else {
    if (selectedTags[group.dim] === opt) delete selectedTags[group.dim];
    else selectedTags[group.dim] = opt;
  }
  renderTagGroups();
  saveInputs();
}

// ---------- Section 3: Resolved chips ----------

function renderResolvedTags() {
  const wrap = $('resolved-chips');
  const conflictWrap = $('conflict-chips');
  wrap.innerHTML = '';
  conflictWrap.innerHTML = '';

  if (!resolvedTags) {
    $('resolved-section').classList.add('hidden');
    return;
  }
  $('resolved-section').classList.remove('hidden');

  for (const dim of Object.keys(resolvedTags)) {
    if (ALWAYS_FIELDS.includes(dim)) continue;
    const label = displayDimLabel(dim);
    const value = resolvedTags[dim];
    const values = Array.isArray(value) ? value : [value];
    for (const v of values) {
      if (v == null || v === '') continue;
      const chip = document.createElement('span');
      chip.className = 'chip-static';
      const text = document.createElement('span');
      const sep = uiLang === 'en' ? ': ' : '：';
      text.textContent = `${label}${sep}${displayOption(v)}`;
      const x = document.createElement('span');
      x.className = 'chip-remove';
      x.textContent = '✕';
      x.addEventListener('click', () => removeResolved(dim, v));
      chip.appendChild(text);
      chip.appendChild(x);
      wrap.appendChild(chip);
    }
  }

  // Conflict warnings
  for (const conflict of resolvedTags.conflictLog || []) {
    const chip = document.createElement('div');
    chip.className = 'chip-warn';
    chip.textContent = UI_TEXT[uiLang].conflictMsg(conflict);
    conflictWrap.appendChild(chip);
  }
}

function removeResolved(dim, value) {
  const cur = resolvedTags[dim];
  if (Array.isArray(cur)) {
    resolvedTags[dim] = cur.filter((v) => v !== value);
    if (!resolvedTags[dim].length) delete resolvedTags[dim];
  } else {
    delete resolvedTags[dim];
  }
  renderResolvedTags();
}

// ---------- Section 4: Queue preview ----------

// playingMode: read-only view shown during playback — no drag/remove,
// highlights the currently playing item, hides the confirm button.
function renderQueuePreview(playingMode = false) {
  const list = $('queue-list');
  list.innerHTML = '';
  queueVideos.forEach((video, index) => {
    const li = document.createElement('li');
    li.className = 'queue-item';
    li.dataset.index = String(index);

    const img = document.createElement('img');
    img.className = 'queue-thumb';
    img.src = video.thumbnail;
    img.alt = '';

    const meta = document.createElement('div');
    meta.className = 'queue-meta';
    const title = document.createElement('div');
    title.className = 'queue-title';
    title.textContent = video.title;
    const channel = document.createElement('div');
    channel.className = 'queue-channel';
    channel.textContent = video.channelTitle;
    const score = document.createElement('div');
    score.className = 'queue-score';
    score.textContent = `${t('score')} ${video.score}`;
    meta.append(title, channel, score);

    li.append(img, meta);

    if (playingMode) {
      li.classList.add('readonly');
      if (index === currentPlayingIndex) {
        li.classList.add('playing');
        score.textContent = t('nowPlayingMark');
      } else {
        li.classList.add('clickable');
        li.title = t('clickToPlay');
        li.addEventListener('click', () => playIndex(index));
      }
    } else {
      li.draggable = true;
      const x = document.createElement('button');
      x.className = 'queue-x';
      x.textContent = '✕';
      x.addEventListener('click', () => {
        queueVideos.splice(index, 1);
        renderQueuePreview();
      });
      li.appendChild(x);
      attachDragHandlers(li);
    }

    list.appendChild(li);
  });
  $('confirm-play-btn').classList.toggle('hidden', playingMode);
  $('queue-section').classList.remove('hidden');
}

let dragSrcIndex = null;
function attachDragHandlers(li) {
  li.addEventListener('dragstart', (e) => {
    dragSrcIndex = parseInt(li.dataset.index, 10);
    li.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
  });
  li.addEventListener('dragend', () => li.classList.remove('dragging'));
  li.addEventListener('dragover', (e) => e.preventDefault());
  li.addEventListener('drop', (e) => {
    e.preventDefault();
    const target = parseInt(li.dataset.index, 10);
    if (dragSrcIndex == null || dragSrcIndex === target) return;
    const [moved] = queueVideos.splice(dragSrcIndex, 1);
    queueVideos.splice(target, 0, moved);
    dragSrcIndex = null;
    renderQueuePreview();
  });
}

// ---------- Section 5: Now playing ----------

function showNowPlaying(video) {
  if (!video) return;
  $('np-thumb').src = video.thumbnail;
  $('np-title').textContent = video.title;
  $('np-channel').textContent = video.channelTitle;
  $('playing-section').classList.remove('hidden');
  $('ended-section').classList.add('hidden');
}

function getCurrentVideo() {
  return queueVideos[currentPlayingIndex] || null;
}
let currentPlayingIndex = 0;

// ---------- Core flow ----------

async function runSearch() {
  clearError();

  // Validation
  const userText = $('free-text').value.trim();
  const hasTags = Object.keys(selectedTags).length > 0;
  if (!hasTags && !userText) {
    showError('EMPTY_INPUT');
    return;
  }
  if (!(await isOnYouTube())) {
    showError('NOT_ON_YOUTUBE');
    return;
  }

  await saveInputs();

  // Resolve tags
  setStatus(t('statusResolving'), true);
  const resolveResp = await send('RESOLVE_TAGS', { selectedTags, userText });
  if (!resolveResp.ok) {
    setStatus('', false);
    showError(resolveResp.error);
    return;
  }
  resolvedTags = resolveResp.resolved;
  renderResolvedTags();

  // Search YouTube
  setStatus(t('statusSearching'), true);
  const searchResp = await send('SEARCH', { resolvedTags });
  setStatus('', false);
  if (!searchResp.ok) {
    showError(searchResp.error);
    return;
  }
  if (!searchResp.results || !searchResp.results.length) {
    showError('NO_RESULTS');
    return;
  }

  queueVideos = searchResp.results;
  renderQueuePreview();
}

async function confirmAndPlay() {
  clearError();
  if (!queueVideos.length) {
    showError('NO_RESULTS');
    return;
  }
  if (!(await isOnYouTube())) {
    showError('NOT_ON_YOUTUBE');
    return;
  }
  const resp = await send('START_QUEUE', { videos: queueVideos });
  if (!resp.ok) {
    showError(resp.error || 'EMPTY_INPUT');
    return;
  }
  currentPlayingIndex = 0;
  showNowPlaying(queueVideos[0]);
  // Keep the playlist visible (read-only) so it survives popup reopen.
  renderQueuePreview(true);
}

let fbMsgTimer = null;
function showFeedbackMsg(msg) {
  const el = $('fb-msg');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  if (fbMsgTimer) clearTimeout(fbMsgTimer);
  fbMsgTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

async function sendFeedback(action) {
  const video = getCurrentVideo();
  if (!video) {
    showFeedbackMsg(t('fbNoSong'));
    return;
  }
  // Immediate visual confirmation (the request below is fire-and-confirm).
  showFeedbackMsg(action === 'like' ? t('fbLike') : t('fbSkip'));
  const resp = await send('FEEDBACK', {
    videoId: video.videoId,
    title: video.title,
    action
  });
  if (!resp.ok) showFeedbackMsg(t('fbFail'));
}

async function playIndex(index) {
  if (index === currentPlayingIndex) return;
  const resp = await send('PLAY_INDEX', { index });
  if (resp.ok) {
    currentPlayingIndex = index;
    showNowPlaying(queueVideos[index]);
    renderQueuePreview(true);
  } else {
    showFeedbackMsg(t('fbSwitchFail'));
  }
}

async function prevVideo() {
  if (currentPlayingIndex <= 0) {
    showFeedbackMsg(t('fbFirst'));
    return;
  }
  await playIndex(currentPlayingIndex - 1);
}

async function nextVideo() {
  const resp = await send('NEXT_VIDEO');
  if (resp.ok && resp.ended) {
    showEnded();
  }
  // NOW_PLAYING broadcast updates the UI when it succeeds.
}

function showEnded() {
  $('playing-section').classList.add('hidden');
  $('ended-section').classList.remove('hidden');
}

// ---------- Reset ----------

// Clears all search conditions. Does NOT touch a queue that is already
// playing — only the pre-play preview.
async function resetAll() {
  selectedTags = {};
  $('free-text').value = '';
  resolvedTags = null;
  renderTagGroups();
  renderResolvedTags();
  if ($('playing-section').classList.contains('hidden')) {
    queueVideos = [];
    $('queue-list').innerHTML = '';
    $('queue-section').classList.add('hidden');
  }
  clearError();
  setStatus('', false);
  await saveInputs();
}

// ---------- Presets ----------

async function applyPreset(key) {
  const preset = PRESETS[key];
  if (!preset) return;
  selectedTags = {};
  for (const [dim, val] of Object.entries(preset)) {
    selectedTags[dim] = val;
  }
  renderTagGroups();
  await saveInputs();
  await runSearch();
}

// ---------- Settings ----------

async function openSettings() {
  const data = await chrome.storage.local.get(['openai_api_key', 'youtube_api_key']);
  $('openai-key').value = data.openai_api_key || '';
  $('youtube-key').value = data.youtube_api_key || '';
  $('settings-status').textContent = '';
  $('settings-panel').classList.remove('hidden');
  $('main-view').classList.add('hidden');
}

function closeSettings() {
  $('settings-panel').classList.add('hidden');
  $('main-view').classList.remove('hidden');
}

async function saveKeys() {
  await chrome.storage.local.set({
    openai_api_key: $('openai-key').value.trim(),
    youtube_api_key: $('youtube-key').value.trim()
  });
  $('settings-status').textContent = t('saved');
}

// ---------- Background → popup messages ----------

chrome.runtime.onMessage.addListener((message) => {
  const { type, payload } = message || {};
  if (type === 'NOW_PLAYING') {
    currentPlayingIndex = payload.index;
    showNowPlaying(payload.video);
    renderQueuePreview(true); // move the ▶ highlight to the new track
  } else if (type === 'QUEUE_ENDED') {
    showEnded();
  } else if (type === 'QUEUE_UPDATED') {
    queueVideos = payload.queue;
    // Re-render if the playlist is on screen (e.g. silent re-search appended songs).
    if (!$('queue-section').classList.contains('hidden')) {
      renderQueuePreview(!$('playing-section').classList.contains('hidden'));
    }
  }
});

// ---------- Init ----------

async function init() {
  const langData = await chrome.storage.local.get('ui_language');
  uiLang = langData.ui_language || 'zh';

  await restoreInputs();
  applyI18n(); // sets static texts + renders tag groups in the right language

  $('lang-zh').addEventListener('click', () => setLanguage('zh'));
  $('lang-en').addEventListener('click', () => setLanguage('en'));

  // Popout window: hide the button when already running as the popout itself.
  if (isPopoutWindow()) {
    $('popout-btn').classList.add('hidden');
    document.body.classList.add('popout-mode');
  } else {
    $('popout-btn').addEventListener('click', openPopout);
  }

  $('settings-btn').addEventListener('click', openSettings);
  $('close-settings-btn').addEventListener('click', closeSettings);
  $('save-keys-btn').addEventListener('click', saveKeys);
  $('search-btn').addEventListener('click', runSearch);
  $('reset-btn').addEventListener('click', resetAll);
  $('confirm-play-btn').addEventListener('click', confirmAndPlay);
  $('like-btn').addEventListener('click', () => sendFeedback('like'));
  $('skip-btn').addEventListener('click', () => sendFeedback('skip'));
  $('prev-btn').addEventListener('click', prevVideo);
  $('next-btn').addEventListener('click', nextVideo);
  $('restart-btn').addEventListener('click', () => {
    $('ended-section').classList.add('hidden');
    $('search-btn').scrollIntoView();
  });

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
  });

  $('free-text').addEventListener('change', saveInputs);

  // Restore current playback state if a queue is already running.
  const queueState = await send('GET_QUEUE');
  if (queueState.ok && queueState.queue.length && queueState.current) {
    queueVideos = queueState.queue;
    currentPlayingIndex = queueState.currentIndex;
    showNowPlaying(queueState.current);
    renderQueuePreview(true); // restore the full playlist view as well
  }
}

document.addEventListener('DOMContentLoaded', init);
